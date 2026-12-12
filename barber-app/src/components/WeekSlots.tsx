import Feather from '@expo/vector-icons/Feather';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { addDays, DAY_LETTERS, fmtTime, minutesOfDay, monthName, toMin, type StaffSlot } from '../lib/slots';
import { holidayOf, withHoliday, type HolidayRules } from '../lib/holidays';
import type { WorkingHours } from '../lib/supabase';
import { colors, themed } from '../lib/theme';
import { Muted } from './ui';

type Props = {
  start: Date; // יום ראשון של השבוע
  hours: WorkingHours[];
  slots: StaffSlot[][]; // לכל יום בשבוע (0=ראשון) — השעות הפנויות
  selected: Date | null;
  onPick: (s: StaffSlot) => void;
  onPrev?: () => void;
  onNext?: () => void;
  rules?: HolidayRules; // חגים וערבי חג של העסק
};

// לוח שבועי ללקוח: עמודה לכל יום, שורה לכל שעה. משבצת צבועה = תור פנוי
export function WeekSlots({ start, hours, slots, selected, onPick, onPrev, onNext, rules }: Props) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const end = days[6];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // מציגים רק שורות של שעות שיש בהן לפחות תור פנוי אחד בשבוע, כדי שהלוח לא יהיה ארוך מדי
  const rows = [...new Set(slots.flat().map((s) => minutesOfDay(s.start)))].sort((a, b) => a - b);
  const dayHours = (d: Date) => withHoliday(d, hours.find((h) => h.weekday === d.getDay()), rules);
  const isOpen = (d: Date) => dayHours(d)?.is_open ?? false;
  // האם השעה הזו בתוך שעות הפעילות של אותו יום (מחוץ לשעות = אפור, בתוך השעות ולא צבוע = תפוס)
  const isOpenAt = (d: Date, m: number) => {
    const h = dayHours(d);
    return !!h?.is_open && m >= toMin(h.open_time) && m < toMin(h.close_time);
  };

  const range =
    start.getMonth() === end.getMonth()
      ? `${start.getDate()}–${end.getDate()} ${monthName(start)}`
      : `${start.getDate()} ${monthName(start)} – ${end.getDate()} ${monthName(end)}`;

  return (
    <View style={styles.wrap}>
      <View style={styles.nav}>
        <NavButton icon="chevron-right" onPress={onPrev} />
        <Text style={styles.range}>{range}</Text>
        <NavButton icon="chevron-left" onPress={onNext} />
      </View>

      <View style={styles.row}>
        <View style={styles.timeCol} />
        {days.map((d, i) => {
          const isToday = d.getTime() === today.getTime();
          return (
            <View key={i} style={[styles.head, !isOpen(d) && styles.closedHead]}>
              <Text style={[styles.headDay, isToday && { color: colors.accent }]}>{DAY_LETTERS[d.getDay()]}</Text>
              <Text style={[styles.headDate, isToday && { color: colors.accent }]}>{d.getDate()}</Text>
              {holidayOf(d) ? <Text style={styles.holiday} numberOfLines={2}>{holidayOf(d)!.name}</Text> : null}
            </View>
          );
        })}
      </View>

      {rows.length === 0 ? (
        <View style={{ padding: 20, alignItems: 'center' }}>
          <Muted>אין תורים פנויים בשבוע הזה. נסו את השבוע הבא ←</Muted>
        </View>
      ) : (
        rows.map((m) => (
          <View key={m} style={styles.row}>
            <View style={styles.timeCol}>
              <Text style={styles.timeText}>{`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`}</Text>
            </View>
            {days.map((d, i) => {
              const slot = slots[i]?.find((s) => minutesOfDay(s.start) === m);
              if (!isOpenAt(d, m)) return <View key={i} style={[styles.cell, styles.closed]} />;
              if (!slot) return <View key={i} style={styles.cell} />;
              const on = selected?.getTime() === slot.start.getTime();
              return (
                <Pressable key={i} onPress={() => onPick(slot)} style={styles.cell} hitSlop={2}>
                  <View style={[styles.free, on && styles.freeOn]}>
                    <Text style={[styles.freeText, on && { color: colors.primaryText }]}>{fmtTime(slot.start)}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))
      )}
    </View>
  );
}

function NavButton({ icon, onPress }: { icon: 'chevron-right' | 'chevron-left'; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={[styles.navBtn, !onPress && { opacity: 0.3 }]} hitSlop={8}>
      <Feather name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

const ROW_H = 36;
const styles = themed(() => StyleSheet.create({
  holiday: { fontSize: 9, fontWeight: '700', color: colors.accent, textAlign: 'center' },
  wrap: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 8, gap: 2 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4, paddingHorizontal: 4 },
  navBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  range: { fontSize: 17, fontWeight: '800', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  timeCol: { width: 44, justifyContent: 'center', alignItems: 'center' },
  timeText: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  head: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10 },
  closedHead: { opacity: 0.4 },
  headDay: { fontSize: 13, fontWeight: '700', color: colors.muted },
  headDate: { fontSize: 17, fontWeight: '800', color: colors.text },
  cell: { flex: 1, height: ROW_H, padding: 2 },
  closed: { backgroundColor: colors.bg, borderRadius: 6, margin: 2 },
  free: { flex: 1, borderRadius: 8, backgroundColor: colors.accent + '33', alignItems: 'center', justifyContent: 'center' },
  freeOn: { backgroundColor: colors.primary },
  freeText: { fontSize: 11, fontWeight: '700', color: colors.text },
}));
