import Feather from '@expo/vector-icons/Feather';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/T';
import { CustomerSheet } from '../../components/CustomerSheet';
import { ImportData } from '../../components/ImportData';
import { Chip, Muted } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { notify } from '../../lib/dialog';
import { fmtDate } from '../../lib/slots';
import { friendlyError, supabase, type ShopCustomer } from '../../lib/supabase';
import { colors, themed } from '../../lib/theme';
import { START } from '../../lib/i18n';

type Filter = 'all' | 'next' | 'app' | 'blocked';

// מאגר הלקוחות: כל מי שנרשם באפליקציה או קבע תור אי פעם
export default function Customers() {
  const { shop } = useAuth();
  const [list, setList] = useState<ShopCustomer[]>([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<ShopCustomer | null>(null);
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    if (!shop) return;
    setLoading(true);
    const { data, error } = await supabase.rpc('shop_customer_list', { p_shop_id: shop.id });
    setLoading(false);
    if (error) return notify('שגיאה', friendlyError(error));
    setList((data as ShopCustomer[]) ?? []);
  }, [shop]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const digits = t.replace(/\D/g, '');
    return list.filter((c) => {
      if (filter === 'next' && !c.next_visit) return false;
      if (filter === 'app' && !c.registered) return false;
      if (filter === 'blocked' && !c.blocked) return false;
      if (!t) return true;
      return c.name.toLowerCase().includes(t) || (!!digits && c.phone_key.includes(digits));
    });
  }, [list, q, filter]);

  // כותרת אות לפי שם (א, ב, ג...) כמו באנשי קשר
  const letter = (c: ShopCustomer) => (c.name.trim()[0] ?? '#').toUpperCase();

  if (!shop) return null;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <FlatList
        data={shown}
        keyExtractor={(c) => c.phone_key}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Muted>{`סה״כ ${list.length} לקוחות${shown.length !== list.length ? ` · מוצגים ${shown.length}` : ''}`}</Muted>
              <Pressable onPress={() => setImporting(true)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Feather name="upload" size={16} color={colors.primary} />
                <Text style={{ color: colors.primary, fontWeight: '700' }}>ייבוא לקוחות</Text>
              </Pressable>
            </View>
            <View style={styles.search}>
              <Feather name="search" size={18} color={colors.muted} />
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="חיפוש לפי שם או טלפון"
                placeholderTextColor={colors.muted}
                style={styles.searchInput}
              />
              {q ? <Feather name="x" size={18} color={colors.muted} onPress={() => setQ('')} /> : null}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="כולם" selected={filter === 'all'} onPress={() => setFilter('all')} />
              <Chip label="עם תור קרוב" selected={filter === 'next'} onPress={() => setFilter('next')} />
              <Chip label="רשומים באפליקציה" selected={filter === 'app'} onPress={() => setFilter('app')} />
              <Chip label="חסומים" selected={filter === 'blocked'} onPress={() => setFilter('blocked')} />
            </View>
          </View>
        }
        ListEmptyComponent={
          <Muted style={{ textAlign: 'center', marginTop: 30 }}>
            {list.length ? 'לא נמצאו לקוחות' : 'עוד אין לקוחות. כל מי שקובע תור או נרשם באפליקציה יופיע כאן.'}
          </Muted>
        }
        renderItem={({ item: c, index }) => (
          <>
            {index === 0 || letter(shown[index - 1]) !== letter(c) ? <Text style={styles.letter}>{letter(c)}</Text> : null}
            <Pressable style={styles.card} onPress={() => setOpen(c)}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initials(c.name)}</Text>
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.name} numberOfLines={1}>{c.name || 'ללא שם'}</Text>
                <Text style={styles.phone}>{c.phone}</Text>
                <View style={styles.badges}>
                  <Badge label={c.blocked ? 'חסום' : 'פעיל'} color={c.blocked ? colors.danger : '#1E8E3E'} />
                  {c.registered ? <Badge label="רשום באפליקציה" color={colors.accent} /> : null}
                  {c.note ? <Badge label="יש הערה" color="#6B5BD2" /> : null}
                </View>
                <Muted style={{ fontSize: 13 }}>
                  {[
                    `${c.visits} ביקורים`,
                    c.last_visit ? `אחרון ${fmtDate(new Date(c.last_visit))}` : '',
                    c.next_visit ? `הבא ${fmtDate(new Date(c.next_visit))}` : '',
                  ].filter(Boolean).join(' · ')}
                </Muted>
              </View>
              <View style={{ gap: 8 }}>
                <Pressable style={styles.iconBtn} onPress={() => Linking.openURL(`tel:${c.phone}`)} hitSlop={4}>
                  <Feather name="phone" size={18} color={colors.text} />
                </Pressable>
                <Pressable style={styles.iconBtn} onPress={() => setOpen(c)} hitSlop={4}>
                  <Feather name="settings" size={18} color={colors.text} />
                </Pressable>
              </View>
            </Pressable>
          </>
        )}
      />
      <CustomerSheet shopId={shop.id} customer={open} onClose={() => setOpen(null)} onChanged={load} />
      <ImportData owner shop={importing ? { id: shop.id, name: shop.name } : null} onClose={() => { setImporting(false); load(); }} />
    </View>
  );
}

const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('') || '?';

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: color }]}>
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: 999,
    borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, height: 48,
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.text, textAlign: START, height: '100%' },
  letter: { fontSize: 15, fontWeight: '800', color: colors.accent, marginTop: 6 },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderRadius: 18,
    padding: 14, borderWidth: 1, borderColor: colors.border,
  },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 16, fontWeight: '800', color: colors.text },
  name: { fontSize: 17, fontWeight: '800', color: colors.text },
  phone: { fontSize: 15, color: colors.muted, fontWeight: '600' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  iconBtn: {
    width: 40, height: 40, borderRadius: 12, borderWidth: 1, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg,
  },
}));
