import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import Feather from '@expo/vector-icons/Feather';
import { type ColorValue, View } from 'react-native';
import { AssistantButton } from '../../components/AssistantChat';
import { feature } from '../../lib/currentShop';
import { MenuButton } from '../../components/SideMenu';
import { Loading } from '../../components/ui';
import { useEffect } from 'react';
import { useAuth } from '../../lib/auth';
import { registerPush } from '../../lib/push';
import { colors } from '../../lib/theme';

const icon = (name: keyof typeof Feather.glyphMap) => ({ color }: { color: ColorValue }) => (
  <Feather name={name} size={22} color={color as string} />
);

export default function BarberLayout() {
  const { session, profile, shop, loading } = useAuth();
  // בעל המספרה מקבל התראה כשמישהו נכנס לרשימת ההמתנה
  useEffect(() => {
    if (shop && session && profile?.role === 'barber') registerPush(shop.id, session.user.id);
  }, [shop, session, profile]);
  if (loading) return <Loading />;
  if (!session || profile?.role !== 'barber' || !shop) return <Redirect href="/(customer)" />;

  return (
    <View style={{ flex: 1 }}>
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '700' },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.bg },
        // תפריט צד עם כל האפשרויות (☰)
        headerLeft: () => <MenuButton />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'יומן', tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="customers" options={{ title: 'לקוחות', tabBarIcon: icon('book-open') }} />
      <Tabs.Screen name="services" options={{ title: 'שירותים', tabBarIcon: icon('scissors') }} />
      <Tabs.Screen name="hours" options={{ title: 'שעות', tabBarIcon: icon('clock') }} />
      <Tabs.Screen name="team" options={{ title: 'צוות', tabBarIcon: icon('users') }} />
      <Tabs.Screen name="settings" options={{ title: 'המספרה', tabBarIcon: icon('home') }} />
    </Tabs>
    {/* עוזר הפקודות — כפתור צף בכל מסכי המנהל */}
    {feature(shop, 'assistant') ? <AssistantButton /> : null}
    </View>
  );
}
