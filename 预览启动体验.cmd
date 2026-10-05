@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\preview-launcher.ps1"
if errorlevel 1 (
  pause
  exit /b 1
)
start "" "http://127.0.0.1:4178/#/games/forest-letters"
