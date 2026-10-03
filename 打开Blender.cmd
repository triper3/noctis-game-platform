@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\blender\run-blender.ps1" -Mode Open
if errorlevel 1 pause
