@echo off
rem Starts Smart Kirana on this computer: http://localhost:3000
cd /d "%~dp0"
for /d %%D in ("%LOCALAPPDATA%\node-portable\node-v*") do set "PATH=%%D;%PATH%"
if not exist node_modules call npm install
if not exist .next\BUILD_ID call npm run build
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000"
call npm start
pause
