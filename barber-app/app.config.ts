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
  splash?: { image: string; backgroundColor: string }; // מסך פתיחה
  androidIcon?: { foreground: string; background: string; monochrome: string }; // אייקון אנדרואיד מותאם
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

  // לגרסת האתר: אייקון ושם ל"הוספה למסך הבית"
  const pub = path.join(__dirname, 'public');
  const iconSrc = path.join(__dirname, shop.icon ?? './assets/icon.png');
  if (fs.existsSync(iconSrc)) fs.copyFileSync(iconSrc, path.join(pub, 'apple-touch-icon.png'));
  const manifest = JSON.stringify({
    name: shop.name, short_name: shop.name, start_url: '/', display: 'standalone', dir: 'rtl', lang: 'he',
    background_color: shop.backgroundColor, theme_color: shop.primaryColor,
    icons: [{ src: '/apple-touch-icon.png', sizes: '1024x1024', type: 'image/png' }],
  }, null, 2) + '\n';
  fs.writeFileSync(path.join(pub, 'manifest.json'), manifest);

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
      // קובץ Firebase להתראות פוש באנדרואיד (מורידים מ-Firebase ושמים בתיקייה shops/ בשם <SHOP>.google-services.json)
      ...(fs.existsSync(path.join(__dirname, 'shops', `${key}.google-services.json`))
        ? { googleServicesFile: `./shops/${key}.google-services.json` } : {}),
      adaptiveIcon: {
        ...config.android?.adaptiveIcon,
        backgroundColor: shop.backgroundColor,
        ...(shop.androidIcon ? {
          foregroundImage: shop.androidIcon.foreground,
          backgroundImage: shop.androidIcon.background,
          monochromeImage: shop.androidIcon.monochrome,
        } : {}),
      },
    },
    plugins: [
      ...(config.plugins ?? []),
      ['expo-splash-screen', {
        image: shop.splash?.image ?? shop.icon ?? './assets/splash-icon.png',
        backgroundColor: shop.splash?.backgroundColor ?? shop.backgroundColor,
        imageWidth: 180,
        resizeMode: 'contain',
      }],
      ['expo-notifications', {
        ...(shop.androidIcon ? { icon: shop.androidIcon.monochrome } : {}),
        color: shop.accentColor,
      }],
    ],
    // עדכונים מהירים (EAS Update): שינויים במסכים מגיעים לאפליקציות המותקנות בלי לעבור דרך החנות.
    // בפתיחה הראשונה מחכים עד 4 שניות לעדכון, כדי שגם מי שהתקין עכשיו (למשל הבודק של אפל) יראה את הגרסה האחרונה.
    // מגיעים רק לבילדים עם אותה גרסה (version ב-app.json) — כשמוסיפים משהו "טבעי" לטלפון, מעלים גרסה ובונים מחדש.
    ...(shop.easProjectId ? {
      runtimeVersion: { policy: 'appVersion' },
      updates: { url: `https://u.expo.dev/${shop.easProjectId}`, checkAutomatically: 'ON_LOAD', fallbackToCacheTimeout: 4000 },
    } : {}),
    extra: {
      ...config.extra,
      shop,
      ...(shop.easProjectId ? { eas: { projectId: shop.easProjectId } } : {}),
    },
  } as ExpoConfig;
};
