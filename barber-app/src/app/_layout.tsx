import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Loading } from '../components/ui';
import { AuthProvider } from '../lib/auth';
import { useCurrentShop } from '../lib/currentShop';
import { colors } from '../lib/theme';
import { initLang, tr } from '../lib/i18n';

// השפה והכיוון (ימין/שמאל) נקבעים לפי השפה שנבחרה — ראו lib/i18n.ts

export default function RootLayout() {
  // Torim: מחכים שהעסק שנבחר בפעם הקודמת ייטען (שם וצבעים) לפני שמציגים מסכים
  const { ready } = useCurrentShop();
  const [langReady, setLangReady] = useState(false);
  useEffect(() => { initLang().finally(() => setLangReady(true)); }, []);
  if (!ready || !langReady) return <Loading />;
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: colors.bg },
          headerBackTitle: tr('חזרה'),
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(customer)" options={{ headerShown: false }} />
        <Stack.Screen name="(barber)" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ title: '', presentation: 'modal' }} />
        <Stack.Screen name="admin" options={{ title: tr('כניסת בעל העסק') }} />
        <Stack.Screen name="pick" options={{ headerShown: false }} />
        <Stack.Screen name="privacy" options={{ title: tr('מדיניות פרטיות') }} />
        <Stack.Screen name="terms" options={{ title: tr('תנאי שימוש') }} />
        <Stack.Screen name="support" options={{ title: tr('תמיכה') }} />
        <Stack.Screen name="join" options={{ title: tr('אפליקציה לעסק שלך') }} />
        <Stack.Screen name="signup" options={{ title: tr('פתיחת עסק') }} />
        <Stack.Screen name="subscription" options={{ title: tr('המנוי שלי') }} />
        <Stack.Screen name="platform" options={{ title: tr('Torim — ניהול ראשי') }} />
        <Stack.Screen name="book/[slug]" options={{ title: tr('קביעת תור') }} />
      </Stack>
    </AuthProvider>
  );
}
