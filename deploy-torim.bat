@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Updating...
git pull
cd barber-app
echo Building Torim website...
set SHOP=torim
set EXPO_PUBLIC_BOOKING_URL=https://matan-sarusi--torim.expo.app
call npx expo export --platform web
echo Publishing Torim (Matan's site is not touched)...
call npx --yes eas-cli@latest deploy --alias torim
echo.
echo Torim address: https://matan-sarusi--torim.expo.app
pause
