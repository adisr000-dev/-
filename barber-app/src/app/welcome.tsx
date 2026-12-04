import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Muted, Screen } from '../components/ui';
import { colors } from '../lib/theme';

export default function Welcome() {
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', gap: 14 }}>
        <Text style={{ fontSize: 56, textAlign: 'center' }}>✂️</Text>
        <Text style={{ fontSize: 32, fontWeight: '900', textAlign: 'center', color: colors.text }}>תור לספר</Text>
        <Muted style={{ textAlign: 'center', marginBottom: 24 }}>קובעים תור לתספורת בשניות</Muted>
        <Button title="אני לקוח — לקביעת תור" onPress={() => router.push('/login?role=customer')} />
        <Button title="אני ספר — לניהול המספרה" variant="outline" onPress={() => router.push('/login?role=barber')} />
      </View>
    </Screen>
  );
}
