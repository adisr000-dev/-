import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { FloatingTabBar } from '../../components/TabBar';
import { Loading } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { hasShop } from '../../lib/currentShop';
import { IS_MULTI, SHOP } from '../../lib/shop';
import { supabase } from '../../lib/supabase';
import { colors } from '../../lib/theme';
import { tr } from '../../lib/i18n';

export default function CustomerLayout() {
  const { profile, shop, loading } = useAuth();
  const [logo, setLogo] = useState<string | null>(null);

  useEffect(() => {
    if (!SHOP.slug) return;
    supabase.from('shops').select('logo_url').eq('slug', SHOP.slug).maybeSingle()
      .then(({ data }) => setLogo(data?.logo_url ?? null));
  }, []);

  if (loading) return <Loading />;
  if (profile?.role === 'barber' && shop) return <Redirect href="/(barber)" />;
  if (IS_MULTI && !hasShop()) return <Redirect href="/pick" />;

  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...(props as unknown as Parameters<typeof FloatingTabBar>[0])} logoUrl={logo} />}
      screenOptions={{
        headerStyle: { backgroundColor: colors.primary },
        headerTintColor: colors.primaryText,
        headerTitleAlign: 'center',
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: '800', fontSize: 20 },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: SHOP.name, headerShown: false }} />
      <Tabs.Screen name="appointments" options={{ title: tr('התורים שלי') }} />
      <Tabs.Screen name="gallery" options={{ title: tr('העבודות שלנו') }} />
      <Tabs.Screen name="profile" options={{ title: tr('פרופיל') }} />
    </Tabs>
  );
}
