@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  start "" "http://localhost:5500/auth/auth-login.html"
  py -m http.server 5500
  goto :eof
)
where python >nul 2>nul
if %errorlevel%==0 (
  start "" "http://localhost:5500/auth/auth-login.html"
  python -m http.server 5500
  goto :eof
)
echo Python was not found. Use VS Code Live Server instead.
pause
