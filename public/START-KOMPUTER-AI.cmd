@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Brak Node.js 22 lub nowszego. Zainstaluj go z https://nodejs.org
 pause
 exit /b 1
)
node komputer-ai.mjs komputer-ai.json
pause
