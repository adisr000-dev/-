import Feather from '@expo/vector-icons/Feather';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { notify } from '../lib/dialog';
import { fmtDate, isoDate, startOfDay } from '../lib/slots';
import { friendlyError, supabase, type WaitlistEntry } from '../lib/supabase';
import { colors, themed } from '../lib/theme';
import { Card, Muted } from './ui';

type Props = {
  visible: boolean;
  shopId: string;
  onClose: () => void;
  onBook: (customer: { name: string; phone: string }, day: Date) => void;
};

const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const waitRange = (w: WaitlistEntry) =>
  w.from_date === w.to_date ? fmtDate(parse(w.from_date)) : `${fmtDate(parse(w.from_date))} – ${fmtDate(parse(w.to_date))}`;

// רשימת ההמתנה אצל בעל המספרה
export function WaitlistSheet({ visible, shopId, onClose, onBook }: Props) {
  const [list, setList] = useState<WaitlistEntry[]>([]);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('waitlist').select('*')
      .eq('shop_id', shopId).eq('status', 'waiting').gte('to_date', isoDate(new Date()))
      .order('from_date').order('created_at');
    if (error) return notify('שגיאה', friendlyError(error));
    setList((data as WaitlistEntry[]) ?? []);
  }, [shopId]);

  useEffect(() => { if (visible) load(); }, [visible, load]);

  async function done(w: WaitlistEntry) {
    const { error } = await supabase.from('waitlist').update({ status: 'done' }).eq('id', w.id);
    if (error) return notify('שגיאה', friendlyError(error));
    load();
  }

  const wa = (p: string) => `https://wa.me/${p.replace(/\D/g, '').replace(/^0/, '972')}`;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={styles.header}>
          <Text style={styles.title}>רשימת המתנה</Text>
          <Pressable onPress={onClose} hitSlop={10} style={styles.close}>
            <Feather name="x" size={24} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 60 }}>
          {list.length === 0 ? <Muted style={{ textAlign: 'center', marginTop: 30 }}>אין כרגע אף אחד ברשימת ההמתנה</Muted> : null}
          {list.map((w) => (
            <Card key={w.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={styles.name}>{w.customer_name}</Text>
                <Text style={{ color: colors.accent, fontWeight: '700' }}>{w.customer_phone}</Text>
              </View>
              <Muted>{`${w.service_name || 'תור'} · ${waitRange(w)}`}</Muted>
              {w.note ? <Text style={{ color: colors.text }}>{`"${w.note}"`}</Text> : null}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Btn icon="calendar" label="קביעת תור" primary onPress={() => {
                  const from = parse(w.from_date);
                  const today = startOfDay(new Date());
                  onBook({ name: w.customer_name, phone: w.customer_phone }, from < today ? today : from);
                }} />
                <Btn icon="phone" label="התקשר" onPress={() => Linking.openURL(`tel:${w.customer_phone}`)} />
                <Btn icon="message-circle" label="וואטסאפ" onPress={() => Linking.openURL(wa(w.customer_phone))} />
                <Btn icon="check" label="טופל" onPress={() => done(w)} />
              </View>
            </Card>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Btn({ icon, label, onPress, primary }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.btn, primary && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
      <Feather name={icon} size={15} color={primary ? colors.primaryText : colors.text} />
      <Text style={{ fontWeight: '700', color: primary ? colors.primaryText : colors.text }}>{label}</Text>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 18, fontWeight: '800', color: colors.text, flex: 1 },
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 999,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
}));
