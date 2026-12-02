#!/bin/bash
cd "$(dirname "$0")"
echo "=== Photo Organizer ==="
python3 -m pip install --quiet --user --upgrade pillow pillow-heif
echo
read -r -p "Drag the SOURCE folder (iPhone import) here and press Enter: " SRC
read -r -p "Drag the DESTINATION folder (external drive) here and press Enter: " DST
SRC=$(eval echo "$SRC"); DST=$(eval echo "$DST")
echo; echo "--- Dry run ---"
python3 organize_photos.py "$SRC" "$DST" --dry-run
echo
read -r -p "Copy for real? (y/n): " OK
[[ "$OK" =~ ^[Yy]$ ]] && python3 organize_photos.py "$SRC" "$DST"
read -r -p "Press Enter to close"
