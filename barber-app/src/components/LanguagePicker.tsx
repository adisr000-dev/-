import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { currentLang, LANGS, setLang, START, type Lang } from '../lib/i18n';
import { colors, themed } from '../lib/theme';

// חלון בחירת שפה (כמו בהגדרות של אפליקציות מוכרות): דגל, שם השפה, וסימון של השפה הנוכחית
export function LanguageSheet({ onClose }: { onClose: () => void }) {
  const cur = currentLang();
  async function pick(l: Lang) {
    if (l === cur) return onClose();
    onClose();
    await setLang(l);
  }
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.title}>בחירת שפה</Text>
        <View style={styles.list}>
          {LANGS.map((l, i) => (
            <Pressable key={l.id} onPress={() => pick(l.id)} style={[styles.row, i > 0 && styles.line]}>
              <Text style={styles.flag}>{l.flag}</Text>
              {/* שם השפה תמיד בשפה עצמה — לא מתורגם */}
              <Text style={styles.label}>{'⁨' + l.label + '⁩'}</Text>
              <Feather name={l.id === cur ? 'check-circle' : 'circle'} size={24} color={l.id === cur ? colors.primary : colors.text} />
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

/** כפתור קטן "🌐 עברית" שפותח את חלון השפות */
export function LanguageButton({ style }: { style?: object }) {
  const [open, setOpen] = useState(false);
  const cur = LANGS.find((l) => l.id === currentLang())!;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[styles.btn, style]} hitSlop={8} accessibilityLabel="Language">
        <Feather name="globe" size={18} color={colors.text} />
        <Text style={styles.btnText}>{'⁨' + cur.label + '⁩'}</Text>
      </Pressable>
      {open ? <LanguageSheet onClose={() => setOpen(false)} /> : null}
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingBottom: 40, paddingTop: 10 },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: 14 },
  title: { fontSize: 18, fontWeight: '800', color: colors.text, textAlign: 'center', marginBottom: 16 },
  list: { backgroundColor: colors.bg, borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 18 },
  line: { borderTopWidth: 1, borderTopColor: colors.border },
  flag: { fontSize: 28 },
  label: { flex: 1, fontSize: 17, fontWeight: '600', color: colors.text, textAlign: START },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start' },
  btnText: { fontSize: 14, fontWeight: '600', color: colors.text },
}));
