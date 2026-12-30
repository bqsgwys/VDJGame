@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
net session >nul 2>&1
if errorlevel 1 (
    echo 请右键以管理员身份运行
    pause
    exit /b 1
)
set "port=%~1"
setlocal EnableDelayedExpansion
if not defined port set "port=8080"
set "check=!port!"
for %%d in (0 1 2 3 4 5 6 7 8 9) do if defined check set "check=!check:%%d=!"
if defined check goto :invalid
if "!port:~0,1!"=="0" goto :invalid
if not "!port:~5!"=="" goto :invalid
if !port! GTR 65535 goto :invalid
set "rule=VdjArcadeCore TCP !port!"
netsh advfirewall firewall delete rule name="!rule!" dir=in >nul 2>&1
netsh advfirewall firewall add rule name="!rule!" dir=in action=allow protocol=TCP localport=!port! profile=private,public
if errorlevel 1 (
    echo 防火墙规则创建失败。
    pause
    exit /b 1
)
echo 已放行 VdjArcadeCore 入站 TCP !port!，适用于专用和公用网络。
pause
exit /b 0
:invalid
echo 请输入 1 到 65535 的十进制端口。
pause
exit /b 2
