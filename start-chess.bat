@echo off
setlocal
title LAN Chess
cd /d "%~dp0"
if "%PORT%"=="" set "PORT=3000"

rem Prefer the bundled runtime of the portable folder, otherwise an installed Node.
set "NODE=%~dp0runtime\node.exe"
if exist "%NODE%" goto have_node
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 22 or newer, or use the portable folder.
  pause
  exit /b 1
)
set "NODE=node"

:have_node
if not exist "dist\server.mjs" (
  echo The app is not built yet. Run:  npm install   and then   npm run build
  pause
  exit /b 1
)

rem Open the browser on this PC once the server has had a moment to start.
if not "%NOBROWSER%"=="1" start "" /min cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:%PORT%"

"%NODE%" "dist\server.mjs"
pause
