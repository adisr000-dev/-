import Feather from '@expo/vector-icons/Feather';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { ALL_DAYS, defaultBreak, type ShopBreak } from '../lib/breaks';
import { DAY_LETTERS } from '../lib/slots';
import { colors } from '../lib/theme';
import { TimeBox } from './HoursEditor';
import { Card, Chip, Muted, Toggle } from './ui';
import { START } from '../lib/i18n';

// זמני הפסקות: מתג, ומתחתיו רשימת הפסקות. לכל הפסקה שעות + "כל הימים" או ימים לבחירה
export function BreaksEditor({ enabled, breaks, team, onEnabled, onChange }: {
  enabled: boolean;
  breaks: ShopBreak[];
  team: { id: string; name: string }[];
  onEnabled: (v: boolean) => void;
  onChange: (list: ShopBreak[]) => void;
}) {
  const set = (i: number, patch: Partial<ShopBreak>) => onChange(breaks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const toggleDay = (i: number, d: number) => {
    const days = breaks[i].days;
    set(i, { days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort() });
  };
  // יומנים: ריק = כל היומנים
  const toggleStaff = (i: number, id: string) => {
    const ids = breaks[i].staff_ids ?? [];
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    set(i, { staff_ids: next.length === team.length ? [] : next });
  };

  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Feather name="coffee" size={20} color={colors.text} />
        <Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: colors.text }}>זמני הפסקות</Text>
        <Toggle value={enabled} onValueChange={(v) => { onEnabled(v); if (v && !breaks.length) onChange([defaultBreak()]); }} />
      </View>

      {enabled ? (
        <>
          <Muted>בזמן הפסקה לקוחות לא יכולים לקבוע תור. אתם עדיין יכולים לקבוע מהיומן אם צריך.</Muted>
          {breaks.map((b, i) => {
            const all = ALL_DAYS.every((d) => b.days.includes(d));
            return (
              <View key={i} style={{ gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontWeight: '700', color: colors.text }}>{`הפסקה ${i + 1}`}</Text>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
                    <Text style={{ color: colors.muted }}>מ-</Text>
                    <TimeBox value={b.start_time} onChange={(t) => set(i, { start_time: t })} />
                    <Text style={{ color: colors.muted }}>עד</Text>
                    <TimeBox value={b.end_time} onChange={(t) => set(i, { end_time: t })} />
                  </View>
                  <Pressable onPress={() => onChange(breaks.filter((_, j) => j !== i))} hitSlop={10}
                    accessibilityRole="button" accessibilityLabel={`מחיקת הפסקה ${i + 1}`}>
                    <Feather name="trash-2" size={20} color="#C0392B" />
                  </Pressable>
                </View>
                <Text style={styles.label}>ימים</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <Chip label="כל הימים" selected={all} onPress={() => set(i, { days: all ? [] : [...ALL_DAYS] })} />
                  {ALL_DAYS.map((d) => (
                    <Chip key={d} label={DAY_LETTERS[d]} selected={!all && b.days.includes(d)}
                      onPress={() => (all ? set(i, { days: [d] }) : toggleDay(i, d))} />
                  ))}
                </View>
                {team.length > 1 ? (
                  <>
                    <Text style={styles.label}>יומנים</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      <Chip label="כל היומנים" selected={!b.staff_ids?.length} onPress={() => set(i, { staff_ids: [] })} />
                      {team.map((t) => (
                        <Chip key={t.id} label={t.name} selected={!!b.staff_ids?.includes(t.id)}
                          onPress={() => toggleStaff(i, t.id)} />
                      ))}
                    </View>
                  </>
                ) : null}
              </View>
            );
          })}
          <Pressable onPress={() => onChange([...breaks, defaultBreak()])}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 12, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border }}>
            <Feather name="plus" size={18} color={colors.text} />
            <Text style={{ fontWeight: '700', color: colors.text }}>הוספת הפסקה</Text>
          </Pressable>
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, textAlign: START, marginBottom: -4 },
});
