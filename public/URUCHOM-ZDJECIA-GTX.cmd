@echo off
cd /d "%~dp0"
node local-photo-worker.mjs komputer-ai.json --first-only
pause
