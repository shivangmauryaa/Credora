@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    echo The Credora Python environment is missing. See BACKEND.md.
    pause
    exit /b 1
)
echo Open http://127.0.0.1:4181/ in your browser. Press Ctrl+C to stop.
".venv\Scripts\python.exe" -m uvicorn app:app --host 127.0.0.1 --port 4181
if errorlevel 1 pause
