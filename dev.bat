@echo off
chcp 65001 >nul
title FITNESS ELITE - dev server
cd /d "%~dp0"

echo ==============================================
echo   FITNESS ELITE - режим разработки (Dev)
echo   URL: http://localhost:8080/
echo   Горячая подмена модулей: включена
echo   Останов: Ctrl+C (или просто закройте окно)
echo ==============================================
echo.

where python >nul 2>nul
if %errorlevel%==0 (
  python dev-server.py 8080
) else (
  where py >nul 2>nul
  if %errorlevel%==0 (
    py dev-server.py 8080
  ) else (
    echo Python не найден. Установите его с python.org и повторите.
    pause
  )
)

pause
