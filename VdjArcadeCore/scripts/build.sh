#!/bin/sh
# Build the Go backend only. The VirtualDJ DLL and installer use pack_release.ps1 on Windows.
set -eu
cd "$(dirname "$0")/.."

usage() {
    echo "Usage: sh scripts/build.sh [native|windows-amd64|linux-amd64|linux-arm64|darwin-amd64|darwin-arm64]" >&2
    exit 2
}
[ "$#" -le 1 ] || usage
target=${1:-native}
case "$target" in
    native|windows-amd64|linux-amd64|linux-arm64|darwin-amd64|darwin-arm64) ;;
    *) usage ;;
esac
command -v go >/dev/null 2>&1 || { echo "Install Go 1.22+ and add go to PATH." >&2; exit 1; }

# Ignore any previously exported cross-compilation target when running tests.
export CGO_ENABLED=0 GOWORK=off
GOOS=$(go env GOHOSTOS)
GOARCH=$(go env GOHOSTARCH)
export GOOS GOARCH
echo "Testing on $GOOS/$GOARCH"
go mod download
go mod verify
go test ./...
go vet ./...

if [ "$target" != native ]; then
    GOOS=${target%-*}
    GOARCH=${target#*-}
fi
out="dist/$target"
exe=game_server
if [ "$GOOS" = windows ]; then exe=game_server.exe; fi
sample=custom/game/sample_tap
mkdir -p "$out/$sample/assets" "$out/custom/web"
echo "Building $GOOS/$GOARCH"
go build -ldflags="-s -w" -o "$out/$exe" ./cmd/game_server
cp config.example.json "$out/config.example.json"
if [ ! -e "$out/config.json" ]; then
    cp config.example.json "$out/config.json"
fi
cp "$sample/game.json" "$sample/play.html" "$sample/screen.html" "$out/$sample/"
cp "$sample/assets/badge.svg" "$out/$sample/assets/"
if [ "$GOOS" = windows ]; then
    cp scripts/allow_firewall.bat scripts/remove_firewall.bat "$out/"
fi
echo "Built $PWD/$out/$exe"
