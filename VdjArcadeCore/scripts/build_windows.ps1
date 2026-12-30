[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $root
try {
    $env:CGO_ENABLED = '0'
    $env:GOOS = 'windows'
    $env:GOARCH = 'amd64'
    if (-not (Get-Command go.exe -ErrorAction SilentlyContinue)) {
        $local = Join-Path (Split-Path -Parent $root) 'build\tools\go\bin'
        if (Test-Path -LiteralPath "$local\go.exe") { $env:Path = "$local;$env:Path" }
    }
    go test -v ./...
    if ($LASTEXITCODE -ne 0) { throw 'Tests failed' }
    $null = New-Item -ItemType Directory -Force -Path 'dist\custom\game','dist\custom\web'
    go build -ldflags="-s -w" -o dist/game_server.exe ./cmd/game_server
    if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
    foreach ($file in 'config.example.json','scripts\allow_firewall.bat','scripts\remove_firewall.bat') {
        Copy-Item -LiteralPath $file -Destination 'dist' -Force
    }
    # Never ship development credentials or overwrite an existing deployment config.
    if (-not (Test-Path -LiteralPath 'dist\config.json')) {
        Copy-Item -LiteralPath 'config.example.json' -Destination 'dist\config.json'
    }
    $sample = 'dist\custom\game\sample_tap'
    $null = New-Item -ItemType Directory -Force -Path $sample
    Get-ChildItem -LiteralPath 'custom\game\sample_tap' | Copy-Item -Destination $sample -Recurse -Force
    Get-Item -LiteralPath 'dist\game_server.exe' | Format-List FullName,Length
} finally { Pop-Location }
