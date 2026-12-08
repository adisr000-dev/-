@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Updating...
git checkout -- barber-app/app.json
git pull
cd barber-app
call npm install
set SHOP=torim
echo Building Torim for Android (file for Google Play)...
call npx --yes eas-cli@latest build --platform android --profile production
echo.
pause
