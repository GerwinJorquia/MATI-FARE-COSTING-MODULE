@echo off
setlocal
cd /d "%~dp0"
set "XAMPP_DIR=%USERPROFILE%\Desktop\xampp"

if not exist "%XAMPP_DIR%\mysql_start.bat" (
  echo XAMPP MySQL startup was not found at "%XAMPP_DIR%".
  echo Update XAMPP_DIR in this file if XAMPP is installed elsewhere.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "if (Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }" >nul 2>nul
if not errorlevel 1 goto start_app

start "Mati Fare XAMPP MySQL" /min cmd.exe /k "cd /d ""%XAMPP_DIR%"" && call mysql_start.bat"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$ready = $false; 1..30 | ForEach-Object { if (-not $ready) { $ready = [bool](Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue); if (-not $ready) { Start-Sleep -Seconds 1 } } }; if ($ready) { exit 0 } else { exit 1 }" >nul 2>nul
if errorlevel 1 (
  echo XAMPP MySQL did not start. Check the minimized XAMPP MySQL window.
  pause
  exit /b 1
)

:start_app
call "%~dp0START-MATI-FARE.bat"
exit /b %errorlevel%
