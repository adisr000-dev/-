import { router } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/T';
import { PLATFORM_NAME, SHOP } from '../lib/shop';
import { START } from '../lib/i18n';

// דף תמיכה — נדרש באפל (Support URL). כתובת: /support
const APP = SHOP.multi ? PLATFORM_NAME : SHOP.name;
const EMAIL = SHOP.supportEmail ?? 'torimtorim4@gmail.com';

const FAQ: [string, string][] = [
  ['איך קובעים תור?', 'נכנסים לעסק (דרך הקישור שקיבלתם מהעסק או לפי שם העסק), בוחרים שירות, יום ושעה פנויה, וממלאים שם וטלפון. אישור והתזכורות יגיעו אליכם.'],
  ['איך מבטלים או משנים תור?', 'בלשונית "התורים שלי" לוחצים על התור ובוחרים ביטול או בקשת שינוי. אם העסק קבע מגבלת זמן לביטול, היא תופיע שם.'],
  ['לא מצליח להיכנס לחשבון של בעל העסק', 'במסך הפתיחה לוחצים "כניסה לבעלי עסקים" ומזינים את שם המשתמש והסיסמה. שכחתם סיסמה? כתבו לנו במייל ונעזור.'],
  ['איך מבטלים מנוי של בעל עסק?', 'המנוי מנוהל דרך ה-App Store או Google Play: בהגדרות הטלפון ← החשבון שלכם ← מינויים. אפשר לבטל עד 24 שעות לפני סוף התקופה.'],
  ['איך מוחקים את החשבון?', 'בדף "הפרטים שלי" באפליקציה ← "מחיקת החשבון". החשבון נמחק לצמיתות.'],
];

export default function Support() {
  const mail = () => Linking.openURL(`mailto:${EMAIL}?subject=${encodeURIComponent(`${APP} – תמיכה / Support`)}`);
  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.h1}>תמיכה ויצירת קשר — {APP}</Text>
      <Text style={styles.p}>יש לכם שאלה, תקלה או בקשה? אנחנו כאן. כתבו לנו ונחזור אליכם בהקדם, בדרך כלל תוך יום עסקים אחד.</Text>

      <Pressable onPress={mail} style={styles.card} accessibilityRole="link">
        <Text style={styles.cardTitle}>✉️ מייל לתמיכה</Text>
        <Text style={styles.link}>{EMAIL}</Text>
      </Pressable>

      <Text style={styles.h2}>שאלות נפוצות</Text>
      {FAQ.map(([q, a]) => (
        <Text key={q} style={styles.p}><Text style={styles.h3}>{q}{'\n'}</Text>{a}</Text>
      ))}

      <View style={styles.links}>
        <Pressable onPress={() => router.push('/privacy')}><Text style={styles.link}>מדיניות פרטיות</Text></Pressable>
        <Pressable onPress={() => router.push('/terms')}><Text style={styles.link}>תנאי שימוש</Text></Pressable>
      </View>

      <View style={styles.en}>
        <Text style={[styles.h2, styles.ltr]}>Support (English)</Text>
        <Text style={[styles.p, styles.ltr]}>
          {APP} is an appointment-booking app for businesses (barbers, clinics, beauty salons) and their customers.
          For any question, problem or request, email us and we will reply within one business day:
        </Text>
        <Pressable onPress={mail}><Text style={[styles.link, styles.ltr]}>{EMAIL}</Text></Pressable>
        <Text style={[styles.p, styles.ltr]}>
          • Book an appointment: open a business, choose a service, a day and a free time, then enter your name and phone.{'\n'}
          • Cancel or change: “My appointments” tab → tap the appointment.{'\n'}
          • Business owners: on the start screen tap “Business login” and enter your username and password.{'\n'}
          • Subscriptions are managed by the App Store / Google Play (Settings → your account → Subscriptions).{'\n'}
          • Delete account: “My details” → “Delete account”.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 24, gap: 16, maxWidth: 760, width: '100%', alignSelf: 'center', backgroundColor: '#fff' },
  h1: { fontSize: 26, fontWeight: '900', color: '#111', textAlign: START },
  h2: { fontSize: 20, fontWeight: '800', color: '#111', textAlign: START, marginTop: 8 },
  h3: { fontSize: 17, fontWeight: '800', color: '#111' },
  p: { fontSize: 16, lineHeight: 26, color: '#333', textAlign: START },
  card: { borderWidth: 1, borderColor: '#ddd', borderRadius: 14, padding: 16, gap: 4, backgroundColor: '#fafafa' },
  cardTitle: { fontSize: 17, fontWeight: '800', color: '#111', textAlign: START },
  link: { fontSize: 16, fontWeight: '700', color: '#1a5fd0', textDecorationLine: 'underline', textAlign: START },
  links: { flexDirection: 'row', gap: 20, flexWrap: 'wrap' },
  en: { borderTopWidth: 1, borderTopColor: '#eee', paddingTop: 16, gap: 10 },
  ltr: { textAlign: 'left', writingDirection: 'ltr' },
});
