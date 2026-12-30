@echo off
cd /d "%~dp0"
"%~dp0runtime\node.exe" "%~dp0start.cjs"
if errorlevel 1 pause
