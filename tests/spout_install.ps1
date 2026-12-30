param([Parameter(Mandatory)][string]$Package, [Parameter(Mandatory)][string]$Archive)
$ErrorActionPreference='Stop'
$root = Join-Path (Split-Path -Parent $PSScriptRoot) 'build'
$temp = Join-Path $root ('spout-test-' + [guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($temp)
$plugin = Join-Path $temp 'Plugins64\VideoEffect\SpoutSender.dll'
$ini = Join-Path $temp 'Plugins64\AutoStart\VdjGameBridge.ini'
$install = Join-Path $Package 'install.bat'
& $install -HomeFolder $temp
if ($LASTEXITCODE -or (Test-Path -LiteralPath $plugin)) { throw 'Spout must be opt-in' }
Add-Content -LiteralPath $ini -Value '; keep local values'
$original = (Get-FileHash -LiteralPath $ini).Hash
& $install -HomeFolder $temp -SpoutArchive $ini
if ($LASTEXITCODE -ne 1 -or (Get-FileHash -LiteralPath $ini).Hash -ne $original) { throw 'Bad ZIP rollback failed' }
foreach ($attempt in 1,2) {
    & $install -HomeFolder $temp -SpoutArchive $Archive
    if ($LASTEXITCODE -ne 0) {throw 'Spout install failed'}
    $settings = Get-Content -LiteralPath $ini -Raw
    if ($settings -notmatch 'keep local values' -or $settings -notmatch 'spout_autostart=1') { throw 'INI update failed' }
    if ((Get-FileHash -LiteralPath $plugin).Hash -ne '142EB98993D30B5B084C22C99288A6DEFD61EC67844132314547F6F0D76D1B39') { throw 'Sender mismatch' }
}
Set-Content -LiteralPath $plugin -Value 'third-party file'
& $install -HomeFolder $temp -SpoutArchive $Archive
if ($LASTEXITCODE -ne 1 -or (Get-Content -LiteralPath $plugin) -ne 'third-party file') { throw 'Existing file was replaced' }
& (Join-Path $Package 'uninstall.bat') -HomeFolder $temp
if ($LASTEXITCODE -or !(Test-Path -LiteralPath $plugin)) {throw 'Sender should remain independent'}
$testDir = Get-Item -LiteralPath $temp
if ($testDir.Parent.FullName -ne $root -or $testDir.Name -notmatch '^spout-test-[a-f0-9]{32}$') {throw 'Invalid test folder'}
Remove-Item -LiteralPath $testDir.FullName -Recurse -Force
Write-Host 'Spout opt-in, hashes, rollback, repeat install and uninstall passed.'
