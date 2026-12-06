@echo off
rem Installs or updates Daybook for this Windows user. Double-click to run.

rem Opened straight from inside the zip, this file is alone in a temp folder.
if not exist "%~dp0scripts\setup-daybook.ps1" (
  echo Please extract the zip first: right-click it, choose "Extract All",
  echo then double-click "Set up Daybook" in the extracted folder.
  echo.
  pause
  exit /b 1
)

"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-daybook.ps1"
echo.
pause
