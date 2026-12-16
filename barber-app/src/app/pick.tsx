import Feather from '@expo/vector-icons/Feather';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/T';
import { chooseShop } from '../lib/currentShop';
import { PLATFORM_NAME } from '../lib/shop';
import { supabase, type Shop } from '../lib/supabase';
import { LanguageButton } from '../components/LanguagePicker';
import { START } from '../lib/i18n';

// Torim: הלקוח מקליד את השם המדויק של העסק. אין רשימה ואין הצעות —
// רק כשהשם תואם בדיוק השדה נצבע בירוק ומופיע כפתור "כניסה".
const GREEN = '#2E7D32';
const GOLD = '#C8A04A';

export default function Pick() {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Shop | null>(null);
  const [checking, setChecking] = useState(false);
  const [entering, setEntering] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    setFound(null);
    const text = q.trim();
    if (text.length < 2) { setChecking(false); return; }
    const my = ++seq.current;
    setChecking(true);
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('find_shop', { p_query: text });
      if (my !== seq.current) return;
      setChecking(false);
      setFound(((data as Shop[] | null) ?? [])[0] ?? null);
    }, 450);
    return () => clearTimeout(t);
  }, [q]);

  async function enter() {
    if (!found) return;
    setEntering(true);
    await chooseShop(found);
    router.replace('/(customer)');
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#0F0F10' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <LanguageButton style={{ alignSelf: 'flex-end' }} />
        <Image source={require('../../assets/torim-mark.png')} style={styles.logo} contentFit="contain" />
        <Text style={styles.brand}>{PLATFORM_NAME}</Text>
        <Text style={styles.tag}>קביעת תורים בקליק</Text>

        <View style={styles.card}>
          <Text style={styles.label}>לאיזה עסק נכנסים?</Text>
          <Text style={styles.help}>הקלידו את השם המדויק של העסק, כמו שבעל העסק מסר לכם</Text>
          <View style={[styles.inputWrap, found && { borderColor: GREEN, backgroundColor: '#EEF8EF' }]}>
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="שם העסק"
              placeholderTextColor="#999"
              style={styles.input}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="go"
              onSubmitEditing={enter}
            />
            {checking ? <ActivityIndicator color="#999" /> : found ? <Feather name="check-circle" size={24} color={GREEN} /> : null}
          </View>

          {found ? (
            <View style={styles.found}>
              {found.logo_url ? <Image source={{ uri: found.logo_url }} style={styles.shopLogo} contentFit="cover" /> : (
                <View style={[styles.shopLogo, { backgroundColor: found.primary_color || '#111', alignItems: 'center', justifyContent: 'center' }]}>
                  <Text style={{ color: '#fff', fontWeight: '900', fontSize: 20 }}>{found.name.trim().slice(0, 1)}</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.shopName}>{found.name}</Text>
                <Text style={{ color: GREEN, fontWeight: '700' }}>✓ העסק נמצא</Text>
              </View>
            </View>
          ) : null}

          <Pressable style={[styles.btn, !found && { opacity: 0.35 }]} disabled={!found || entering} onPress={enter}>
            {entering ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>כניסה</Text>}
          </Pressable>
        </View>

        <Pressable onPress={() => router.push('/admin')} style={styles.ownerBtn} accessibilityRole="button" accessibilityLabel="Business login">
          <Text style={styles.ownerBtnText}>💼  כניסה לבעלי עסקים</Text>
          <Text style={styles.ownerBtnSub}>Business owner login</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/privacy')} hitSlop={10}>
          <Text style={[styles.owner, { fontSize: 13, opacity: 0.6 }]}>מדיניות פרטיות</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/terms')} hitSlop={10}>
          <Text style={[styles.owner, { fontSize: 13, opacity: 0.6 }]}>תנאי שימוש</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/support')} hitSlop={10}>
          <Text style={[styles.owner, { fontSize: 13, opacity: 0.6 }]}>תמיכה ויצירת קשר</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 10, alignItems: 'stretch', maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { width: 84, height: 84, alignSelf: 'center' },
  brand: { color: '#fff', fontSize: 40, fontWeight: '900', textAlign: 'center', letterSpacing: 1 },
  tag: { color: '#AAA', fontSize: 16, textAlign: 'center', marginBottom: 18 },
  card: { backgroundColor: '#fff', borderRadius: 24, padding: 20, gap: 12 },
  label: { fontSize: 20, fontWeight: '800', color: '#111', textAlign: START },
  help: { fontSize: 14, color: '#666', textAlign: START },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: '#E4E0D8',
    borderRadius: 16, paddingHorizontal: 14, backgroundColor: '#FAFAF8',
  },
  input: { flex: 1, minWidth: 0, fontSize: 18, paddingVertical: 14, color: '#111', textAlign: START, outlineStyle: 'none' } as never,
  found: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#F6F4F0' },
  shopLogo: { width: 52, height: 52, borderRadius: 26 },
  shopName: { fontSize: 18, fontWeight: '800', color: '#111', textAlign: START },
  btn: { backgroundColor: '#111', borderRadius: 16, paddingVertical: 16, alignItems: 'center' },
  btnText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  ownerBtn: { marginTop: 14, borderWidth: 2, borderColor: '#C9A24B', borderRadius: 16, paddingVertical: 14, alignItems: 'center', gap: 2 },
  ownerBtnText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  ownerBtnSub: { color: '#C9A24B', fontSize: 15, fontWeight: '700' },
  owner: { color: '#BBB', textAlign: 'center', fontSize: 15, fontWeight: '600', padding: 12, marginTop: 8 },
});
