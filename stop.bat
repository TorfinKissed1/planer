@echo off
rem Stops the planner server listening on port 4747.
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 4747 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }"
echo Planner stopped.
timeout /t 2 >nul
