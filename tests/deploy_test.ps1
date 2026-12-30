[CmdletBinding()]
param([Parameter(Mandatory)][string]$Package)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
$work = Join-Path $root 'build'
$sandbox = Join-Path $work ('deploy-' + [guid]::NewGuid().ToString('N'))
$homeDir = Join-Path $sandbox '测试 目录\VirtualDJ'
$destination = Join-Path $homeDir 'Plugins64\AutoStart'
$null = [IO.Directory]::CreateDirectory($destination)
$packageDir = Join-Path $sandbox '分发 包'
Copy-Item -LiteralPath $Package -Destination $packageDir -Recurse
$nested = Join-Path $packageDir 'backend\子目录'
$null = [IO.Directory]::CreateDirectory($nested)
Set-Content -LiteralPath (Join-Path $nested '附加.txt') -Value '随包资源' -Encoding UTF8

function Invoke-Batch([string]$name, [int]$exitCode = 0) {
    & (Join-Path $packageDir $name) -HomeFolder $homeDir
    if ($LASTEXITCODE -ne $exitCode) { throw "$name returned $LASTEXITCODE instead of $exitCode" }
}

$ini = Join-Path $destination 'VdjGameBridge.ini'
$dll = Join-Path $destination 'VdjGameBridge.dll'
$foreign = Join-Path $destination 'OtherPlugin.dll'
Set-Content -LiteralPath $foreign -Value 'other'
Set-Content -LiteralPath $dll -Value 'occupied'
Invoke-Batch 'install.bat' 1
if ((Get-Content -LiteralPath $dll) -ne 'occupied') { throw 'Existing DLL was overwritten' }
Remove-Item -LiteralPath $dll
Invoke-Batch 'install.bat'
foreach ($name in 'VdjGameBridge.dll','VdjGameBridge.ini','backend\game_server.exe','backend\子目录\附加.txt') {
    $expected = (Get-FileHash -LiteralPath (Join-Path $packageDir $name)).Hash
    if ((Get-FileHash -LiteralPath (Join-Path $destination $name)).Hash -ne $expected) {
        throw "Installed bytes differ for $name"
    }
}
Invoke-Batch 'uninstall.bat'
if ((Test-Path -LiteralPath $dll) -or (Test-Path -LiteralPath $ini) -or
    (Test-Path -LiteralPath (Join-Path $destination 'backend'))) { throw 'Incomplete uninstall' }
Invoke-Batch 'install.bat'
$save = Join-Path $destination 'backend\save.txt'
$configFile = Join-Path $destination 'backend\config.json'
$hasConfig = Test-Path -LiteralPath $configFile
if ($hasConfig) { Set-Content -LiteralPath $configFile -Encoding UTF8 -Value '{"obs":{"enabled":false}}' }
Set-Content -LiteralPath $save -Value 'keep'
Add-Content -LiteralPath $ini -Value '; modified'
Invoke-Batch 'install.bat'
if ((Get-Content -LiteralPath $ini -Raw) -notmatch 'modified') { throw 'Upgrade lost settings' }
if ($hasConfig -and (Get-Content -LiteralPath $configFile -Raw) -notmatch '"enabled":false') { throw 'Upgrade lost backend settings' }
Invoke-Batch 'uninstall.bat'
if ($hasConfig -and ((Test-Path -LiteralPath $configFile) -or
    -not (Get-ChildItem -LiteralPath (Split-Path $configFile) -Filter 'config.json.*.bak'))) {
    throw 'Uninstall did not preserve local backend settings'
}
$saved = Get-ChildItem -LiteralPath $destination -Filter 'VdjGameBridge.ini.*.bak'
if ((Get-Content -LiteralPath $foreign) -ne 'other' -or (Get-Content -LiteralPath $save) -ne 'keep' -or
    (Get-Content -LiteralPath $saved.FullName -Raw) -notmatch 'modified' -or (Test-Path -LiteralPath $dll)) {
    throw 'User files or installed files were handled incorrectly'
}
Invoke-Batch 'install.bat'
Invoke-Batch 'uninstall.bat'
if ((Get-Content -LiteralPath $save) -ne 'keep') { throw 'Reinstall lost game data' }
$testDir = Get-Item -LiteralPath $sandbox
if ($testDir.Parent.FullName -ne $work -or $testDir.Name -notmatch '^deploy-[a-f0-9]{32}$') {
    throw 'Unexpected test directory'
}
Remove-Item -LiteralPath $testDir.FullName -Force -Recurse
Write-Host 'Installer and uninstaller passed.'
