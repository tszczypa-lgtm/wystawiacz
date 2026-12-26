@echo off
cd /d "%~dp0"
node local-draft-worker.mjs komputer-ai.json http://127.0.0.1:1235
pause
