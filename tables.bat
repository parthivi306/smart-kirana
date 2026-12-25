@echo off
rem Shows the database tables of the accounts kept on this computer.
cd /d "%~dp0"
for /d %%D in ("%LOCALAPPDATA%\node-portable\node-v*") do set "PATH=%%D;%PATH%"
call npm run tables
pause
