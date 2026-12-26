@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Brak Node.js. Zainstaluj Node.js 22 lub nowszy z https://nodejs.org
  pause
  exit /b 1
)
node local-photo-worker.mjs komputer-ai.json
pause
