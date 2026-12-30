[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$header = Join-Path $root 'third_party\vdj_sdk\vdjPlugin8.h'
if (Test-Path -LiteralPath $header) {
    Write-Host 'Keeping the existing vdjPlugin8.h.'
    return
}
$work = Join-Path $root 'build\sdk'
$null = [IO.Directory]::CreateDirectory($work)
$archive = Join-Path $work 'VirtualDJ8_SDK_20211003.zip'
$url = 'https://virtualdj.com/developers/VirtualDJ8_SDK_20211003.zip'
$expected = '77C23717509838F518D3176B088B97E8242CE357C2D78CE851D70386AE9F341E'
if (-not (Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive).Hash -ne $expected) {
    Invoke-WebRequest -Uri $url -OutFile $archive -UseBasicParsing -TimeoutSec 60
}
if ((Get-FileHash -LiteralPath $archive).Hash -ne $expected) {
    throw 'Official SDK archive has changed. Check it manually using third_party/vdj_sdk/README.md.'
}
$extracted = Join-Path $work 'official'
Expand-Archive -LiteralPath $archive -DestinationPath $extracted -Force
$source = Join-Path $extracted 'vdjPlugin8.h'
if ((Get-FileHash -LiteralPath $source).Hash -ne '06CC9B63DF2B8E3584E3F77C8FE12ABBC58D04EE38AFE9038E078055A9690297') {
    throw 'Unexpected SDK header.'
}
[IO.File]::Copy($source, $header, $false)
Write-Host "SDK installed at $header"
