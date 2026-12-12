import { Redirect, router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import Feather from '@expo/vector-icons/Feather';
import { type ColorValue, Pressable, View } from 'react-native';
import { Text } from '../../components/T';
import { billingState, daysLeft } from '../../lib/plans';
import { AssistantButton } from '../../components/AssistantChat';
import { feature } from '../../lib/currentShop';
import { MenuButton } from '../../components/SideMenu';
import { Loading } from '../../components/ui';
import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth';
import { registerPush } from '../../lib/push';
import { colors } from '../../lib/theme';
import { tr } from '../../lib/i18n';

const icon = (name: keyof typeof Feather.glyphMap) => ({ color }: { color: ColorValue }) => (
  <Feather name={name} size={22} color={color as string} />
);

export default function BarberLayout() {
  const { session, profile, shop, loading } = useAuth();
  const insets = useSafeAreaInsets();
  // בעל המספרה מקבל התראה כשמישהו נכנס לרשימת ההמתנה
  useEffect(() => {
    if (shop && session && profile?.role === 'barber') registerPush(shop.id, session.user.id);
  }, [shop, session, profile]);
  if (loading) return <Loading />;
  if (!session || profile?.role !== 'barber' || !shop) return <Redirect href="/(customer)" />;
  // מנוי שנגמר (אחרי 7 ימי החסד) — ישר למסך "המנוי שלי"
  // לא מספרה (פיטנס, ציפורניים…) — "העסק" במקום "המספרה". עסק ישן בלי סוג = מספרה
  const isBarber = !shop.business_kind || shop.business_kind === 'barber';
  const billing = billingState(shop);
  if (billing === 'locked') return <Redirect href="/subscription" />;
  const left = daysLeft(shop.trial_ends_at);
  const banner = billing === 'grace' ? 'המנוי הסתיים — בחרו מסלול כדי שהלקוחות ימשיכו לקבוע תורים'
    : billing === 'trial' && left <= 7 ? `נשארו ${left} ימים לתקופת הניסיון — לבחירת מסלול`
    : null;

  return (
    <View style={{ flex: 1 }}>
    {banner ? (
      <Pressable onPress={() => router.push('/subscription')}
        style={{ backgroundColor: billing === 'grace' ? colors.danger : colors.accent, paddingTop: insets.top + 6, paddingBottom: 8, paddingHorizontal: 16 }}>
        <Text style={{ color: '#fff', fontWeight: '800', textAlign: 'center' }}>{banner}</Text>
      </Pressable>
    ) : null}
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        // כשיש באנר למעלה הוא כבר מתחת לשורת המצב — הכותרת לא צריכה רווח נוסף
        ...(banner ? { headerStatusBarHeight: 0 } : {}),
        headerTitleStyle: { fontWeight: '700' },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.bg },
        // תפריט צד עם כל האפשרויות (☰)
        headerLeft: () => <MenuButton />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: tr('יומן'), tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="customers" options={{ title: tr('לקוחות'), tabBarIcon: icon('book-open') }} />
      <Tabs.Screen name="services" options={{ title: tr('שירותים'), tabBarIcon: icon(isBarber ? 'scissors' : 'list') }} />
      <Tabs.Screen name="hours" options={{ title: tr('שעות'), tabBarIcon: icon('clock') }} />
      <Tabs.Screen name="team" options={{ title: tr('צוות'), tabBarIcon: icon('users') }} />
      <Tabs.Screen name="settings" options={{ title: isBarber ? tr('המספרה') : tr('העסק'), tabBarIcon: icon('home') }} />
    </Tabs>
    {/* עוזר הפקודות — כפתור צף בכל מסכי המנהל */}
    {feature(shop, 'assistant') ? <AssistantButton /> : null}
    </View>
  );
}
