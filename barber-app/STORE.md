# Torim — טקסטים לחנויות

מעתיקים מכאן לטפסים של App Store Connect ו-Google Play Console.

## כתובות
- מדיניות פרטיות (Privacy Policy URL): https://torim.expo.app/privacy
- תנאי שימוש (Terms of Service URL): https://torim.expo.app/terms
- אתר / תמיכה (Support URL / Website): https://torim.expo.app
- מייל תמיכה / יצירת קשר (Support / Contact email): torimtorim4@gmail.com

## שם וכותרות
- שם האפליקציה (עד 30 תווים): `Torim - קביעת תורים`
- כותרת משנה באפל (Subtitle, עד 30): `תורים למספרות, קליניקות ועוד`
- תיאור קצר בגוגל (Short description, עד 80): `קובעים תור לעסק שלכם בכמה לחיצות — בלי שיחות, בלי סיסמאות.`

## מילות חיפוש באפל (Keywords, עד 100 תווים, מופרד בפסיקים)
```
תורים,תור,מספרה,ספר,קביעת תור,יומן,זימון תורים,קליניקה,ציפורניים,קוסמטיקה,לייזר,פירסינג,barber
```

## תיאור מלא (Description)
```
Torim — הדרך הכי פשוטה לקבוע תור לעסק שאתם אוהבים:
מספרות, קליניקות, מכוני לייזר, קוסמטיקה, ציפורניים ועוד.

איך זה עובד?
מקלידים את השם של העסק (כמו שבעל העסק מסר לכם), נכנסים — וזהו. מעכשיו האפליקציה זוכרת את העסק שלכם.

ללקוחות:
• קביעת תור בכמה לחיצות — בוחרים שירות, איש צוות ושעה פנויה
• כניסה עם שם וטלפון בלבד, בלי סיסמאות
• שינוי או ביטול תור בקלות
• רשימת המתנה כשאין שעה פנויה
• תשלום מהיר בביט
• התראות ותזכורות לפני התור

לבעלי עסקים:
• יומן שבועי ויומי ברור, לכל איש צוות
• ניהול שירותים, מחירים, משך זמן ושעות עבודה
• רשימת לקוחות עם היסטוריה והערות
• אישור בקשות לשינוי תור בשעה הקרובה
• הודעות ומבצעים ללקוחות
• עוזר חכם שמבצע פעולות ביומן מהודעה כתובה

כל עסק מופיע בצבעים, בלוגו ובתמונות שלו.
```

## קטגוריה
- אפל: Business (ראשית), Lifestyle (משנית)
- גוגל: Business

## דירוג גיל
- אפל: 4+ (עונים "None" על כל השאלות)
- גוגל: Everyone (בשאלון התוכן עונים "לא" על הכול)

## פרטיות — תשובות לשאלונים
### אפל (App Privacy)
Data collected — כל אחד מהבאים: **Linked to user = Yes**, **Used for tracking = No**, מטרה: **App Functionality**
- Contact Info → Name, Phone Number
- Identifiers → User ID, Device ID
- User Content → Other User Content (פרטי תורים והערות), Photos (רק לבעלי עסקים שמעלים תמונות)

### גוגל (Data safety)
- Does your app collect or share user data? → **Yes** (collect), share → **No**
- Encrypted in transit → **Yes**
- Users can request deletion → **Yes** (בתוך האפליקציה)
- Personal info → Name, Phone number — Collected, App functionality, Required
- App activity → Other actions (תורים) — Collected, App functionality
- Device or other IDs → Collected, App functionality (התראות)
- Photos → Collected, App functionality, Optional (בעלי עסקים)

## חשבון לבודקי אפל וגוגל (App Review)
הבודקים צריכים להיכנס כדי לראות את האפליקציה. לפני השליחה פותחים בדף הניהול הראשי עסק לדוגמה
(למשל "Torim Demo"), ובטופס כותבים:
- שם העסק להקלדה במסך הראשון
- שם משתמש וסיסמה של בעל העסק לדוגמה (לכניסה ל"כניסה לבעלי עסקים")

בטופס של אפל יש שדה **Notes** לבודקים. מדביקים בו (באנגלית):
```
Torim is an appointment booking app for small businesses (barbershops, clinics, beauty studios).
CUSTOMER: on the first screen type the business name "Torim Demo", then sign in with any name and any Israeli mobile number (e.g. 0501234567). No password or SMS code is needed.
BUSINESS OWNER: on the first screen tap "כניסה לבעלי עסקים" (Business owner login) and use the demo username and password below.
Payments: the app does not sell digital goods. Business owners pay their subscription outside the app; customers may pay the business for physical services (haircut etc.) in person or with Bit.
```

## תמונות לחנויות (מוכנות בתיקייה docs/store)
- **אייפון** (1290×2796): `docs/store/iphone/` — 5 צילומי מסך. מעלים לשדה iPhone 6.9" Display.
- **אנדרואיד** (1080×2160): `docs/store/android/` — 5 צילומי מסך. מעלים ל-Phone screenshots.
- **אייקון לגוגל** (512×512): `docs/store/google-icon-512.png`
- **תמונה ראשית לגוגל** (Feature graphic 1024×500): `docs/store/google-feature-1024x500.png`

## התראות פוש באנדרואיד (Firebase) — חד פעמי
גוגל שולחת התראות לאנדרואיד רק דרך Firebase:
1. נכנסים ל-https://console.firebase.google.com עם torimtorim4@gmail.com → Add project → שם `Torim` → בלי Google Analytics.
2. בפרויקט: Add app → אייקון אנדרואיד → Package name: `com.torimapp.booking` → Register.
3. מורידים את הקובץ `google-services.json` ושולחים אותו לקלוד (הקובץ הזה לא סודי). הוא נשמר כ-`shops/torim.google-services.json`.
4. ב-Firebase: ⚙️ Project settings → Service accounts → Generate new private key → נשמר קובץ JSON. **את הקובץ הזה לא שולחים לאף אחד.**
5. נכנסים ל-https://expo.dev → הפרויקט torim → Credentials → Android → com.torimapp.booking → FCM V1 service account key → Upload → בוחרים את הקובץ מסעיף 4.
