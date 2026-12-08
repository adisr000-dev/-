@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Updating...
git checkout -- barber-app/app.json
git pull
cd barber-app
call npm install
set SHOP=torim
echo Building Torim for iPhone and sending it to App Store Connect...
call npx --yes eas-cli@latest build --platform ios --profile production --auto-submit
echo.
pause
