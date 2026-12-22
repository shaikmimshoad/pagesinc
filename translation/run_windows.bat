@echo off
chcp 65001 >nul
set PYTHONUTF8=1
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  echo Installing libraries, first run only...
  python -m venv .venv
  .venv\Scripts\python -m pip install -r requirements.txt
)
echo Starting translator...
.venv\Scripts\python pptbuddy_translate.py %*
echo.
echo Finished or stopped. Read any message above.
pause
