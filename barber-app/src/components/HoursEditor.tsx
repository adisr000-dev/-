import { View } from 'react-native';
import { Text, TextInput } from './T';
import { dayName } from '../lib/slots';
import { colors, radius } from '../lib/theme';
import { Card, Muted, Toggle } from './ui';

export type HoursRow = { weekday: number; is_open: boolean; open_time: string; close_time: string };

export const shortTime = (t: string) => t.slice(0, 5);
const valid = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** מחזיר הודעת שגיאה אם יש שעה לא תקינה, אחרת null */
export function hoursError(rows: HoursRow[]): string | null {
  for (const r of rows) {
    if (!r.is_open) continue;
    if (!valid(r.open_time) || !valid(r.close_time) || r.close_time <= r.open_time) {
      return `בדקו את יום ${dayName(r.weekday)} (פורמט 09:00).`;
    }
  }
  return null;
}

// טבלת שעות לשבוע: לכל יום מתג פתוח/סגור ושעות
export function HoursEditor({ rows, onChange, flat }: { rows: HoursRow[]; onChange: (weekday: number, patch: Partial<HoursRow>) => void; flat?: boolean }) {
  return (
    <View style={{ gap: flat ? 6 : 16 }}>
      {rows.map((r) => {
        const content = (
          <>
            <Text style={{ width: 56, fontSize: 16, fontWeight: '700', color: colors.text }}>{dayName(r.weekday)}</Text>
            <Toggle value={r.is_open} onValueChange={(v) => onChange(r.weekday, { is_open: v })} />
            {r.is_open ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, justifyContent: 'flex-end' }}>
                <TimeBox value={r.open_time} onChange={(t) => onChange(r.weekday, { open_time: t })} />
                <Text style={{ color: colors.muted }}>עד</Text>
                <TimeBox value={r.close_time} onChange={(t) => onChange(r.weekday, { close_time: t })} />
              </View>
            ) : (
              <Muted style={{ flex: 1 }}>לא עובד/ת</Muted>
            )}
          </>
        );
        return flat ? (
          <View key={r.weekday} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>{content}</View>
        ) : (
          <Card key={r.weekday} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>{content}</Card>
        );
      })}
    </View>
  );
}

export function TimeBox({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      maxLength={5}
      keyboardType="numbers-and-punctuation"
      style={{
        width: 68, height: 42, borderWidth: 1, borderColor: colors.border, borderRadius: radius,
        textAlign: 'center', fontSize: 16, color: colors.text, backgroundColor: colors.bg,
      }}
    />
  );
}
