@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python lan.py
) else (
  py -3 lan.py
)
if errorlevel 1 (
  echo Install Python 3.9+ from python.org if it is missing.
  pause
)
