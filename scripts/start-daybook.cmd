@echo off
rem Starts Daybook (if it isn't running yet) and opens it in the default browser.
rem The Start menu shortcut points here. Closing the minimized "Daybook server"
rem window stops Daybook; your data is saved after every change.

cd /d "%~dp0.."
if "%PORT%"=="" set PORT=4321
set URL=http://127.0.0.1:%PORT%
rem Full paths, so other tools with the same names on PATH (e.g. Git Bash's) aren't used.
set CURL=%SystemRoot%\System32\curl.exe
rem A one-second pause; "ping" is used because "timeout" fails without a console.
set PAUSE1=%SystemRoot%\System32\PING.EXE -n 2 127.0.0.1

rem Already running? Then just open it.
"%CURL%" -s -o nul "%URL%/api/gmail/status" && goto open

rem Right after Node.js is installed, Explorer may not have the new PATH yet.
set "NODE=node"
where node >nul 2>nul || set "NODE=%ProgramFiles%\nodejs\node.exe"

start "Daybook server" /min "%NODE%" server.js

rem Wait up to 20 seconds for the server to answer.
for /l %%i in (1,1,20) do (
  %PAUSE1% >nul
  "%CURL%" -s -o nul "%URL%/api/gmail/status" && goto open
)
echo Daybook didn't start. Run "npm start" in %CD% to see why.
pause
exit /b 1

:open
rem Lets tests start the server without popping up a browser.
if not "%DAYBOOK_NO_BROWSER%"=="" exit /b 0
start "" "%URL%"
