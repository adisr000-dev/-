import Feather from '@expo/vector-icons/Feather';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { DAY_LETTERS, monthName, startOfDay } from '../lib/slots';
import { colors, themed } from '../lib/theme';

type Props = {
  visible: boolean;
  value: Date;
  onPick: (d: Date) => void;
  onClose: () => void;
};

// לוח שנה חודשי קטן — "קפוץ" לכל תאריך, גם רחוק
export function MonthPicker({ visible, value, onPick, onClose }: Props) {
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  useEffect(() => {
    if (visible) setMonth(new Date(value.getFullYear(), value.getMonth(), 1));
  }, [visible, value]);

  const today = startOfDay(new Date()).getTime();
  const first = month.getDay();
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [
    ...Array.from({ length: first }, () => null),
    ...Array.from({ length: count }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const go = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.head}>
            <Pressable onPress={() => go(-1)} style={styles.nav} hitSlop={8}>
              <Feather name="chevron-right" size={22} color={colors.text} />
            </Pressable>
            <Text style={styles.title}>{`${monthName(month)} ${month.getFullYear()}`}</Text>
            <Pressable onPress={() => go(1)} style={styles.nav} hitSlop={8}>
              <Feather name="chevron-left" size={22} color={colors.text} />
            </Pressable>
          </View>
          <View style={styles.row}>
            {DAY_LETTERS.map((l) => <Text key={l} style={styles.letter}>{l}</Text>)}
          </View>
          {weeks.map((w, i) => (
            <View key={i} style={styles.row}>
              {w.map((d, j) => {
                if (!d) return <View key={j} style={styles.cell} />;
                const on = d.getTime() === startOfDay(value).getTime();
                const isToday = d.getTime() === today;
                return (
                  <Pressable key={j} style={styles.cell} onPress={() => { onPick(d); onClose(); }}>
                    <View style={[styles.day, isToday && styles.today, on && styles.on]}>
                      <Text style={[styles.dayText, on && { color: colors.primaryText }]}>{d.getDate()}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
          <Pressable onPress={() => { onPick(startOfDay(new Date())); onClose(); }} style={styles.todayBtn}>
            <Text style={{ fontWeight: '700', color: colors.text }}>היום</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 16, gap: 4, maxWidth: 420, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  nav: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '800', color: colors.text },
  row: { flexDirection: 'row' },
  letter: { flex: 1, textAlign: 'center', color: colors.muted, fontWeight: '700', paddingVertical: 4 },
  cell: { flex: 1, aspectRatio: 1, padding: 3 },
  day: { flex: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1.5, borderColor: colors.accent },
  on: { backgroundColor: colors.primary },
  dayText: { fontSize: 16, fontWeight: '600', color: colors.text },
  todayBtn: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: colors.border, marginTop: 6 },
}));
