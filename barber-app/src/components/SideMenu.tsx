import Feather from '@expo/vector-icons/Feather';
import { Image } from 'expo-image';
import { router, usePathname } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { useAuth } from '../lib/auth';
import { clearShop } from '../lib/currentShop';
import { ask } from '../lib/dialog';
import { supabase } from '../lib/supabase';
import { colors, themed } from '../lib/theme';
import { LanguageSheet } from './LanguagePicker';

type Item = { icon: keyof typeof Feather.glyphMap; label: string; go: () => void; path?: string };

// כפתור ☰ בראש כל מסך של בעל המספרה — פותח תפריט צד עם כל האפשרויות
export function MenuButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={styles.burger} hitSlop={8} accessibilityLabel="תפריט">
        <Feather name="menu" size={24} color={colors.text} />
      </Pressable>
      {open ? <SideMenu onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function SideMenu({ onClose }: { onClose: () => void }) {
  const { shop, refresh } = useAuth();
  const path = usePathname();
  const [langOpen, setLangOpen] = useState(false);
  const nav = (p: string, params?: Record<string, string>) => () => {
    onClose();
    router.navigate(params ? { pathname: p as never, params } : (p as never));
  };

  const bookingUrl = process.env.EXPO_PUBLIC_BOOKING_URL && shop ? `${process.env.EXPO_PUBLIC_BOOKING_URL.replace(/\/$/, '')}/book/${shop.slug}` : null;

  const groups: { title: string; items: Item[] }[] = [
    {
      title: 'ניהול יומי',
      items: [
        { icon: 'calendar', label: 'יומן', go: nav('/'), path: '/' },
        { icon: 'users', label: 'לקוחות', go: nav('/customers'), path: '/customers' },
        { icon: 'bell', label: 'רשימת המתנה', go: nav('/', { wait: '1', t: String(Date.now()) }) },
      ],
    },
    {
      title: 'הגדרות העסק',
      items: [
        { icon: 'scissors', label: 'שירותים ומחירים', go: nav('/services'), path: '/services' },
        { icon: 'clock', label: 'שעות עבודה', go: nav('/hours'), path: '/hours' },
        { icon: 'user-plus', label: 'צוות', go: nav('/team'), path: '/team' },
        { icon: 'home', label: 'פרטי המספרה וגלריה', go: nav('/settings'), path: '/settings' },
        { icon: 'volume-2', label: 'הודעות ללקוחות', go: nav('/settings') },
      ],
    },
    {
      title: 'עוד',
      items: [
        { icon: 'globe', label: 'שפה', go: () => setLangOpen(true) },
        ...(shop?.plan ? [{ icon: 'star' as const, label: 'המנוי שלי', go: nav('/subscription') }] : []),
        ...(bookingUrl ? [{ icon: 'share-2' as const, label: 'שיתוף קישור לקביעת תור', go: () => { Share.share({ message: bookingUrl }); } }] : []),
        {
          icon: 'log-out', label: 'התנתקות', go: async () => {
            if (!(await ask('התנתקות', 'להתנתק מחשבון המספרה?', 'התנתקות'))) return;
            onClose();
            await supabase.auth.signOut();
            await clearShop(); // Torim: בחזרה למסך החיפוש (באפליקציה של עסק אחד — לא משנה כלום)
            await refresh();
            router.replace('/');
          },
        },
      ],
    },
  ];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.wrap}>
        <View style={styles.panel}>
          <View style={styles.head}>
            {shop?.logo_url ? <Image source={{ uri: shop.logo_url }} style={styles.logo} contentFit="cover" /> : (
              <View style={[styles.logo, { alignItems: 'center', justifyContent: 'center' }]}>
                <Feather name="scissors" size={22} color="#fff" />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.shop} numberOfLines={1}>{shop?.name}</Text>
              <Text style={styles.sub}>ניהול המספרה</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}><Feather name="x" size={24} color="#fff" /></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingVertical: 8 }}>
            {groups.map((g) => (
              <View key={g.title}>
                <Text style={styles.group}>{g.title}</Text>
                {g.items.map((it) => {
                  const on = !!it.path && (it.path === '/' ? path === '/' : path.startsWith(it.path));
                  return (
                    <Pressable key={it.label} onPress={it.go} style={[styles.item, on && styles.itemOn]}>
                      <Feather name={it.icon} size={22} color={on ? colors.primary : '#6B5BD2'} />
                      <Text style={[styles.label, on && { fontWeight: '800' }]}>{it.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </View>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </View>
      {langOpen ? <LanguageSheet onClose={() => setLangOpen(false)} /> : null}
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  burger: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginHorizontal: 8 },
  wrap: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.45)' },
  panel: { width: '82%', maxWidth: 360, backgroundColor: colors.bg, height: '100%' },
  head: { backgroundColor: '#111', flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20, paddingTop: 54 },
  logo: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#333' },
  shop: { color: '#fff', fontSize: 18, fontWeight: '800' },
  sub: { color: '#aaa', fontSize: 13, marginTop: 2 },
  group: { fontSize: 13, fontWeight: '800', color: colors.muted, paddingHorizontal: 22, paddingTop: 16, paddingBottom: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 22, paddingVertical: 14 },
  itemOn: { backgroundColor: colors.card },
  label: { fontSize: 17, fontWeight: '600', color: colors.text },
}));
