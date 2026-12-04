import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Text, type ColorValue } from 'react-native';
import { Loading } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { colors } from '../../lib/theme';

const icon = (glyph: string) => ({ color }: { color: ColorValue }) => (
  <Text style={{ fontSize: 20, color }}>{glyph}</Text>
);

export default function BarberLayout() {
  const { session, profile, shop, loading } = useAuth();
  if (loading) return <Loading />;
  if (!session) return <Redirect href="/welcome" />;
  if (profile?.role === 'customer') return <Redirect href="/(customer)" />;
  if (!shop) return <Redirect href="/onboarding" />;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '700' },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'יומן', tabBarIcon: icon('▦') }} />
      <Tabs.Screen name="services" options={{ title: 'שירותים', tabBarIcon: icon('✂') }} />
      <Tabs.Screen name="hours" options={{ title: 'שעות', tabBarIcon: icon('◷') }} />
      <Tabs.Screen name="settings" options={{ title: 'המספרה', tabBarIcon: icon('⌂') }} />
    </Tabs>
  );
}
