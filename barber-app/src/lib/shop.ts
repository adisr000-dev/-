// המספרה שהאפליקציה הזו שייכת לה.
// הקובץ current-shop.json נוצר אוטומטית מ-shops/<SHOP>.json בכל הרצה/בנייה (ראו app.config.ts)
import current from './current-shop.json';

export type ShopConfig = {
  slug: string;
  name: string;
  appId: string;
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  instagram?: string;
  about?: string;
};

export const SHOP: ShopConfig = current;

// שם המשתמש של בעל העסק הופך לאימייל פנימי, למשל dani → dani@dani-barber.app
export const toEmail = (username: string) => {
  const u = username.trim().toLowerCase();
  return u.includes('@') ? u : `${u}@${SHOP.slug}.app`;
};
