# Torim — סדר ההשקה של השינויים הממתינים

כל העבודה נמצאת בענף `claude/contacts-import` ולא עלתה לאוויר.
מתחילים רק אחרי שאפל אישרו את גרסה 1.0.

## שלב 1 — ייבוא אנשי קשר + הפסקות (עדכון רגיל, בלי בדיקה של אפל)

1. Claude: ממזג את הענף ל-`claude/gifted-bell-caxnna` ומעלה. האתר והאפליקציה מתעדכנים לבד תוך כמה דקות.
   פתיחת עסק עצמאית נשארת מוסתרת (`SAAS_LIVE = false`).
2. Adi: ב-Supabase → SQL Editor מריצים לפי הסדר, כל קובץ בנפרד:
   1. `022_owner_import.sql`
   2. `023_breaks.sql`
   3. `024_self_signup.sql` (לא משנה כלום לעסקים הקיימים)
3. Adi: סוגרים ופותחים את האפליקציה פעמיים (כדי שהעדכון ייטען), ובודקים:
   - לקוחות → ייבוא לקוחות → קובץ אנשי קשר → סימון → ייבוא
   - שעות → זמני הפסקות → הפסקה ליומן אחד → שמירה → רואים "☕ הפסקה" ביומן
   - קביעת תור כלקוח: שעת ההפסקה לא מוצעת
4. Adi: ב-App Store Connect לוחצים Release (אם לא שוחרר אוטומטית).
5. Adi: מחליפים את סיסמת חשבון ה-demo ומעדכנים אותה ב-App Review Information.
6. Claude: מוסיף לדף קביעת התור באנר "הורדה מה-App Store" (עדכון רגיל).

## שלב 2 — הכנות לתשלום דרך אפל וגוגל (Adi, אפשר במקביל לשלב 1)

### אפל — App Store Connect
1. Business → Paid Apps Agreement → Accept.
2. Bank Account: פרטי חשבון הבנק.
3. Tax Forms: טופס W-8BEN (תושב ישראל, לא אזרח ארה"ב).
4. האפליקציה → Monetization → Subscriptions → קבוצה חדשה בשם "Torim".
   בתוך הקבוצה, לפי הסדר מהיקר לזול (זה מה שקובע שדרוג/שנמוך):
   | Product ID | שם | מחיר |
   |---|---|---|
   | torim.gold.monthly | זהב | 169.90 ₪ |
   | Torim.pro.monthly (באפל, T גדולה) / torim.pro.monthly (בגוגל) | פרו | 119.90 ₪ |
   | torim.basic.monthly | בסיס | 79.90 ₪ |
   משך: חודש. בלי Free Trial בחנות (הניסיון הוא אצלנו, בלי כרטיס).
5. In-App Purchases → Consumable: `torim.sms.500` — "500 הודעות SMS" — 39.90 ₪.

### גוגל — Play Console
1. Settings → Payments profile → פתיחת פרופיל תשלומים + חשבון בנק.
2. האפליקציה → Monetize → Subscriptions: אותם שלושה מזהים ומחירים.
3. In-app products: `torim.sms.500` ב-39.90 ₪.

### RevenueCat (מנהל את המנויים משתי החנויות)
1. פתיחת חשבון חינמי ופרויקט "Torim".
2. חיבור אפל וגוגל לפי ההדרכה שלהם (Claude ילווה צעד צעד).
3. לשלוח ל-Claude רק את שני המפתחות הציבוריים (Public SDK keys, מתחילים ב-appl_ / goog_).
   לא לשלוח סיסמאות, קבצי מפתח או Secret.

## שלב 3 — גרסה חדשה עם פתיחת עסק ותשלום (דורש בדיקה של אפל וגוגל)

כבר מוכן בקוד: הרכישה באפליקציה (src/lib/iap.ts, RevenueCat), פונקציית השרת שמעדכנת את המסלול
(supabase/functions/revenuecat) והטבלאות שלה (supabase/migrations/025_store_billing.sql).

### Adi — שרת (Supabase)
1. SQL Editor: להריץ את `025_store_billing.sql` (אחרי 022, 023, 024).
1. SQL Editor: להריץ את `026_review_fixes.sql` (אחרי 025): תיקונים בקוד האימות, בחסימת מנוי ובהארכת ניסיון.
1. SQL Editor: להריץ את `027_sms_source.sql` (אחרי 026): מספר שולח מאושר ב-019 לקודי אימות והתראות. אחר כך במסך הפלטפורמה למלא "מספר השולח של Torim".
1. SQL Editor: להריץ את `028_auto_sender_verify.sql` (אחרי 027): עסק חדש מקבל מיד קישור אימות מ-019, והמערכת מזהה לבד כשאישר.
2. Edge Functions → Deploy a new function → Via Editor → שם: `revenuecat`.
   להדביק את כל התוכן של `supabase/functions/revenuecat/index.ts` → Deploy.
   בהגדרות הפונקציה: לכבות **Verify JWT**.
3. Edge Functions → Secrets → להוסיף:
   - `RC_WEBHOOK_AUTH` — סיסמה ארוכה שממציאים (לשמור אותה, לא לשלוח ל-Claude).
   - `RC_SECRET_KEY` — המפתח הסודי מ-RevenueCat (מתחיל ב-sk_). לא לשלוח ל-Claude.

### Adi — RevenueCat
1. Project settings → Integrations → Webhooks → New:
   - URL: `https://qcqbspmdlsjilrtfxghj.supabase.co/functions/v1/revenuecat`
   - Authorization header: אותה סיסמה של `RC_WEBHOOK_AUTH`.
   - Send test event → צריך לחזור 200.
2. לשלוח ל-Claude רק את המפתח הציבורי של אפל (מתחיל ב-appl_). Claude מוסיף אותו ל-eas.json.

### Claude
1. מוסיף את המפתח הציבורי, מדליק `SAAS_LIVE = true`, מוסיף לדף הניהול את המסלול של כל עסק.
2. מכין SQL שמעביר את עסק הדמו ל"תקופת ניסיון" — כדי שהבודק של אפל יראה את מסך הרכישה.
3. מכין את התשובה לאפל (מה השתנה, איך מגיעים לרכישה).

### Adi — בנייה ושליחה
1. מריץ את build-ios.bat, מחליף את הבילד בגרסה 1.0 ב-App Store Connect.
2. בדף הגרסה, בחלק "In-App Purchases and Subscriptions": מסמן את שלושת המנויים ואת חבילת ה-SMS
   (המוצרים הראשונים חייבים לצאת לבדיקה יחד עם גרסה).
3. שולח לבדיקה עם התשובה ש-Claude הכין.
4. אחרי האישור: קנייה בחשבון בדיקה (Sandbox), בדיקת שדרוג ושנמוך, ואז Release.

## שינוי מסלול (איך זה עובד אחרי שלב 3)
- שדרוג: מיידי. החנות מזכה על הימים שלא נוצלו במסלול הישן ומחייבת את המחיר המלא של החדש.
- שנמוך: נכנס לתוקף בחידוש הבא, בלי החזר. עד אז נשאר המסלול היקר.
- המסלול בשרת משתנה רק אחרי אישור תשלום מהחנות. בעל העסק לא יכול לשנות אותו לבד.
- אי אפשר לעבור למסלול שמספר אנשי הצוות הפעילים לא נכנס בו.
