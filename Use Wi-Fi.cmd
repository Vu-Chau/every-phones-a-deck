@echo off
rem Double-click this file to use the deck without the cable. The work is in tools\setup.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\setup.ps1" -Wifi
echo.
pause
