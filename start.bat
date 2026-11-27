@echo off
rem Starts the planner server in the background (if needed) and opens it in the browser.
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0scripts\start.ps1"
