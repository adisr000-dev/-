import Feather from '@expo/vector-icons/Feather';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { addDays, DAY_LETTERS, fmtTime, minutesOfDay, monthName, toMin, type StaffSlot } from '../lib/slots';
import { holidayOf, withHoliday, type HolidayRules } from '../lib/holidays';
import type { WorkingHours } from '../lib/supabase';
import { colors, themed } from '../lib/theme';

type Props = {
  start: Date; // יום ראשון של השבוע
  hours: WorkingHours[];
  slots: StaffSlot[][]; // לכל יום בשבוע (0=ראשון) — השעות הפנויות
  selected: Date | null;
  onPick: (s: StaffSlot) => void;
  onPrev?: () => void;
  onNext?: () => void;
  rules?: HolidayRules; // חגים וערבי חג של העסק
  current?: boolean; // השבוע הנוכחי (לנוסח של "אין תורים")
  onWaitlist?: () => void; // פתיחת חלון רשימת ההמתנה (אם העסק הפעיל אותה)
};

// לוח שבועי ללקוח: עמודה לכל יום, שורה לכל שעה. משבצת צבועה = תור פנוי
export function WeekSlots({ start, hours, slots, selected, onPick, onPrev, onNext, rules, current, onWaitlist }: Props) {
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

      {/* כותרת: שם החודש מעל עמודת השעות, ולכל יום — האות והתאריך בגדול */}
      <View style={styles.row}>
        <View style={[styles.timeCol, styles.headCell]}>
          <Text style={styles.month} numberOfLines={1} adjustsFontSizeToFit>{monthName(start)}</Text>
        </View>
        {days.map((d, i) => {
          const isToday = d.getTime() === today.getTime();
          return (
            <View key={i} style={[styles.head, styles.headCell, !isOpen(d) && styles.closedHead, isToday && styles.todayHead]}>
              <Text style={[styles.headDate, isToday && { color: colors.primaryText }]}>{d.getDate()}</Text>
              <Text style={[styles.headDay, isToday && { color: colors.primaryText }]}>{DAY_LETTERS[d.getDay()]}</Text>
              {holidayOf(d) ? <Text style={[styles.holiday, isToday && { color: colors.primaryText }]} numberOfLines={2}>{holidayOf(d)!.name}</Text> : null}
            </View>
          );
        })}
      </View>

      {rows.length === 0 ? (
        // אין תורים פנויים: הודעה בולטת וכפתור שעובר לשבוע הבא
        <View style={styles.empty}>
          <Text style={styles.emptyText}>{current ? 'אין תורים פנויים לשבוע הקרוב' : 'אין תורים פנויים בשבוע הזה'}</Text>
          {onNext ? (
            <Pressable onPress={onNext} style={styles.emptyBtn} accessibilityRole="button">
              <Text style={styles.emptyBtnText}>קפוץ לשבוע הבא</Text>
              <Feather name="chevron-left" size={20} color={colors.primaryText} />
            </Pressable>
          ) : null}
          {onWaitlist ? (
            <Pressable onPress={onWaitlist} style={styles.waitBtn} accessibilityRole="button">
              <Feather name="bell" size={18} color={colors.text} />
              <Text style={styles.waitBtnText}>הצטרפות לרשימת ההמתנה</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        rows.map((m) => (
          <View key={m} style={styles.row}>
            <View style={styles.timeCol}>
              <Text style={styles.timeText}>{`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`}</Text>
            </View>
            {days.map((d, i) => {
              const slot = slots[i]?.find((s) => minutesOfDay(s.start) === m);
              if (!isOpenAt(d, m)) return <View key={i} style={styles.cell}><View style={styles.closed} /></View>;
              if (!slot) return <View key={i} style={styles.cell}><View style={styles.busy} /></View>;
              const on = selected?.getTime() === slot.start.getTime();
              return (
                <Pressable key={i} onPress={() => onPick(slot)} style={styles.cell} hitSlop={2}
                  accessibilityRole="button" accessibilityLabel={`${DAY_LETTERS[d.getDay()]} ${d.getDate()} בשעה ${fmtTime(slot.start)}, פנוי`}>
                  <View style={[styles.free, on && styles.freeOn]}>
                    <Text style={[styles.freeText, on && { color: colors.primaryText }]}>{on ? '✓' : 'פנוי'}</Text>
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

const ROW_H = 48;
const styles = themed(() => StyleSheet.create({
  holiday: { fontSize: 9, fontWeight: '700', color: colors.accent, textAlign: 'center' },
  wrap: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 6, gap: 3 },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4, paddingHorizontal: 4 },
  navBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  range: { fontSize: 18, fontWeight: '800', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: 3 },
  timeCol: { width: 52, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg, borderRadius: 8 },
  timeText: { fontSize: 15, color: colors.text, fontWeight: '800' },
  headCell: { minHeight: 58, paddingVertical: 6 },
  month: { fontSize: 13, fontWeight: '800', color: colors.text, paddingHorizontal: 2 },
  head: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.bg },
  todayHead: { backgroundColor: colors.primary },
  closedHead: { opacity: 0.45 },
  headDate: { fontSize: 20, fontWeight: '900', color: colors.text },
  headDay: { fontSize: 15, fontWeight: '800', color: colors.muted },
  cell: { flex: 1, height: ROW_H },
  closed: { flex: 1, backgroundColor: colors.bg, borderRadius: 8, opacity: 0.6 },
  busy: { flex: 1, backgroundColor: colors.bg, borderRadius: 8 },
  free: { flex: 1, borderRadius: 8, backgroundColor: colors.accent + '40', borderWidth: 1, borderColor: colors.accent + '99', alignItems: 'center', justifyContent: 'center' },
  freeOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  freeText: { fontSize: 13, fontWeight: '800', color: colors.text },
  empty: { margin: 8, padding: 16, gap: 12, borderRadius: 14, backgroundColor: '#FFF6D6', borderWidth: 1, borderColor: '#F0DFA0', alignItems: 'center' },
  emptyText: { fontSize: 17, fontWeight: '800', color: '#5C4A00', textAlign: 'center' },
  emptyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.primary, borderRadius: 24, paddingVertical: 12, paddingHorizontal: 22 },
  emptyBtnText: { fontSize: 16, fontWeight: '800', color: colors.primaryText },
  waitBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, paddingVertical: 11, paddingHorizontal: 20 },
  waitBtnText: { fontSize: 15, fontWeight: '800', color: colors.text },
}));
