"""Create release bundles from validated Windows and macOS ARM64 builds."""
from pathlib import Path
import tarfile
import tempfile
import zipfile

from vdj_release import BUNDLES, prepare


def assemble():
    core = Path("VdjArcadeCore")
    dist = Path("dist")
    hot, mac, _ = BUNDLES
    windows = dist / "VdjGameBridge_Arcade.zip"
    server = core / "dist/darwin-arm64/game_server"
    with server.open("rb") as f:
        # MH_MAGIC_64, CPU_TYPE_ARM64
        if f.read(8) != bytes.fromhex("cffaedfe0c000001"):
            raise ValueError("Expected an Apple silicon game_server")
    games = {}
    for name in (core / "scripts/game_files.txt").read_text(encoding="utf8").splitlines():
        path = Path("custom/game") / name
        key = path.as_posix()
        if not key.startswith("custom/game/") or ".." in path.parts or key in games:
            raise ValueError("Invalid game path: " + name)
        games[key] = core / path

    # Refuse a stale Windows build, or one with extra custom files.
    with zipfile.ZipFile(windows) as z:
        prefix = "VdjGameBridge_Arcade/backend/"
        custom = [k[len(prefix):] for k in z.namelist() if k.startswith(prefix + "custom/")]
        if sorted(custom) != sorted(games):
            raise ValueError("Rebuild the Windows bundle with the current game list")
        for name, path in games.items():
            if z.read(prefix + name) != path.read_bytes():
                raise ValueError("Outdated Windows asset: " + name)
        if z.read(prefix + "game_server.exe") != (core / "dist/game_server.exe").read_bytes():
            raise ValueError("Rebuild the Windows bundle with the current server")

    mac_files = {
        "game_server": server,
        "config.example.json": core / "config.example.json",
        "README.md": core / "README.md",
        "docs/macos.md": Path("docs/macos.md"),
        **games,
    }
    with tempfile.TemporaryDirectory(dir=dist) as folder:
        stage = Path(folder)
        with zipfile.ZipFile(stage / hot, "x", compression=zipfile.ZIP_DEFLATED) as z:
            for name, path in games.items():
                if name.startswith("custom/game/aniso_"):
                    z.write(path, name)
        with tarfile.open(stage / mac, "x:gz", format=tarfile.USTAR_FORMAT) as archive:
            for name, path in mac_files.items():
                info = tarfile.TarInfo("VdjArcadeCore/" + name)
                info.size = path.stat().st_size
                info.mtime = int(path.stat().st_mtime)
                info.mode = 0o755 if name == "game_server" else 0o644
                with path.open("rb") as stream:
                    archive.addfile(info, stream)
        for name in (hot, mac):
            (stage / name).replace(dist / name)
    prepare()


if __name__ == "__main__":
    assemble()
