/// <reference types="node" />
// כל מספרה = אפליקציה נפרדת בחנות, מאותו קוד.
// בוחרים מספרה עם משתנה הסביבה SHOP (שם קובץ בתיקייה shops/), למשל:
//   SHOP=demo npx expo start
//   SHOP=dani eas build --platform all
import type { ConfigContext, ExpoConfig } from 'expo/config';
import fs from 'node:fs';
import path from 'node:path';

type ShopConfig = {
  slug: string; name: string; appId: string;
  primaryColor: string; accentColor: string; backgroundColor: string;
  icon?: string; instagram?: string; about?: string;
  easProjectId?: string; // מזהה הפרויקט ב-Expo (לבנייה ולאתר הקבוע)
  easOwner?: string; // חשבון/צוות ב-Expo שהפרויקט שייך אליו
  easSlug?: string; // שם הפרויקט ב-Expo, כשמשתמשים בפרויקט של מספרה אחרת
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const key = process.env.SHOP || 'demo';
  const file = path.join(__dirname, 'shops', `${key}.json`);
  if (!fs.existsSync(file)) throw new Error(`לא נמצא קובץ הגדרות למספרה: shops/${key}.json`);
  const shop: ShopConfig = JSON.parse(fs.readFileSync(file, 'utf8'));

  // שומרים את הגדרות המספרה הנבחרת בתוך הקוד של האפליקציה (src/lib/shop.ts קורא אותו)
  const generated = path.join(__dirname, 'src', 'lib', 'current-shop.json');
  const json = JSON.stringify(shop, null, 2) + '\n';
  if (!fs.existsSync(generated) || fs.readFileSync(generated, 'utf8') !== json) fs.writeFileSync(generated, json);

  return {
    ...config,
    name: shop.name,
    slug: shop.easSlug ?? `barber-${key}`,
    ...(shop.easOwner ? { owner: shop.easOwner } : {}),
    scheme: shop.appId.replace(/[^a-z0-9]/gi, '').toLowerCase(),
    icon: shop.icon ?? config.icon,
    ios: { ...config.ios, bundleIdentifier: shop.appId },
    android: {
      ...config.android,
      package: shop.appId,
      adaptiveIcon: { ...config.android?.adaptiveIcon, backgroundColor: shop.backgroundColor },
    },
    extra: {
      ...config.extra,
      shop,
      ...(shop.easProjectId ? { eas: { projectId: shop.easProjectId } } : {}),
    },
  } as ExpoConfig;
};
