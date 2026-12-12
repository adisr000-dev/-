import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { I18nManager, Platform } from 'react-native';
import { Loading } from '../components/ui';
import { AuthProvider } from '../lib/auth';
import { useCurrentShop } from '../lib/currentShop';
import { colors } from '../lib/theme';

// האפליקציה כולה בעברית — מימין לשמאל
if (Platform.OS !== 'web' && !I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.documentElement.dir = 'rtl';
  document.documentElement.lang = 'he';
}

export default function RootLayout() {
  // Torim: מחכים שהעסק שנבחר בפעם הקודמת ייטען (שם וצבעים) לפני שמציגים מסכים
  const { ready } = useCurrentShop();
  if (!ready) return <Loading />;
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: colors.bg },
          headerBackTitle: 'חזרה',
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(customer)" options={{ headerShown: false }} />
        <Stack.Screen name="(barber)" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ title: '', presentation: 'modal' }} />
        <Stack.Screen name="admin" options={{ title: 'כניסת בעל העסק' }} />
        <Stack.Screen name="pick" options={{ headerShown: false }} />
        <Stack.Screen name="privacy" options={{ title: 'מדיניות פרטיות' }} />
        <Stack.Screen name="terms" options={{ title: 'תנאי שימוש' }} />
        <Stack.Screen name="join" options={{ title: 'אפליקציה לעסק שלך' }} />
        <Stack.Screen name="signup" options={{ title: 'פתיחת עסק' }} />
        <Stack.Screen name="subscription" options={{ title: 'המנוי שלי' }} />
        <Stack.Screen name="platform" options={{ title: 'Torim — ניהול ראשי' }} />
        <Stack.Screen name="book/[slug]" options={{ title: 'קביעת תור' }} />
      </Stack>
    </AuthProvider>
  );
}
