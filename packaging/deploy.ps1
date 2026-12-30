[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Install', 'Uninstall', 'Locate')][string]$Action,
    [string]$HomeFolder,
    [switch]$Spout,
    [string]$SpoutArchive
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Find-PluginDirectory {
    if ($HomeFolder) {
        $homePath = (Resolve-Path -LiteralPath $HomeFolder).ProviderPath
        return Join-Path $homePath 'Plugins64\AutoStart'
    }
    $homes = @(
        (Join-Path $env:LOCALAPPDATA 'VirtualDJ')
        (Join-Path $env:USERPROFILE 'Documents\VirtualDJ')
    )
    foreach ($key in 'HKCU:\Software\VirtualDJ','HKLM:\Software\VirtualDJ','HKLM:\Software\WOW6432Node\VirtualDJ') {
        try {
            $value = Get-ItemPropertyValue -LiteralPath $key -Name HomeFolder -ErrorAction Stop
        } catch { continue }
        if ($value -and [IO.Path]::IsPathRooted($value)) { $homes += $value }
    }
    foreach ($candidate in $homes) {
        if (Test-Path -LiteralPath (Join-Path $candidate 'Plugins64') -PathType Container) {
            return Join-Path $candidate 'Plugins64\AutoStart'
        }
    }
    foreach ($candidate in $homes) {
        if (Test-Path -LiteralPath $candidate -PathType Container) {
            return Join-Path $candidate 'Plugins64\AutoStart'
        }
    }
    throw '找不到 VirtualDJ 数据目录。请先运行一次 VirtualDJ 再退出。'
}

function Assert-Closed {
    if (Get-Process -Name virtualdj -ErrorAction SilentlyContinue) {
        throw 'VirtualDJ 正在运行。请退出 VirtualDJ 后再双击脚本。'
    }
}

function Get-BridgeFileDigest([string]$Path) {
    # A .bat launched from pwsh can pass an incompatible PSModulePath to
    # Windows PowerShell 5.1. Keep file verification independent of autoload.
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $stream = [IO.File]::OpenRead($Path)
        try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
        finally { $stream.Dispose() }
    } finally { $sha.Dispose() }
}

function Get-TargetFile([string]$relative) {
    if ($relative -notin @($dll, $ini) -and
        ($relative -notmatch '^backend\\[^:/*?"<>|]+$' -or
         $relative -match '(^|\\)(\.{1,2}|)(\\|$)' -or $relative -match '[ .](\\|$)')) {
        throw "安装清单中的路径无效 $relative"
    }
    $file = [IO.Path]::GetFullPath((Join-Path $target $relative))
    if (-not $file.StartsWith(($target + '\'), [StringComparison]::OrdinalIgnoreCase)) {
        throw "文件超出安装目录 $relative"
    }
    $part = $file
    while ($part -ne $target) {
        if (Test-Path -LiteralPath $part) {
            $item = Get-Item -LiteralPath $part -Force
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                throw "不能覆盖重解析点 $part"
            }
        }
        $part = [IO.Path]::GetDirectoryName($part)
    }
    return $file
}

function Install-SpoutSender([string]$stage) {
    # Independent LGPL-3.0 plugin, fetched directly from the publisher on opt-in.
    # Never replace or claim ownership of another application's video effect.
    $directory = Join-Path (Split-Path -Parent $target) 'VideoEffect'
    $output = Join-Path $directory 'SpoutSender.dll'
    $digest = '142EB98993D30B5B084C22C99288A6DEFD61EC67844132314547F6F0D76D1B39'
    foreach ($path in $directory, $output) {
        if ((Test-Path -LiteralPath $path) -and
            ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Refusing a link at $path"
        }
    }
    if (Test-Path -LiteralPath $output) {
        if ((Get-BridgeFileDigest $output) -ne $digest) { throw "Keeping a different SpoutSender at $output. Check its version first." }
        return
    }
    if ($SpoutArchive) {
        $zip = (Resolve-Path -LiteralPath $SpoutArchive).ProviderPath
    } else {
        $zip = Join-Path $stage 'SpoutVDJ_V2009.zip'
        Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -OutFile $zip -Uri 'https://github.com/leadedge/SpoutVDJ/releases/download/v2009/SpoutVDJ_V2009.zip'
    }
    if ((Get-BridgeFileDigest $zip) -ne 'EF8A41DE53D946DF45FF626DD22821FB8C962220C507791136FB049B65498FAA') {
        throw 'Unexpected SpoutVDJ v2009 archive'
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead($zip)
    $file = Join-Path $stage 'SpoutSender.dll'
    try {
        $entry = $archive.GetEntry('SpoutVDJ_V2009/SpoutSender.dll')
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $file)
    } finally { $archive.Dispose() }
    if ((Get-BridgeFileDigest $file) -ne $digest) { throw 'Unexpected SpoutSender binary' }
    $null = [IO.Directory]::CreateDirectory($directory)
    [IO.File]::Move($file, $output)
}

function Install-Bridge {
    Assert-Closed
    if (($Spout -or $SpoutArchive) -and $Action -ne 'Install') { throw 'Spout is an install option only.' }
    $old = @{}
    if (Test-Path -LiteralPath $manifest -PathType Leaf) {
        $record = Get-Content -LiteralPath $manifest -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($record.version -ne 1) { throw '无法识别安装清单。' }
        foreach ($entry in $record.files) {
            $null = Get-TargetFile $entry.name
            $old[$entry.name] = $entry.hash
        }
    } elseif ($Action -eq 'Uninstall') {
        Write-Host '未找到本插件的安装清单，未删除任何文件。'
        return
    }
    $new = @{}
    if ($Action -eq 'Install') {
        foreach ($needed in $dll, $ini, 'backend\game_server.exe') {
            if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $needed) -PathType Leaf)) {
                throw "分发包缺少 $needed，请先完整解压。"
            }
        }
        $names = @($dll, $ini)
        foreach ($item in (Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'backend') -Recurse -Force)) {
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw '后端目录不能含链接。' }
            if (-not $item.PSIsContainer) { $names += $item.FullName.Substring($PSScriptRoot.Length + 1) }
        }
        foreach ($name in $names) {
            $file = Get-TargetFile $name
            if ((Test-Path -LiteralPath $file) -and -not $old.ContainsKey($name)) {
                throw "已有同名文件，不会覆盖 $file"
            }
            $new[$name] = Get-BridgeFileDigest (Join-Path $PSScriptRoot $name)
        }
    }

    $retire = @()
    $preserve = @()
    foreach ($name in $old.Keys) {
        $file = Get-TargetFile $name
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { continue }
        if ((Get-BridgeFileDigest $file) -ne $old[$name]) {
            $isConfig = $name -in @($ini, 'backend\config.json')
            if ($Action -eq 'Uninstall' -and $isConfig) {
                # A backup leaves the active filename free for a clean reinstall.
                $savedIni = $file + '.' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.bak'
                [IO.File]::Copy($file, $savedIni, $false)
                Write-Host "已备份本地配置 $savedIni"
                $retire += $name
                continue
            }
            if ($Action -eq 'Install' -and $new.ContainsKey($name) -and -not $isConfig) {
                throw "已安装的文件有本地修改，请先备份并移走 $file"
            }
            Write-Host "保留本地修改 $file"
            $preserve += $name
            if ($new.ContainsKey($name)) { $new[$name] = $old[$name] }
        } else {
            $retire += $name
        }
    }

    # Move only the files owned by this installation. Roll back on copy or hash failures.
    $null = [IO.Directory]::CreateDirectory($target)
    $backup = Join-Path $target ('.VdjGameBridge-' + [guid]::NewGuid().ToString('N'))
    $null = [IO.Directory]::CreateDirectory($backup)
    $moved = @()
    $created = @()
    try {
        Assert-Closed
        if (Test-Path -LiteralPath $manifest) { $retire += $manifestName }
        foreach ($name in $retire) {
            $saved = Join-Path $backup $name
            $null = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($saved))
            [IO.File]::Move((Join-Path $target $name), $saved)
            $moved += $name
        }
        if ($Action -eq 'Install') {
            $files = foreach ($name in $new.Keys) {
                if ($name -notin $preserve) {
                    $file = Get-TargetFile $name
                    $null = [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file))
                    [IO.File]::Copy((Join-Path $PSScriptRoot $name), $file, $false)
                    $created += $file
                    if ((Get-BridgeFileDigest $file) -ne $new[$name]) {
                        throw "复制校验失败 $file"
                    }
                }
                @{ name = $name; hash = $new[$name] }
            }
            $created += $manifest
            @{ version = 1; files = @($files) } | ConvertTo-Json -Depth 4 |
                Set-Content -LiteralPath $manifest -Encoding UTF8
            if ($Spout -or $SpoutArchive) {
                $iniPath = Get-TargetFile $ini
                $before = [IO.File]::ReadAllText($iniPath, [Text.UTF8Encoding]::new($false, $true))
                if ($before -notmatch '(?im)^\s*\[bridge\]\s*$') { throw 'Missing [bridge] section' }
                $after = $before -replace '(?im)^[ \t]*spout_autostart[ \t]*=[^\r\n]*', 'spout_autostart=1'
                if ($after -notmatch '(?im)^spout_autostart=1\r?$') {
                    $after = $before -replace '(?im)^([ \t]*\[bridge\][ \t]*)', ('$1' + [Environment]::NewLine + 'spout_autostart=1')
                }
                if ($after -cne $before) {
                    $next = Join-Path $backup 'spout.ini'
                    [IO.File]::WriteAllText($next, $after, [Text.UTF8Encoding]::new($false))
                    if ($ini -in $preserve) {
                        [IO.File]::Replace($next, $iniPath, (Join-Path $backup $ini))
                        $moved += $ini
                        $created += $iniPath
                    } else {
                        [IO.File]::Replace($next, $iniPath, (Join-Path $backup 'template.ini'))
                    }
                }
                Install-SpoutSender $backup
            }
        }
    } catch {
        foreach ($file in $created) { [IO.File]::Delete($file) }
        foreach ($name in $moved) {
            [IO.File]::Move((Join-Path $backup $name), (Join-Path $target $name))
        }
        if ([IO.Path]::GetDirectoryName($backup) -eq $target -and
            [IO.Path]::GetFileName($backup) -match '^\.VdjGameBridge-[a-f0-9]{32}$') {
            Remove-Item -LiteralPath $backup -Recurse -Force
        }
        throw
    }
    if ([IO.Path]::GetDirectoryName($backup) -eq $target -and
        [IO.Path]::GetFileName($backup) -match '^\.VdjGameBridge-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $backup -Recurse -Force
    }
    foreach ($name in $retire) {
        if ($name -notlike 'backend\*') { continue }
        $parent = [IO.Path]::GetDirectoryName((Join-Path $target $name))
        while ($parent -ne $target -and [IO.Directory]::Exists($parent) -and
               [IO.Directory]::GetFileSystemEntries($parent).Length -eq 0) {
            [IO.Directory]::Delete($parent)
            $parent = [IO.Path]::GetDirectoryName($parent)
        }
    }
    if ($Action -eq 'Install') {
        Write-Host '安装完成。现在可以打开 VirtualDJ。'
    } else {
        Write-Host '卸载完成。日志、其他插件及本地修改已保留。'
    }
}

try {
    $target = [IO.Path]::GetFullPath((Find-PluginDirectory))
    if ($Action -eq 'Locate') { Write-Output $target; exit 0 }
    $dll = 'VdjGameBridge.dll'
    $ini = 'VdjGameBridge.ini'
    $manifestName = 'VdjGameBridge.install.json'
    $manifest = Join-Path $target $manifestName
    Write-Host "VirtualDJ 插件目录 $target"
    Install-Bridge
    exit 0
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
