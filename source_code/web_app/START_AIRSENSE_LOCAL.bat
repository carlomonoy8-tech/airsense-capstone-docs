@echo off
title AirSense Web Dashboard v2.0 - Local Launcher
echo ====================================================================
echo   AirSense: IoT-Based AC Dust Condition Monitoring Dashboard v2.0
echo   Caraga State University Cabadbaran Campus (CSUCC)
echo ====================================================================
echo.
echo Starting local web server at http://localhost:8080/index.html ...
echo Keep this black window open while viewing the dashboard locally.
echo Press CTRL+C to stop the local server when finished.
echo.
start "" "http://localhost:8080/index.html"
python -m http.server 8080
if errorlevel 1 (
    echo.
    echo [Notice] Python was not found in PATH. Trying PHP built-in server...
    php -S localhost:8080
)
pause
