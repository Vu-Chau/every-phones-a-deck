@echo off
rem Double-click this file to build the Android app and put it on the connected phone.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\setup.ps1" -App
echo.
pause
