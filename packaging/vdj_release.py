"""Repository-local Git credentials and verified VDJGame web releases."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import urllib.error
import urllib.request
from urllib.parse import urlsplit

GH = "https://github.com/bqsgwys/VDJGame.git"
GL = "https://git.tsinghua.edu.cn/JiSeDai/vdjgame.git"
SSH = {"origin": "git@git.tsinghua.edu.cn:JiSeDai/vdjgame.git", "github": "git@github.com:bqsgwys/VDJGame.git"}
URL = {"origin": GL, "github": GH}
API = {"origin": "https://git.tsinghua.edu.cn/api/v4/projects/JiSeDai%2Fvdjgame",
       "github": "https://api.github.com/repos/bqsgwys/VDJGame"}
NAMES = {"origin": "GITLAB_TOKEN", "github": "GITHUB_TOKEN"}
MANIFEST = Path("packaging/release.json")
BUNDLES = {
    "ANISO-Games.zip": "ANISO-Games.zip",
    "VdjArcadeCore-macOS-arm64.tar.gz": "VdjArcadeCore-macOS-arm64.tar.gz",
    "VdjGameBridge-Arcade-Spout-win-x64.zip": "VdjGameBridge_Arcade.zip",
}


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def token(site):
    file = Path(git("rev-parse", "--git-path", ".env"))
    if not file.is_file() or file.is_symlink():
        return ""
    for line in file.read_text(encoding="utf-8-sig").splitlines():
        name, _, value = line.partition("=")
        if name.strip() == NAMES[site]:
            value = value.strip().strip("\"'")
            return value if value.isascii() and value.isprintable() and " " not in value else ""
    return ""


def credential(action):
    if action != "get":
        return
    request = dict(line.rstrip().split("=", 1) for line in sys.stdin if "=" in line)
    for site, url in URL.items():
        parts = urlsplit(url)
        if (request.get("protocol"), request.get("host"), request.get("path")) == ("https", parts.netloc, parts.path[1:]):
            secret = token(site)
            if secret:
                # Only Git invokes this command via the credential helper pipe.
                print("username=" + ("x-access-token" if site == "github" else "oauth2"))
                print("password=" + secret)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(site, route="", *, method="GET", body=None, mime="application/json", missing=False,
            upload=False, digest=False):
    base = API[site]
    if upload:
        base = base.replace("https://api.github.com/", "https://uploads.github.com/")
    secret = token(site)
    if not secret:
        raise RuntimeError(site + ": token is not configured")
    headers = {"Content-Type": mime, "User-Agent": "VDJGame-release"}
    if site == "github":
        headers["Authorization"] = "Bearer " + secret
    else:
        headers["PRIVATE-TOKEN"] = secret
    if isinstance(body, dict):
        body = json.dumps(body).encode()
    req = urllib.request.Request(base + route, data=body, method=method, headers=headers)
    try:
        with urllib.request.build_opener(NoRedirect).open(req, timeout=180) as r:
            if digest:
                h = hashlib.sha256()
                for chunk in iter(lambda: r.read(1024 * 1024), b""):
                    h.update(chunk)
                return h.hexdigest()
            data = r.read()
            return json.loads(data) if data else {}
    except urllib.error.HTTPError as exc:
        if missing and exc.code == 404:
            return None
        raise RuntimeError(f"{site}: {method} {route} HTTP {exc.code}") from None
    except (OSError, ValueError) as exc:
        raise RuntimeError(f"{site}: {method} {route} {type(exc).__name__}") from None


def configure():
    helper = Path(git("rev-parse", "--git-path", "hooks/vdj_release.py"))
    helper.write_bytes(Path(__file__).read_bytes())
    for site, url in URL.items():
        if git("remote", "get-url", site) not in (url, SSH[site]):
            raise RuntimeError(f"Unexpected remote {site}")
        if site == "github":
            # Same release names, different commits. Fetch tags only from origin.
            git("config", "--local", "remote.github.tagOpt", "--no-tags")
        if token(site):
            key = f"credential.{url}."
            git("config", "--local", key + "useHttpPath", "true")
            git("config", "--local", "--replace-all", key + "helper", "")
            git("config", "--local", "--add", key + "helper", '!python "$(git rev-parse --git-path hooks/vdj_release.py)" credential')
            git("remote", "set-url", site, url)
            print(site, "repository-scoped HTTPS enabled")
        else:
            git("remote", "set-url", site, SSH[site])
            print(site, "SSH selected")


def check():
    failed = False
    for site in URL:
        try:
            repo = request(site)
            if site == "github":
                if repo["full_name"].lower() != "bqsgwys/vdjgame" or not repo["permissions"]["push"]:
                    raise RuntimeError("github: check repository write access")
            elif repo["path_with_namespace"].lower() != "jisedai/vdjgame":
                raise RuntimeError("origin: unexpected repository")
            releases = request(site, "/releases?per_page=1")
            print(site, "project and releases API OK; existing releases:", bool(releases))
        except (KeyError, RuntimeError) as exc:
            failed = True
            print(exc)
    if failed:
        sys.exit(1)


def read_bundle(name):
    directory = Path("dist")
    path = directory / BUNDLES[name]
    if directory.is_symlink() or path.is_symlink() or not path.is_file():
        raise RuntimeError("Missing local bundle: " + name)
    return path.read_bytes()


def hashes(names):
    return {name: hashlib.sha256(read_bundle(name)).hexdigest() for name in names}


def prepare():
    MANIFEST.write_bytes((json.dumps(hashes(BUNDLES), indent=2) + "\n").encode())
    print("Stage and commit", MANIFEST, "with the corresponding source changes.")


def github_release(tag, commit, title, notes, files):
    release = request("github", "/releases/tags/" + tag, missing=True)
    if not release:
        # Draft releases are not always listed by the tag endpoint.
        release = next((r for r in request("github", "/releases?per_page=100")
                        if r["tag_name"] == tag), None)
    if not release:
        release = request("github", "/releases", method="POST", body={
            "tag_name": tag, "target_commitish": commit, "name": title, "body": notes, "draft": True})
    if release["draft"] and release["target_commitish"] != commit:
        raise RuntimeError("github: mismatched release draft")
    route = f'/releases/{int(release["id"])}'
    assets = {asset["name"]: asset for asset in release["assets"]}
    for name, sha in files.items():
        asset = assets.get(name)
        if asset is None:
            data = read_bundle(name)
            if hashlib.sha256(data).hexdigest() != sha:
                raise RuntimeError("Changed local bundle: " + name)
            asset = request("github", route + "/assets?name=" + name, method="POST", body=data,
                            mime="application/octet-stream", upload=True)
        if asset.get("state") != "uploaded" or asset.get("digest") != "sha256:" + sha:
            raise RuntimeError("github: unexpected release asset " + name)
        print("github verified", name, flush=True)
    if release["draft"]:
        request("github", route, method="PATCH", body={"draft": False})
    final = request("github", "/releases/tags/" + tag)
    if final["draft"] or {a["name"]: a["digest"] for a in final["assets"]} != {
            name: "sha256:" + sha for name, sha in files.items()}:
        raise RuntimeError("github: published assets differ")
    print(final["html_url"], flush=True)


def gitlab_release(tag, commit, title, notes, files):
    links = []
    for name, sha in files.items():
        route = f"/packages/generic/vdjgame/{tag}/{name}"
        current = request("origin", route, missing=True, digest=True)
        if current is None:
            data = read_bundle(name)
            if hashlib.sha256(data).hexdigest() != sha:
                raise RuntimeError("Changed local bundle: " + name)
            request("origin", route, method="PUT", body=data, mime="application/octet-stream")
            current = request("origin", route, digest=True)
        if current != sha:
            raise RuntimeError("origin: unexpected package " + name)
        print("origin verified", name, flush=True)
        links.append({"name": name, "url": API["origin"] + route,
                      "direct_asset_path": "/" + name, "link_type": "package"})
    route = "/releases/" + tag
    if not request("origin", route, missing=True):
        request("origin", "/releases", method="POST", body={
            "tag_name": tag, "ref": commit, "name": title, "description": notes, "assets": {"links": links}})
    release = request("origin", route)
    if release["commit"]["id"] != commit or {a["name"]: a["url"] for a in release["assets"]["links"]} != {
            a["name"]: a["url"] for a in links}:
        raise RuntimeError("origin: published assets differ")
    print(GL[:-4] + "/-/releases/" + tag, flush=True)


def publish(source, target, files):
    tag = "arcade-" + source[:12]
    title = "VDJGame Arcade · " + source[:12]
    notes = "Windows x64 · macOS ARM64 · ANISO-Games\n\nSHA-256\n\n" + "\n".join(
        f"    {sha}  {name}" for name, sha in files.items())
    failed = []
    for site, commit, upload in (("origin", source, gitlab_release), ("github", target, github_release)):
        try:
            ref = "refs/tags/" + tag
            prior = git("ls-remote", "--refs", site, ref).split()
            if prior and prior[0] != commit:
                raise RuntimeError(site + ": release tag already points elsewhere")
            upload(tag, commit, title, notes, files)
            if git("ls-remote", "--refs", site, ref).split()[:1] != [commit]:
                raise RuntimeError(site + ": tag verification failed")
        except (RuntimeError, subprocess.CalledProcessError, KeyError, OSError) as exc:
            failed.append(str(exc))
    if failed:
        raise RuntimeError("\n".join(failed))


def publish_if_changed(source, target):
    # Never publish a fetched manifest on behalf of another working copy.
    if git("rev-parse", "HEAD") != source:
        return
    path = MANIFEST.as_posix()
    if git("log", "-1", "--format=%H", source, "--", path) != source:
        return
    if not git("ls-tree", source, "--", path):
        return
    manifest = json.loads(git("show", source + ":" + path))
    if manifest != hashes(BUNDLES):
        raise RuntimeError("Local release bundle hashes do not match the pushed manifest")
    publish(source, target, manifest)


if __name__ == "__main__":
    if sys.argv[1:] == ["check"]:
        check()
    elif sys.argv[1:] == ["configure"]:
        configure()
    elif sys.argv[1:] == ["prepare"]:
        prepare()
    elif len(sys.argv) == 3 and sys.argv[1] == "credential":
        if sys.argv[2] == "get" and not sys.stdout.isatty():
            credential(sys.argv[2])
    else:
        sys.exit("usage: python packaging/vdj_release.py check|configure|prepare")
