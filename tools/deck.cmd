@echo off
rem Runs one of the deck's tools: release, wifi, app or check. The work is in tools\deck.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deck.ps1" %*
