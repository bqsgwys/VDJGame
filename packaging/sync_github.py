"""Mirror verified Tsinghua branches from the local checkout."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys

from vdj_release import SSH, URL, publish_if_changed


def git(*args, data=None):
    return subprocess.check_output(["git", *args], input=data).rstrip(b"\n")


def remote_tip(remote, branch):
    rows = git("ls-remote", "--heads", remote, "refs/heads/" + branch).splitlines()
    return rows[0].split()[0].decode() if rows else None


def source_commit(head):
    """Rebuild source history without linking old release blobs as parents."""
    mapped = {}
    trees = {}
    for row in git("rev-list", "--topo-order", "--reverse", "--parents", head).decode().splitlines():
        oid, *parents = row.split()
        entries = git("ls-tree", "-z", oid).split(b"\0")
        entries = [e for e in entries if e and e.split(b"\t", 1)[1] != b"releases"]
        tree = git("mktree", "-z", data=b"\0".join(entries) + b"\0")
        projected = list(dict.fromkeys(mapped[p] for p in parents))
        if len(projected) == 1 and tree == trees[projected[0]]:
            mapped[oid] = projected[0]
            continue
        header, message = git("cat-file", "commit", oid).split(b"\n\n", 1)
        # Preserve authorship and dates. Signatures cannot cover the new tree.
        fields = [b"tree " + tree] + [b"parent " + p for p in projected]
        fields.extend(line for line in header.splitlines()
                      if line.startswith((b"author ", b"committer ", b"encoding ")))
        body = b"\n".join(fields) + b"\n\n" + message + b"\n\nTsinghua-commit: " + oid.encode() + b"\n"
        mapped[oid] = git("hash-object", "-t", "commit", "-w", "--stdin", data=body)
        trees[mapped[oid]] = tree
    return mapped[head].decode()


def sync(branch, expected=None):
    if expected and git("rev-parse", "HEAD").decode() != expected:
        return  # A fetch of a different checkout's work is not a local push.
    for name in ("origin", "github"):
        url = git("remote", "get-url", name).decode()
        if url not in (SSH[name], URL[name]) or git("remote", "get-url", "--push", "--all", name).decode() != url:
            raise RuntimeError(f"Unexpected {name} URL")
    source = git("rev-parse", "refs/remotes/origin/" + branch).decode()
    if (expected and source != expected) or remote_tip("origin", branch) != source:
        raise RuntimeError(f"Refresh origin/{branch} before syncing")
    target = source_commit(source)
    if git("diff", "--name-only", source, target, "--", ".", ":(exclude)releases"):
        raise RuntimeError("Source trees differ")
    if remote_tip("github", branch) != target:
        subprocess.run(["git", "-c", "push.followTags=false", "push", "github",
                        f"{target}:refs/heads/{branch}"], check=True)
        if remote_tip("github", branch) != target:
            raise RuntimeError("Remote verification failed")
    print(f"{branch}: Tsinghua {source[:12]} -> GitHub {target[:12]} verified", flush=True)
    publish_if_changed(source, target)


HOOK = b"""#!/bin/sh
[ "$1" = committed ] || exit 0
while read -r old new ref; do
  case "$ref" in
    refs/remotes/origin/main) branch=main;;
    *) continue;;
  esac
  case "$new" in
    *[!0]*) python "$(dirname "$0")/vdj-mirror.py" "$branch" --expected "$new" </dev/null ||
      echo "Mirror or release sync failed. Retry: python packaging/sync_github.py $branch" >&2;;
  esac
done
"""


def install():
    if subprocess.run(["git", "config", "--get", "core.hooksPath"], stdout=subprocess.DEVNULL).returncode == 0:
        raise RuntimeError("A custom hooks directory is already configured")
    hooks = Path(os.fsdecode(git("rev-parse", "--git-path", "hooks")))
    hooks.mkdir(exist_ok=True)
    hook = hooks / "reference-transaction"
    # Upgrade only our original two-branch hook. Preserve unrelated hooks.
    legacy = "3a58767f3eb1a838467f0c46f25544cd64e5aab68e0a412fa62df518e9f2c95c"
    if hook.exists() and hook.read_bytes() != HOOK and hashlib.sha256(hook.read_bytes()).hexdigest() != legacy:
        raise RuntimeError("Existing reference-transaction hook left intact")
    (hooks / "vdj-mirror.py").write_bytes(Path(__file__).read_bytes())
    (hooks / "vdj_release.py").write_bytes(Path(__file__).with_name("vdj_release.py").read_bytes())
    hook.write_bytes(HOOK)
    hook.chmod(0o755)
    print("Installed origin -> github mirror in", hooks)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("command", choices=("main", "install"))
    args.add_argument("--expected")
    options = args.parse_args()
    try:
        if options.command == "install":
            install()
        else:
            sync(options.command, options.expected)
    except (OSError, RuntimeError, ValueError, subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
