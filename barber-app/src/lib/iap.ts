import { Platform } from 'react-native';

// רכישת מנוי דרך אפל / גוגל.
// השלב הבא: חיבור ל-RevenueCat (react-native-purchases) — דורש בנייה חדשה של האפליקציה,
// מוצרים ב-App Store Connect וב-Google Play, ו-webhook שמעדכן את shops.plan / paid_until.
// עד אז storeAvailable() מחזיר false, ומסך "המנוי שלי" לא מציג כפתור רכישה.

export type Product = 'basic' | 'pro' | 'gold' | 'sms500';

/** מזהי המוצרים בחנויות (ייווצרו ב-App Store Connect וב-Google Play) */
export const PRODUCT_IDS: Record<Product, string> = {
  basic: 'torim.basic.monthly',
  pro: 'torim.pro.monthly',
  gold: 'torim.gold.monthly',
  sms500: 'torim.sms.500',
};

export const storeAvailable = () => Platform.OS !== 'web' && false;

export async function purchase(_shopId: string, _product: Product): Promise<void> {
  throw new Error('STORE_NOT_READY');
}

export async function restorePurchases(_shopId: string): Promise<void> {
  throw new Error('STORE_NOT_READY');
}
