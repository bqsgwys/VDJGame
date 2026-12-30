@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy.ps1" -Action Uninstall %*
set "rc=%errorlevel%"
if "%~1"=="" pause
exit /b %rc%
