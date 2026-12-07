import { Redirect } from 'expo-router';
import { Loading, Muted, Screen, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { hasShop } from '../lib/currentShop';
import { IS_MULTI } from '../lib/shop';
import { isConfigured } from '../lib/supabase';

export default function Index() {
  const { profile, shop, loading, isPlatformAdmin } = useAuth();

  if (!isConfigured) {
    return (
      <Screen>
        <Title>כמעט מוכן ✂️</Title>
        <Muted>חסר חיבור למסד הנתונים. עקבו אחרי ההוראות בקובץ SETUP.md (שלב 2).</Muted>
      </Screen>
    );
  }
  if (loading) return <Loading />;
  if (profile?.role === 'barber' && shop) return <Redirect href="/(barber)" />;
  if (isPlatformAdmin) return <Redirect href="/platform" />;
  // Torim: לקוח שעוד לא בחר עסק — מסך חיפוש העסק
  if (IS_MULTI && !hasShop()) return <Redirect href="/pick" />;
  return <Redirect href="/(customer)" />;
}
