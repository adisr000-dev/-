@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Updating...
git pull
cd barber-app
echo Building website...
call npx expo export --platform web
echo Publishing...
call npx --yes eas-cli@latest deploy --prod
pause
