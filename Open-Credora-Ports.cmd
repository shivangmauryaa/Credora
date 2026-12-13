@echo off
setlocal
title Open Credora ports for this Wi-Fi
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Requesting administrator permission...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)
echo Adding inbound firewall rule for Credora (TCP 8000-8001)...
netsh advfirewall firewall delete rule name="Credora 8000-8001" >nul 2>&1
netsh advfirewall firewall add rule name="Credora 8000-8001" dir=in action=allow protocol=TCP localport=8000-8001 profile=any
if %errorlevel%==0 (
    echo.
    echo Done. Anyone on this Wi-Fi can now open:
    echo   Desktop UI : http://YOUR-LAN-IP:8000/   ^(this PC: http://127.0.0.1:8000/^)
    echo   iPhone UI  : http://YOUR-LAN-IP:8001/   ^(this PC: http://127.0.0.1:8001/^)
    echo Run "ipconfig" to see the LAN IPv4 address.
) else (
    echo Could not add the firewall rule.
)
echo.
pause
