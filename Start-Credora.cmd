@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    echo The Credora Python environment is missing. See BACKEND.md.
    pause
    exit /b 1
)
echo Starting the full Credora app on both ports.
echo   Desktop    http://127.0.0.1:8000/
echo   Phone      http://YOUR-LAN-IP:8001/
echo Run "ipconfig" to see your IPv4 address. Press Ctrl+C in each window to stop.
start "Credora desktop :8000" /min ".venv\Scripts\python.exe" -m uvicorn app:app --host 0.0.0.0 --port 8000
start "Credora phone :8001" /min ".venv\Scripts\python.exe" -m uvicorn app:app --host 0.0.0.0 --port 8001
