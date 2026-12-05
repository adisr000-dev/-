import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';
import { supabase } from './supabase';

// רושם את הטלפון לקבלת התראות פוש מהמספרה.
// עובד באפליקציה שהורדה מהחנות (לא באתר ולא ב-Expo Go). בכל מקום אחר פשוט לא עושה כלום.
let done = '';
export async function registerPush(shopId: string, userId: string) {
  if (Platform.OS === 'web' || isRunningInExpoGo()) return;
  if (done === `${shopId}:${userId}`) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Notifications = require('expo-notifications') as typeof import('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'הודעות', importance: Notifications.AndroidImportance.HIGH });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await supabase.from('push_tokens').upsert({ token, user_id: userId, shop_id: shopId, updated_at: new Date().toISOString() });
    done = `${shopId}:${userId}`;
  } catch {
    // אין הרשאה / סימולטור / אין רשת — ננסה שוב בפתיחה הבאה
  }
}
