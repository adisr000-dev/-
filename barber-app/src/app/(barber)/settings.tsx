import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Share, Text } from 'react-native';
import { Button, Card, Muted, Screen, Title } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { colors } from '../../lib/theme';

// הכתובת הציבורית של דף ההזמנה (אחרי העלאת גרסת האתר — ראו SETUP.md)
const WEB_URL = process.env.EXPO_PUBLIC_BOOKING_URL;

export default function Settings() {
  const { shop } = useAuth();
  if (!shop) return null;
  const link = WEB_URL ? `${WEB_URL.replace(/\/$/, '')}/book/${shop.slug}` : Linking.createURL(`/book/${shop.slug}`);

  return (
    <Screen>
      <Title>{shop.name}</Title>
      {shop.address ? <Muted>{shop.address}</Muted> : null}

      <Card>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>הקישור לקביעת תורים</Text>
        <Muted>ללקוחות שעוד לא הורידו את האפליקציה: קישור לקביעת תור מהדפדפן.</Muted>
        <Text selectable style={{ fontSize: 15, color: colors.accent, fontWeight: '700' }}>{link}</Text>
        <Button title="שיתוף הקישור" onPress={() => Share.share({ message: `לקביעת תור ב${shop.name}: ${link}` })} />
        <Button title="תצוגה מקדימה" variant="outline" onPress={() => router.push(`/book/${shop.slug}`)} />
      </Card>

      <Button title="התנתקות" variant="outline" onPress={() => supabase.auth.signOut().then(() => router.replace('/'))} />
    </Screen>
  );
}
