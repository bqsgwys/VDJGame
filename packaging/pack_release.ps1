[CmdletBinding()]
param(
    [string]$BackendDir,
    [string]$Python,
    [switch]$Arcade
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
$build = Join-Path $root 'build\release'
$dist = Join-Path $root 'dist'
$packageName = if ($Arcade) { 'VdjGameBridge_Arcade' } else { 'VdjGameBridge_Release' }
$release = Join-Path $dist $packageName
$archive = Join-Path $dist ($packageName + '.zip')
$env:MSBUILDDISABLENODEREUSE = '1'

function Assert-ExitCode([string]$step) {
    if ($LASTEXITCODE -ne 0) { throw "$step failed with exit code $LASTEXITCODE" }
}
function Move-ReleaseFolder([string]$from, [string]$to) {
    # Antivirus scans can briefly hold the freshly executed frozen EXE open.
    for ($i = 0; $i -lt 20; $i++) {
        try {
            [IO.Directory]::Move($from, $to)
            return
        } catch {
            if ($i -eq 19) { throw }
            Start-Sleep -Milliseconds 250
        }
    }
}
function Find-CMake {
    $command = Get-Command cmake.exe -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    $vswhere = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (Test-Path -LiteralPath $vswhere) {
        $found = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -find 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
        if ($found) { return $found }
    }
    throw 'Install Visual Studio C++ x64 build tools, Windows SDK and CMake.'
}
function Get-MockPython {
    if ($Python) { return (Get-Command $Python).Source }
    $exe = Join-Path $root '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $exe)) {
        $venv = Join-Path $root '.venv'
        if (Get-Command py.exe -ErrorAction SilentlyContinue) {
            & py.exe -3 -m venv $venv
        } else {
            & python.exe -m venv $venv
        }
        Assert-ExitCode 'Create local Python environment'
    }
    & $exe -c "import importlib.util,sys;sys.exit(importlib.util.find_spec('PyInstaller') is None)"
    if ($LASTEXITCODE -ne 0) {
        & $exe -m pip install --only-binary=:all: 'pyinstaller>=6.14,<7' | Out-Host
        Assert-ExitCode 'Install PyInstaller'
    }
    return $exe
}

if ($Arcade) {
    if ($BackendDir) { throw 'Select either -Arcade or -BackendDir.' }
    $core = Join-Path $root 'VdjArcadeCore'
    & (Join-Path $core 'scripts\build_windows.ps1')
} elseif ($BackendDir) {
    $BackendDir = (Resolve-Path -LiteralPath $BackendDir).ProviderPath
    if (-not (Test-Path -LiteralPath (Join-Path $BackendDir 'game_server.exe') -PathType Leaf)) {
        throw 'BackendDir must contain game_server.exe in its root.'
    }
    foreach ($entry in (Get-ChildItem -LiteralPath $BackendDir -Recurse -Force)) {
        if ($entry.Name -like '.env*' -or $entry.Name -eq '.git' -or
            $entry.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw 'Supply a clean backend runtime folder without environment files, Git metadata or links.'
        }
    }
} else {
    $Python = Get-MockPython
    & $Python -c "import struct,sys;sys.exit(struct.calcsize('P') != 8)"
    Assert-ExitCode '64-bit Python check'
}
$cmake = Find-CMake
$ctest = Join-Path (Split-Path -Parent $cmake) 'ctest.exe'
& (Join-Path $PSScriptRoot 'get_sdk.ps1')
$options = @('-DVDJ_BUILD_PLUGIN=ON','-DBUILD_TESTING=ON')
if ($Python) { $options += "-DPython3_EXECUTABLE=$Python" }
& $cmake -S $root -B $build -A x64 @options
Assert-ExitCode 'Configure'
& $cmake --build $build --config Release -- /m:1 /nr:false
Assert-ExitCode 'Build'
& $ctest --test-dir $build -C Release --output-on-failure
Assert-ExitCode 'CTest'

$dll = Join-Path $build 'Release\VdjGameBridge.dll'
$linker = (Select-String -LiteralPath (Join-Path $build 'CMakeCache.txt') -Pattern '^CMAKE_LINKER:FILEPATH=(.+)$').Matches[0].Groups[1].Value
$dumpbin = Join-Path (Split-Path -Parent $linker) 'dumpbin.exe'
$report = (& $dumpbin /headers /exports /dependents $dll) -join [Environment]::NewLine
Assert-ExitCode 'dumpbin'
if ($report -notmatch '8664 machine \(x64\)' -or $report -notmatch '(?m)\sDllGetClassObject\s*$' -or
    $report -match '(?i)(VCRUNTIME|MSVCP|MSVCR\d|UCRTBASE|api-ms-win-crt-)[\w.-]*\.dll') {
    throw "DLL architecture, export or runtime dependency check failed. $report"
}
Write-Host 'Verified x64, DllGetClassObject and no dynamic VC runtime dependency.'

$null = [IO.Directory]::CreateDirectory($dist)
$staging = Join-Path $dist ('.stage-' + [guid]::NewGuid().ToString('N'))
$stage = Join-Path $staging $packageName
$backend = Join-Path $stage 'backend'
$null = [IO.Directory]::CreateDirectory($backend)
Copy-Item -LiteralPath $dll -Destination $stage
foreach ($name in 'deploy.ps1','install.bat','uninstall.bat') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $stage
}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'VdjGameBridge.ini.template') -Destination (Join-Path $stage 'VdjGameBridge.ini')
if ($Arcade) {
    # Package only distributable files. Never include a developer's live config or session data.
    $runtime = Join-Path $core 'dist'
    & (Join-Path $build 'tests\Release\plugin_tests.exe') $dll (Join-Path $runtime 'game_server.exe') --arcade
    Assert-ExitCode 'Arcade DLL and Go settings integration'
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'VJ-Arcade.txt') -Destination (Join-Path $stage 'VJ.txt')
    Copy-Item -LiteralPath (Join-Path $core 'README.md') -Destination $stage
    $guide = Join-Path $stage 'docs'
    $null = [IO.Directory]::CreateDirectory($guide)
    foreach ($name in 'dual.png','admin-mobile.png','admin-desktop.png','external.png','spectator.png') {
        Copy-Item -LiteralPath (Join-Path $core "docs\$name") -Destination $guide
    }
    foreach ($name in 'allow_firewall.bat','remove_firewall.bat') {
        Copy-Item -LiteralPath (Join-Path $runtime $name) -Destination $stage
    }
    foreach ($name in 'game_server.exe','config.example.json') {
        Copy-Item -LiteralPath (Join-Path $runtime $name) -Destination $backend
    }
    Copy-Item -LiteralPath (Join-Path $runtime 'config.example.json') -Destination (Join-Path $backend 'config.json')
    $sample = Join-Path $backend 'custom\game\sample_tap'
    $null = [IO.Directory]::CreateDirectory((Join-Path $sample 'assets'))
    foreach ($name in 'game.json','play.html','screen.html','assets\badge.svg') {
        Copy-Item -LiteralPath (Join-Path $runtime "custom\game\sample_tap\$name") -Destination (Join-Path $sample $name)
    }
    & (Join-Path $root 'tests\deploy_test.ps1') -Package $stage
} elseif ($BackendDir) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'VJ.txt') -Destination $stage
    Get-ChildItem -LiteralPath $BackendDir -Force | Copy-Item -Destination $backend -Recurse -Force
} else {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'VJ.txt') -Destination $stage
    $work = Join-Path $root 'build\pyinstaller'
    $null = [IO.Directory]::CreateDirectory($work)
    & $Python -m PyInstaller --onefile --console --noconfirm --noupx --log-level WARN --name game_server --distpath $backend --workpath $work --specpath $work (Join-Path $root 'mock_backend\server.py')
    Assert-ExitCode 'Freeze mock backend'
    & $Python (Join-Path $root 'tests\mock_test.py') (Join-Path $backend 'game_server.exe')
    Assert-ExitCode 'Frozen backend test'
    & (Join-Path $root 'tests\deploy_test.ps1') -Package $stage
}
$stagingItem = Get-Item -LiteralPath $staging -Force
if ($stagingItem.Parent.FullName -ne $dist -or $stagingItem.Name -notmatch '^\.stage-[a-f0-9]{32}$' -or
    ($stagingItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid staging folder' }
$newZip = Join-Path $staging ($packageName + '.zip')
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $newZip, [IO.Compression.CompressionLevel]::Optimal, $true)
$previous = Join-Path $staging 'previous'
if (Test-Path -LiteralPath $release) {
    $current = Get-Item -LiteralPath $release -Force
    if ($current.FullName -ne $release -or $current.Parent.FullName -ne $dist -or
        ($current.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        -not (Test-Path -LiteralPath (Join-Path $release 'VdjGameBridge.dll'))) {
        throw "Refusing to replace unrelated output $release"
    }
    Move-ReleaseFolder $current.FullName $previous
}
try {
    Move-ReleaseFolder $stage $release
    if (Test-Path -LiteralPath $archive) {
        [IO.File]::Replace($newZip, $archive, (Join-Path $staging 'previous.zip'))
    } else {
        [IO.File]::Move($newZip, $archive)
    }
} catch {
    if (-not (Test-Path -LiteralPath $stage) -and (Test-Path -LiteralPath $release)) {
        Move-ReleaseFolder $release $stage
    }
    if (Test-Path -LiteralPath $previous) { Move-ReleaseFolder $previous $release }
    throw
}
Remove-Item -LiteralPath $stagingItem.FullName -Recurse -Force
Write-Host "Ready: $archive"
