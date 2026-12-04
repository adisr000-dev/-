@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Updating...
git pull
cd barber-app
npx expo start --tunnel
pause
