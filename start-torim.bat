@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Updating...
git pull
cd barber-app
set SHOP=torim
echo.
echo Scan the QR code with Expo Go on your phone.
echo Keep this window open while testing.
echo.
npx expo start --tunnel --go
pause
