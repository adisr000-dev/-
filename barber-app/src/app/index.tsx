import { Redirect } from 'expo-router';
import { Loading, Muted, Screen, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { isConfigured } from '../lib/supabase';

export default function Index() {
  const { session, profile, shop, loading } = useAuth();

  if (!isConfigured) {
    return (
      <Screen>
        <Title>כמעט מוכן ✂️</Title>
        <Muted>חסר חיבור למסד הנתונים. עקבו אחרי ההוראות בקובץ SETUP.md (שלב 2).</Muted>
      </Screen>
    );
  }
  if (loading || (session && !profile)) return <Loading />;
  if (!session) return <Redirect href="/welcome" />;
  if (profile?.role === 'barber') return <Redirect href={shop ? '/(barber)' : '/onboarding'} />;
  return <Redirect href="/(customer)" />;
}
