#!/usr/bin/env python3
"""
organize_photos.py - מסדר תמונות וסרטונים מהאייפון לכונן קשיח.

מה הסקריפט עושה:
  * סורק תיקיית מקור (התיקייה שאליה ייבאת את התמונות מהאייפון) כולל תתי-תיקיות.
  * קורא את תאריך הצילום האמיתי (EXIF לתמונות, מטא-דאטה של MOV/MP4 לסרטונים).
  * ממיין לקטגוריות: תמונות / סרטונים / צילומי מסך / וואטסאפ / לייב פוטו.
  * בתוך כל קטגוריה - תיקיות לפי שנה וחודש (או יום, עם --by-day).
  * מעתיק בלבד (לא מוחק ולא מזיז את המקור), מדלג על כפילויות זהות,
    ושומר קובץ לוג CSV בתיקיית היעד.

שימוש:
  python3 organize_photos.py <תיקיית_מקור> <תיקיית_יעד> [--dry-run] [--by-day]

דוגמאות:
  Windows: python organize_photos.py "C:\\Users\\Adi\\Pictures\\iPhone" "E:\\Photos"
  Mac:     python3 organize_photos.py ~/Pictures/iPhone /Volumes/MyDrive/Photos

תלויות (מומלץ, לא חובה):
  pip install pillow pillow-heif
  בלעדיהן הסקריפט עדיין עובד, אבל ישתמש בתאריך הקובץ במקום תאריך הצילום לתמונות.
"""

import argparse
import csv
import hashlib
import os
import re
import shutil
import struct
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone

# ---------------------------------------------------------------------------
# הגדרות - אפשר לשנות כאן את שמות התיקיות
# ---------------------------------------------------------------------------
FOLDERS = {
    "photo": "תמונות",
    "video": "סרטונים",
    "screenshot": "צילומי מסך",
    "whatsapp": "וואטסאפ",
    "live": "לייב פוטו",
}
NO_DATE_FOLDER = "ללא תאריך"

PHOTO_EXT = {".jpg", ".jpeg", ".heic", ".heif", ".png", ".gif", ".tif", ".tiff",
             ".dng", ".webp", ".bmp", ".raw", ".cr2", ".nef", ".arw"}
VIDEO_EXT = {".mov", ".mp4", ".m4v", ".3gp", ".avi", ".mkv"}
SKIP_EXT = {".aae", ".xmp", ".thm", ".ini", ".db", ".ds_store"}  # קבצי עריכה/מערכת

LIVE_MAX_BYTES = 15 * 1024 * 1024  # קטע לייב פוטו הוא בדרך כלל קצר מאוד (3 שניות)

WHATSAPP_RE = re.compile(r"^(IMG|VID|AUD|PTT)-\d{8}-WA\d+", re.IGNORECASE)
SCREEN_REC_RE = re.compile(r"^(RPReplay|ScreenRecording|הקלטת מסך)", re.IGNORECASE)
SCREENSHOT_NAME_RE = re.compile(r"(screenshot|screen shot|צילום מסך)", re.IGNORECASE)

# ---------------------------------------------------------------------------
# ספריות אופציונליות
# ---------------------------------------------------------------------------
try:
    from PIL import Image
    HAVE_PIL = True
except ImportError:
    HAVE_PIL = False

HAVE_HEIF = False
if HAVE_PIL:
    try:
        from pillow_heif import register_heif_opener
        register_heif_opener()
        HAVE_HEIF = True
    except ImportError:
        pass


# ---------------------------------------------------------------------------
# קריאת תאריך צילום
# ---------------------------------------------------------------------------
def _parse_exif_date(value):
    if not value:
        return None
    if isinstance(value, bytes):
        value = value.decode("ascii", "ignore")
    value = str(value).strip().strip("\x00")
    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y:%m:%d %H:%M"):
        try:
            dt = datetime.strptime(value[:19], fmt)
            if dt.year >= 1990:
                return dt
        except ValueError:
            continue
    return None


def image_info(path):
    """מחזיר (תאריך_צילום, יש_נתוני_מצלמה)."""
    if not HAVE_PIL:
        return None, False
    ext = os.path.splitext(path)[1].lower()
    if ext in (".heic", ".heif") and not HAVE_HEIF:
        return None, False
    try:
        with Image.open(path) as img:
            exif = img.getexif()
            if not exif:
                return None, False
            sub = exif.get_ifd(0x8769)  # Exif IFD
            has_camera = bool(exif.get(271) or exif.get(272) or sub.get(33437) or sub.get(33434))
            dt = (_parse_exif_date(sub.get(36867))      # DateTimeOriginal
                  or _parse_exif_date(sub.get(36868))   # DateTimeDigitized
                  or _parse_exif_date(exif.get(306)))   # DateTime
            return dt, has_camera
    except Exception:
        return None, False


_MAC_EPOCH = datetime(1904, 1, 1, tzinfo=timezone.utc)


def video_date(path):
    """קורא את creation_time מתוך mvhd בקבצי MOV/MP4 (UTC -> שעון מקומי)."""
    try:
        size_total = os.path.getsize(path)
        with open(path, "rb") as f:
            moov = _find_atom(f, 0, size_total, b"moov")
            if not moov:
                return None
            mvhd = _find_atom(f, moov[0], moov[1], b"mvhd")
            if not mvhd:
                return None
            f.seek(mvhd[0])
            version = f.read(1)[0]
            f.read(3)
            if version == 1:
                secs = struct.unpack(">Q", f.read(8))[0]
            else:
                secs = struct.unpack(">I", f.read(4))[0]
            if secs == 0:
                return None
            ts = _MAC_EPOCH.timestamp() + secs
            dt = datetime.fromtimestamp(ts)
            return dt if dt.year >= 1990 else None
    except Exception:
        return None


def _find_atom(f, start, end, name):
    """מחפש atom בשם name בטווח [start, end). מחזיר (תחילת_תוכן, סוף)."""
    pos = start
    while pos + 8 <= end:
        f.seek(pos)
        header = f.read(8)
        if len(header) < 8:
            return None
        size, kind = struct.unpack(">I4s", header)
        hdr = 8
        if size == 1:
            size = struct.unpack(">Q", f.read(8))[0]
            hdr = 16
        elif size == 0:
            size = end - pos
        if size < hdr:
            return None
        if kind == name:
            return pos + hdr, pos + size
        pos += size
    return None


def file_mtime(path):
    st = os.stat(path)
    ts = getattr(st, "st_birthtime", None) or st.st_mtime
    return datetime.fromtimestamp(ts)


# ---------------------------------------------------------------------------
# סיווג
# ---------------------------------------------------------------------------
def classify(path, ext, has_camera, live_stems):
    name = os.path.basename(path)
    stem = os.path.splitext(path)[0].lower()
    if WHATSAPP_RE.match(name) or "whatsapp" in name.lower():
        return "whatsapp"
    if ext in VIDEO_EXT:
        if SCREEN_REC_RE.match(name):
            return "screenshot"
        if stem in live_stems and os.path.getsize(path) <= LIVE_MAX_BYTES:
            return "live"
        return "video"
    if SCREENSHOT_NAME_RE.search(name):
        return "screenshot"
    if ext == ".png" and not has_camera:
        return "screenshot"
    return "photo"


# ---------------------------------------------------------------------------
# כפילויות
# ---------------------------------------------------------------------------
_hash_cache = {}


def file_hash(path):
    if path in _hash_cache:
        return _hash_cache[path]
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    digest = h.hexdigest()
    _hash_cache[path] = digest
    return digest


def index_destination(dest):
    by_size = defaultdict(list)
    if not os.path.isdir(dest):
        return by_size
    for root, _dirs, files in os.walk(dest):
        for fn in files:
            if fn.startswith("_organizer_log"):
                continue
            p = os.path.join(root, fn)
            try:
                by_size[os.path.getsize(p)].append(p)
            except OSError:
                pass
    return by_size


def is_duplicate(src, by_size):
    size = os.path.getsize(src)
    candidates = by_size.get(size)
    if not candidates:
        return None
    h = file_hash(src)
    for c in candidates:
        try:
            if file_hash(c) == h:
                return c
        except OSError:
            continue
    return None


def unique_target(target):
    if not os.path.exists(target):
        return target
    base, ext = os.path.splitext(target)
    i = 1
    while os.path.exists(f"{base}_{i}{ext}"):
        i += 1
    return f"{base}_{i}{ext}"


# ---------------------------------------------------------------------------
# ראשי
# ---------------------------------------------------------------------------
def collect_files(src):
    out = []
    for root, dirs, files in os.walk(src):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        for fn in files:
            if fn.startswith("."):
                continue
            ext = os.path.splitext(fn)[1].lower()
            if ext in SKIP_EXT:
                continue
            if ext in PHOTO_EXT or ext in VIDEO_EXT:
                out.append(os.path.join(root, fn))
    return sorted(out)


def main():
    ap = argparse.ArgumentParser(description="מסדר תמונות וסרטונים מהאייפון לכונן קשיח")
    ap.add_argument("source", help="תיקיית המקור (התמונות שייבאת מהאייפון)")
    ap.add_argument("dest", help="תיקיית היעד בכונן הקשיח")
    ap.add_argument("--dry-run", action="store_true", help="רק מראה מה ייעשה, בלי להעתיק")
    ap.add_argument("--by-day", action="store_true", help="תיקייה לכל יום (נוח לסידור לאלבומים)")
    ap.add_argument("--no-dedup", action="store_true", help="לא לבדוק כפילויות")
    args = ap.parse_args()

    src = os.path.abspath(os.path.expanduser(args.source))
    dest = os.path.abspath(os.path.expanduser(args.dest))
    if not os.path.isdir(src):
        sys.exit(f"שגיאה: תיקיית המקור לא קיימת: {src}")
    if dest == src or dest.startswith(src + os.sep):
        sys.exit("שגיאה: תיקיית היעד לא יכולה להיות בתוך תיקיית המקור.")

    if not HAVE_PIL:
        print("⚠️  Pillow לא מותקן - לתמונות ישמש תאריך הקובץ. התקנה: pip install pillow pillow-heif")
    elif not HAVE_HEIF:
        print("⚠️  pillow-heif לא מותקן - לקבצי HEIC ישמש תאריך הקובץ. התקנה: pip install pillow-heif")

    files = collect_files(src)
    if not files:
        sys.exit("לא נמצאו תמונות או סרטונים בתיקיית המקור.")
    print(f"נמצאו {len(files)} קבצים. מעבד...")

    photo_stems = {os.path.splitext(p)[0].lower() for p in files
                   if os.path.splitext(p)[1].lower() in PHOTO_EXT}

    by_size = defaultdict(list) if args.no_dedup else index_destination(dest)
    if not args.dry_run:
        os.makedirs(dest, exist_ok=True)

    stats = Counter()
    rows = []
    for i, path in enumerate(files, 1):
        ext = os.path.splitext(path)[1].lower()
        has_camera = False
        if ext in VIDEO_EXT:
            dt = video_date(path)
            source = "metadata" if dt else None
        else:
            dt, has_camera = image_info(path)
            source = "exif" if dt else None
        if not dt:
            m = re.search(r"-(\d{8})-WA", os.path.basename(path))
            if m:
                try:
                    dt = datetime.strptime(m.group(1), "%Y%m%d")
                    source = "filename"
                except ValueError:
                    dt = None
        if not dt:
            dt = file_mtime(path)
            source = "file-date"

        cat = classify(path, ext, has_camera, photo_stems)
        if dt:
            sub = [str(dt.year), dt.strftime("%Y-%m-%d") if args.by_day else dt.strftime("%Y-%m")]
        else:
            sub = [NO_DATE_FOLDER]
        target_dir = os.path.join(dest, FOLDERS[cat], *sub)
        target = os.path.join(target_dir, os.path.basename(path))

        dup = None if args.no_dedup else is_duplicate(path, by_size)
        if dup:
            action = "duplicate-skipped"
            target = dup
            stats["duplicates"] += 1
        else:
            target = unique_target(target)
            action = "would-copy" if args.dry_run else "copied"
            if not args.dry_run:
                try:
                    os.makedirs(target_dir, exist_ok=True)
                    shutil.copy2(path, target)
                except OSError as e:
                    action = f"error: {e}"
                    stats["errors"] += 1
            if not action.startswith("error"):
                stats[cat] += 1
                by_size[os.path.getsize(path)].append(path if args.dry_run else target)

        rows.append([path, target, FOLDERS[cat], dt.strftime("%Y-%m-%d %H:%M:%S"), source, action])
        if i % 100 == 0 or i == len(files):
            print(f"  {i}/{len(files)}", end="\r", flush=True)

    print()
    if not args.dry_run:
        log = unique_target(os.path.join(dest, f"_organizer_log_{datetime.now():%Y%m%d_%H%M%S}.csv"))
        with open(log, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow(["מקור", "יעד", "קטגוריה", "תאריך", "מקור התאריך", "פעולה"])
            w.writerows(rows)

    print("\n===== סיכום =====" + ("  (הרצת ניסיון - לא הועתק כלום)" if args.dry_run else ""))
    for key in ("photo", "video", "screenshot", "whatsapp", "live"):
        if stats[key]:
            print(f"  {FOLDERS[key]}: {stats[key]}")
    if stats["duplicates"]:
        print(f"  כפילויות שדולגו: {stats['duplicates']}")
    if stats["errors"]:
        print(f"  שגיאות: {stats['errors']}  (פרטים בקובץ הלוג)")
    no_exif = sum(1 for r in rows if r[4] == "file-date")
    if no_exif:
        print(f"  קבצים בלי תאריך צילום (שימש תאריך הקובץ): {no_exif}")
    if not args.dry_run:
        print(f"\nלוג מלא: {log}")


if __name__ == "__main__":
    main()
