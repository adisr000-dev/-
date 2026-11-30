# Shorts Factory - מפעל שורטס אוטומטי

ערוץ **"What If?"**: שאלות מדע מסוג "מה היה קורה אם..." בסרטונים של 40 עד 50 שניות, באנגלית.
המערכת מקבלת תסריט ומייצרת סרטון מוכן לעלייה: קריינות, תמונות בתנועה וכתוביות מסונכרנות.

## איך זה עובד

```
scripts/<id>.json  ->  קריינות AI (Kokoro, חינם, רץ מקומית)
assets/<id>/scene_N.png  ->  תנועת מצלמה (zoom/pan)
                     ->  כתוביות קופצות + כותרת הוק  ->  output/<id>.mp4 + output/<id>.json (כותרת/תיאור/תגיות)
upload.py  ->  העלאה ליוטיוב, אפשר לתזמן סרטון אחד ביום
```

## התקנה (פעם אחת)

```bash
pip install kokoro-onnx soundfile pillow numpy google-api-python-client google-auth-oauthlib
mkdir -p models && cd models
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
```
צריך גם `ffmpeg` ואת הגופן Inter Display.

## לייצר סרטון

```bash
python3 make_short.py scripts/what-if-moon-disappeared.json   # סרטון אחד
python3 make_short.py scripts/*.json                          # את כל התסריטים
```
אם חסרה תמונה, נכנסת במקומה תמונת placeholder. ככה אפשר לבדוק תזמון וכתוביות בחינם.

**סגנון התמונות** (מוסיפים לכל `image_prompt` כדי שהערוץ ייראה אחיד):
`stylized 3D render, soft cinematic lighting, rich colors, highly detailed, vertical 9:16 composition, no text`

## עלויות לסרטון

| רכיב | כלי | עלות |
|---|---|---|
| תסריט | Claude | 0 |
| קריינות | Kokoro (מקומי) | 0 |
| 8 תמונות | Higgsfield GPT Image 2.6, איכות low | כ-6 קרדיטים (0.75 לתמונה) |
| עריכה וכתוביות | ffmpeg | 0 |
| (חלופה יקרה) קליפי וידאו AI | Seedance 2.0 fast, 480p | 5 קרדיטים לכל 5 שניות, כלומר כ-40 לסרטון |

## הקמת חשבונות

1. **ערוץ יוטיוב:** נכנסים עם חשבון Google ל-youtube.com, לוחצים על התמונה ואז על "Create a channel". אם רוצים שם מותג נפרד, יוצרים Brand Account.
2. **אימות טלפון:** youtube.com/verify. זה מאפשר תמונות ממוזערות מותאמות וסרטונים ארוכים מ-15 דקות.
3. **העלאה אוטומטית** (לא חובה בהתחלה):
   - console.cloud.google.com, ויוצרים Project חדש.
   - APIs & Services, ומפעילים את **YouTube Data API v3**.
   - OAuth consent screen: External, ומוסיפים את המייל שלך כ-Test user.
   - Credentials, ויוצרים OAuth client ID מסוג **Desktop app**. מורידים את הקובץ ושומרים אותו כ-`client_secret.json` בתיקייה הזו.
   - מריצים `python3 upload.py output/*.mp4 --schedule 2026-12-01 --time 17:00`.
   - הערה: פרויקט שלא עבר בדיקה של גוגל עלול להעלות רק סרטונים פרטיים. במקרה כזה מעלים ידנית מהטלפון (דקה לסרטון) עד שהבדיקה עוברת, או מגישים בקשת Audit.

## שורטס לעומת סרטון ארוך

- **Short:** סרטון אנכי או ריבועי באורך של עד 3 דקות. יוטיוב מציגה אותו בפיד השורטס. קל להשיג בו הרבה צפיות, אבל כל צפייה מכניסה מעט מאוד.
- **סרטון ארוך:** כל השאר, בדרך כלל אופקי 16:9 ובאורך 8 דקות ומעלה. קשה יותר להשיג בו צפיות, אבל ההכנסה לכל 1,000 צפיות גבוהה בהרבה.
- **התנאים לקבלת כסף (YPP):** 1,000 מנויים, ובנוסף אחד מהשניים: 10 מיליון צפיות בשורטס ב-90 יום, או 4,000 שעות צפייה בסרטונים ארוכים ב-12 חודשים.
- **האסטרטגיה:** שורטס כל יום כדי לבנות קהל. אחרי שיש 20 נושאים, מוסיפים סרטון ארוך שבועי בסגנון "10 What-Ifs That Would End the World" (עיבוד אופקי מאותו חומר).

## כללים שלא שוברים

- כל סרטון מקורי: תסריט חדש ועובדות שנבדקו. בלי להעתיק סרטונים של ערוצים אחרים.
- עוברים על כל סרטון לפני שהוא עולה. מערכת אוטומטית לגמרי עלולה להיחשב תוכן "גנרי וחוזר על עצמו" ולאבד מונטיזציה.
- מסמנים שהתוכן נוצר ב-AI (upload.py עושה את זה אוטומטית).
