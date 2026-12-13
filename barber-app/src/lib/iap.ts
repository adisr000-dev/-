import { Platform } from 'react-native';

// רכישת מנוי דרך אפל / גוגל, בעזרת RevenueCat (react-native-purchases).
// מזהה המשתמש ב-RevenueCat = מזהה העסק, כך שהמנוי שייך לעסק ולא לטלפון.
// אחרי רכישה RevenueCat מודיע לשרת (supabase/functions/revenuecat), והשרת מעדכן את המסלול במסד.
// האפליקציה לא משנה מסלול בעצמה — היא רק ממתינה שהשרת יעדכן.

export type Product = 'basic' | 'pro' | 'gold' | 'sms500';

/** מזהי המוצרים בחנויות (App Store Connect ו-Google Play).
 *  באפל המזהה של פרו נוצר עם T גדולה ואי אפשר לשנות אותו; בגוגל מותרות רק אותיות קטנות. */
export const PRODUCT_IDS: Record<Product, string> = {
  basic: 'torim.basic.monthly',
  pro: Platform.OS === 'ios' ? 'Torim.pro.monthly' : 'torim.pro.monthly',
  gold: 'torim.gold.monthly',
  sms500: 'torim.sms.500',
};

// המפתחות הציבוריים של RevenueCat (מותר שיהיו בקוד; הם לא סודיים)
const KEYS = {
  ios: process.env.EXPO_PUBLIC_RC_IOS_KEY || 'appl_PclQbSIomdvGtFMXvfTKbEvUQEV',
  android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY || 'goog_rJElJXOvYvKQxGaCRZoHENGygej',
};

type RC = typeof import('react-native-purchases').default;
let rc: RC | null | undefined;
let configured = false;

/** טוען את RevenueCat רק אם הוא קיים בגרסה המותקנת (בגרסאות ישנות של האפליקציה הוא לא קיים) */
function sdk(): RC | null {
  if (rc !== undefined) return rc;
  rc = null;
  if (Platform.OS === 'web') return rc;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { NativeModules } = require('react-native');
    if (!NativeModules.RNPurchases) return rc;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    rc = require('react-native-purchases').default as RC;
  } catch { rc = null; }
  return rc;
}

const key = () => (Platform.OS === 'ios' ? KEYS.ios : Platform.OS === 'android' ? KEYS.android : '');

/** אפשר לקנות מהאפליקציה הזו? (טלפון + גרסה עם RevenueCat + מפתח מוגדר) */
export const storeAvailable = () => !!key() && !!sdk();

async function ready(shopId: string): Promise<RC> {
  const p = sdk();
  if (!p || !key()) throw new Error('STORE_NOT_READY');
  if (!configured) {
    p.configure({ apiKey: key(), appUserID: shopId });
    configured = true;
  } else if ((await p.getAppUserID()) !== shopId) {
    await p.logIn(shopId);
  }
  return p;
}

/** קונה מנוי / חבילת SMS. current = המסלול הנוכחי (לשדרוג/שנמוך בגוגל) */
export async function purchase(shopId: string, product: Product, current?: Product | null, upgrade?: boolean): Promise<void> {
  const p = await ready(shopId);
  const sub = product !== 'sms500';
  const list = await p.getProducts([PRODUCT_IDS[product]], sub ? p.PRODUCT_CATEGORY.SUBSCRIPTION : p.PRODUCT_CATEGORY.NON_SUBSCRIPTION);
  const item = list.find((x) => x.identifier.split(':')[0] === PRODUCT_IDS[product]) ?? list[0];
  if (!item) throw new Error('STORE_NOT_READY');
  // באפל השדרוג/השנמוך מטופלים לבד (קבוצת מנויים). בגוגל צריך לומר מה מחליפים:
  // שדרוג — מיד, עם חיוב יחסי; שנמוך — מהחידוש הבא
  const change = Platform.OS === 'android' && sub && current && current !== 'sms500' && current !== product
    ? { oldProductIdentifier: PRODUCT_IDS[current], prorationMode: upgrade ? p.PRORATION_MODE.IMMEDIATE_AND_CHARGE_PRORATED_PRICE : p.PRORATION_MODE.DEFERRED }
    : null;
  try {
    await p.purchaseStoreProduct(item, change);
  } catch (e) {
    if ((e as { userCancelled?: boolean })?.userCancelled) throw new Error('CANCELLED');
    throw e;
  }
}

/** שחזור רכישות (למשל אחרי החלפת טלפון). המנוי עובר לעסק הזה */
export async function restorePurchases(shopId: string): Promise<void> {
  const p = await ready(shopId);
  await p.restorePurchases();
}

/**
 * קוד קופון להנחה. אפל לא מרשה קודים "שלנו" לפתיחת מנוי — רק קודי הנחה של החנות (Offer Codes),
 * שבעל הפלטפורמה יוצר ב-App Store Connect (למשל TORIM50). באייפון נפתח חלון המימוש של אפל;
 * באנדרואיד — דף מימוש הקודים של Google Play. אחרי המימוש השרת מתעדכן מ-RevenueCat כמו ברכישה רגילה.
 */
export async function redeemCode(shopId: string): Promise<void> {
  if (Platform.OS === 'ios') {
    const p = await ready(shopId);
    await p.presentCodeRedemptionSheet();
    return;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Linking } = require('react-native');
  await Linking.openURL('https://play.google.com/redeem');
}

