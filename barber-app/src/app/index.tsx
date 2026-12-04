import { Redirect } from 'expo-router';
import { Text, View } from 'react-native';
import { Loading, Muted, Screen, Title } from '../components/ui';
import { useAuth } from '../lib/auth';
import { isConfigured } from '../lib/supabase';

export default function Index() {
  const { session, shop, loading } = useAuth();

  if (!isConfigured) {
    return (
      <Screen>
        <Title>כמעט מוכן ✂️</Title>
        <Muted>חסר חיבור למסד הנתונים. עקבו אחרי ההוראות בקובץ SETUP.md (שלב 2).</Muted>
      </Screen>
    );
  }
  if (loading) return <Loading />;
  if (!session) return <Redirect href="/login" />;
  if (!shop) return <Redirect href="/onboarding" />;
  return <Redirect href="/(barber)" />;
}

export function ErrorBoundary({ error }: { error: Error }) {
  return (
    <View style={{ padding: 24 }}>
      <Text>שגיאה: {error.message}</Text>
    </View>
  );
}
