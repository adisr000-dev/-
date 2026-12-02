@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Photo Organizer ===
python -m pip install --quiet --upgrade pillow pillow-heif
echo.
set /p SRC=Drag the SOURCE folder (iPhone import) here and press Enter: 
set /p DST=Drag the DESTINATION folder (external drive) here and press Enter: 
echo.
echo --- Dry run ---
python organize_photos.py %SRC% %DST% --dry-run
echo.
set /p OK=Copy for real? (y/n): 
if /i "%OK%"=="y" python organize_photos.py %SRC% %DST%
pause
