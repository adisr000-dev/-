import Feather from '@expo/vector-icons/Feather';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnnouncementBanner } from '../../components/Announcements';
import { Loading, Muted } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { registerPush } from '../../lib/push';
import { supabase } from '../../lib/supabase';
import { dayName } from '../../lib/slots';
import { SHOP } from '../../lib/shop';
import { useShopData } from '../../lib/useShop';
import { colors, radius, themed } from '../../lib/theme';
import { START } from '../../lib/i18n';

const waze = (address: string) => `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`;
const whatsapp = (phone: string) => `https://wa.me/${phone.replace(/\D/g, '').replace(/^0/, '972')}`;

// מסך הבית של המספרה
export default function Home() {
  const insets = useSafeAreaInsets();
  const { profile, session } = useAuth();
  const { shop, services, hours, staff, gallery, loaded } = useShopData();
  // לקוח מחובר באפליקציה — נרשם לקבלת התראות מהמספרה
  useEffect(() => {
    if (shop && session) registerPush(shop.id, session.user.id);
    // נכנס למאגר הלקוחות של המספרה (גם בלי לקבוע תור)
    if (shop && session) supabase.rpc('register_shop_customer', { p_shop_id: shop.id }).then(() => {});
  }, [shop, session]);
  if (!loaded) return <Loading />;

  const firstName = profile?.full_name?.split(' ')[0];
  const about = shop?.about || SHOP.about;
  const instagram = shop?.instagram || SHOP.instagram;
  const wa = shop?.whatsapp || shop?.phone;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 130 }}>
      {/* כותרת עם שם המספרה. לחיצה ארוכה = כניסת בעל העסק (נסתר מהלקוחות) */}
      <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
        <Pressable onLongPress={() => router.push('/admin')} delayLongPress={1500}>
          <Text style={styles.headerTitle}>{SHOP.name}</Text>
        </Pressable>
      </View>

      <View style={styles.cover}>
        {shop?.cover_url ? (
          <Image source={{ uri: shop.cover_url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.primary, opacity: 0.85 }]} />
        )}
        <LinearGradient colors={['transparent', colors.bg]} style={styles.coverFade} />
      </View>

      <View style={styles.greetRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greet}>{firstName ? <>שלום, <Text style={{ fontWeight: '900' }}>{firstName}</Text></> : 'ברוכים הבאים'}</Text>
          <Muted>{firstName ? 'טוב לראות אותך שוב' : 'קובעים תור בכמה לחיצות'}</Muted>
        </View>
        <Pressable style={styles.bookBtn} onPress={() => router.push(`/book/${SHOP.slug}`)}>
          <Text style={styles.bookText}>הזמנת תור</Text>
        </Pressable>
      </View>

      {shop ? <AnnouncementBanner shopId={shop.id} /> : null}

      {gallery.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}>
          {gallery.slice(0, 12).map((g) => (
            <Pressable key={g.id} onPress={() => router.push('/(customer)/gallery')}>
              <Image source={{ uri: g.url }} style={styles.story} contentFit="cover" />
            </Pressable>
          ))}
        </ScrollView>
      )}

      <View style={{ padding: 20, gap: 22 }}>
        {staff.length > 0 && (
          <View style={{ gap: 12 }}>
            <Text style={styles.h2}>הכירו אותנו</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
              {staff.map((m) => (
                <Pressable key={m.id} style={styles.member} onPress={() => router.push(`/book/${SHOP.slug}?staff=${m.id}`)}>
                  {m.photo_url ? (
                    <Image source={{ uri: m.photo_url }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : (
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }]}>
                      <Feather name="scissors" size={40} color="rgba(255,255,255,0.4)" />
                    </View>
                  )}
                  <View style={styles.memberLabel}>
                    <Text style={styles.memberName}>{m.name}</Text>
                    <Text style={styles.memberCta}>לקביעת תור ←</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}

        {about ? (
          <View style={styles.aboutCard}>
            <Text style={styles.aboutText}>{about}</Text>
          </View>
        ) : null}

        {services.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.h3}>מחירון</Text>
            {services.map((s) => (
              <View key={s.id} style={styles.row}>
                <Text style={styles.rowText}>{s.name}</Text>
                <Text style={[styles.rowText, { fontWeight: '800' }]}>₪{s.price}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.card}>
          <Text style={styles.h3}>דברו איתנו</Text>
          {shop?.address ? <Text style={styles.rowText}>{shop.address}</Text> : null}
          {shop?.phone ? <Muted>טלפון: {shop.phone}</Muted> : null}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
            {shop?.address ? <RoundBtn icon="navigation" label="ניווט" color="#33CCFF" onPress={() => Linking.openURL(waze(shop.address!))} /> : null}
            {shop?.phone ? <RoundBtn icon="phone" label="חיוג" color={colors.primary} onPress={() => Linking.openURL(`tel:${shop.phone}`)} /> : null}
            {wa ? <RoundBtn icon="message-circle" label="וואטסאפ" color="#25D366" onPress={() => Linking.openURL(whatsapp(wa))} /> : null}
            {instagram ? <RoundBtn icon="instagram" label="אינסטגרם" color="#E1306C" onPress={() => Linking.openURL(`https://instagram.com/${instagram}`)} /> : null}
          </View>
        </View>

        {hours.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.h3}>שעות פתיחה</Text>
            {hours.map((h) => (
              <View key={h.weekday} style={styles.row}>
                <Text style={styles.rowText}>{dayName(h.weekday)}</Text>
                <Muted>{h.is_open ? `${h.open_time.slice(0, 5)}–${h.close_time.slice(0, 5)}` : 'סגור'}</Muted>
              </View>
            ))}
          </View>
        )}
      </View>
      {/* בעלי עסקים: רוצים אפליקציה כזו? → טופס פרטים */}
      <Pressable onPress={() => router.push(shop ? `/join?shop=${shop.id}` : '/join')} style={styles.joinRow}>
        <Feather name="briefcase" size={18} color={colors.muted} />
        <Text style={styles.joinText}>יש לך עסק? רוצה אפליקציה כזו לניהול התורים שלך? <Text style={styles.joinLink}>לחצו כאן</Text></Text>
      </Pressable>
    </ScrollView>
  );
}

function RoundBtn({ icon, label, color, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ alignItems: 'center', gap: 6, width: 70 }}>
      <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
        <Feather name={icon} size={24} color="#fff" />
      </View>
      <Text style={{ fontSize: 13, color: colors.text }}>{label}</Text>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 20, marginTop: 28, padding: 14, borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  joinText: { flex: 1, fontSize: 14, color: colors.muted, textAlign: START },
  joinLink: { color: colors.text, fontWeight: '800', textDecorationLine: 'underline' },
  header: { backgroundColor: colors.primary, alignItems: 'center', paddingBottom: 14 },
  headerTitle: { color: colors.primaryText, fontSize: 26, fontWeight: '800', letterSpacing: 0.5 },
  cover: { height: 300, backgroundColor: colors.primary },
  coverFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 140 },
  greetRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 18, gap: 12 },
  greet: { fontSize: 24, color: colors.text },
  bookBtn: {
    backgroundColor: colors.primary, paddingHorizontal: 26, height: 52, borderRadius: 26, justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  bookText: { color: colors.primaryText, fontSize: 17, fontWeight: '800' },
  story: { width: 84, height: 84, borderRadius: 42, borderWidth: 3, borderColor: colors.accent },
  h2: { fontSize: 26, fontWeight: '900', color: colors.text },
  h3: { fontSize: 19, fontWeight: '800', color: colors.text },
  member: { width: 180, height: 230, borderRadius: 22, overflow: 'hidden', backgroundColor: colors.primary },
  memberLabel: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 14, backgroundColor: 'rgba(0,0,0,0.45)' },
  memberName: { color: '#fff', fontSize: 18, fontWeight: '800' },
  memberCta: { color: colors.accent, fontSize: 13, fontWeight: '700', marginTop: 2 },
  aboutCard: { backgroundColor: colors.primary, borderRadius: 22, padding: 20 },
  aboutText: { color: colors.primaryText, fontSize: 16, lineHeight: 24 },
  card: { backgroundColor: colors.card, borderRadius: radius + 8, padding: 18, gap: 10, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  rowText: { fontSize: 16, color: colors.text },
}));
