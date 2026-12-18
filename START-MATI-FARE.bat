@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install Node.js 20.19 or newer, then try again.
  pause
  exit /b 1
)

if not exist "node_modules\express" (
  echo Project dependencies are missing. Run npm install in this folder first.
  pause
  exit /b 1
)
if not exist "node_modules\dotenv" (
  echo Project dependencies are missing. Run npm install in this folder first.
  pause
  exit /b 1
)
if not exist "node_modules\mysql2" (
  echo Project dependencies are missing. Run npm install in this folder first.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $response = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:3000/api/auth/status'; if ($response.StatusCode -eq 200) { exit 0 } } catch {}; exit 1" >nul 2>nul
if not errorlevel 1 goto open_browser

start "Mati Fare Management Server" /min cmd.exe /k "cd /d ""%~dp0"" && npm start"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$ready = $false; 1..30 | ForEach-Object { if (-not $ready) { try { $response = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:3000/api/auth/status'; $ready = $response.StatusCode -eq 200 } catch {}; if (-not $ready) { Start-Sleep -Seconds 1 } } }; if ($ready) { exit 0 } else { exit 1 }" >nul 2>nul
if errorlevel 1 (
  echo The app server did not become ready.
  echo Check the minimized server window. Make sure your MySQL or MariaDB service is running and .env is configured.
  pause
  exit /b 1
)

:open_browser
start "" "http://localhost:3000"
exit /b 0
