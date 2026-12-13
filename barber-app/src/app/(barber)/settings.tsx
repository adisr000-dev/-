import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { Text } from '../../components/T';
import Feather from '@expo/vector-icons/Feather';
import { AnnouncementsEditor } from '../../components/Announcements';
import { THEMES } from '../../lib/businessKinds';
import { ShopRules } from '../../components/ShopRules';
import { Button, Card, Field, Muted, Screen, Title } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { pickAndUpload } from '../../lib/media';
import { friendlyError, supabase, type GalleryImage } from '../../lib/supabase';
import { tr } from '../../lib/i18n';
import { colors } from '../../lib/theme';
import { notify, ask } from '../../lib/dialog';

// הכתובת הציבורית של דף ההזמנה (אחרי העלאת גרסת האתר — ראו SETUP.md)
const WEB_URL = process.env.EXPO_PUBLIC_BOOKING_URL;

export default function Settings() {
  const { shop, refresh } = useAuth();
  const [about, setAbout] = useState('');
  const [instagram, setInstagram] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [bit, setBit] = useState('');
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!shop) return;
    setAbout(shop.about ?? ''); setInstagram(shop.instagram ?? ''); setWhatsapp(shop.whatsapp ?? '');
    setPhone(shop.phone ?? ''); setAddress(shop.address ?? ''); setBit(shop.bit_url ?? '');
  }, [shop]);

  const loadGallery = useCallback(async () => {
    if (!shop) return;
    const { data } = await supabase.from('gallery').select('*').eq('shop_id', shop.id).order('created_at', { ascending: false });
    setGallery((data as GalleryImage[]) ?? []);
  }, [shop]);
  useFocusEffect(useCallback(() => { loadGallery(); }, [loadGallery]));

  if (!shop) return null;
  const link = WEB_URL ? `${WEB_URL.replace(/\/$/, '')}/book/${shop.slug}` : Linking.createURL(`/book/${shop.slug}`);

  async function save(patch: Record<string, string | null>) {
    const { error } = await supabase.from('shops').update(patch).eq('id', shop!.id);
    if (error) throw error;
    await refresh();
  }

  async function upload(kind: 'logo' | 'cover' | 'gallery') {
    try {
      setBusy(kind);
      const aspect: [number, number] | undefined = kind === 'logo' ? [1, 1] : kind === 'cover' ? [4, 3] : [1, 1];
      const url = await pickAndUpload(shop!.id, kind, aspect);
      if (!url) return;
      if (kind === 'gallery') {
        const { error } = await supabase.from('gallery').insert({ shop_id: shop!.id, url });
        if (error) throw error;
        loadGallery();
      } else {
        await save({ [`${kind}_url`]: url });
      }
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  async function removeImage(g: GalleryImage) {
    if (!(await ask('מחיקת תמונה', 'למחוק את התמונה מהגלריה?', 'מחיקה'))) return;
    await supabase.from('gallery').delete().eq('id', g.id);
    loadGallery();
  }

  // ערכת צבעים: נשמרת מיד בלחיצה, והאפליקציה מתעדכנת לצבעים החדשים
  async function pickTheme(t: (typeof THEMES)[number]) {
    try {
      setBusy('theme:' + t.id);
      await save({ primary_color: t.primary, accent_color: t.accent, background_color: t.bg });
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setBusy(null);
    }
  }
  const same = (a?: string | null, b?: string) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
  const themeId = THEMES.find((t) => same(shop.primary_color, t.primary) && same(shop.accent_color, t.accent) && same(shop.background_color, t.bg))?.id;

  async function saveDetails() {
    try {
      const bitUrl = bit.trim();
      if (bitUrl && !/^https:\/\//.test(bitUrl)) { notify('קישור Bit לא תקין', 'הקישור צריך להתחיל ב-https://'); return; }
      setBusy('details');
      await save({
        bit_url: bitUrl || null,
        about: about.trim() || null, instagram: instagram.trim().replace(/^@/, '') || null,
        whatsapp: whatsapp.trim() || null, phone: phone.trim() || null, address: address.trim() || null,
      });
      notify('נשמר ✓');
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <Title>{shop.name}</Title>

      <AnnouncementsEditor shopId={shop.id} />

      <Card>
        <Text style={styles.h}>לוגו ותמונת רקע</Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <ImageSlot label="לוגו" url={shop.logo_url} round loading={busy === 'logo'} onPress={() => upload('logo')} />
          <View style={{ flex: 1 }}>
            <ImageSlot label="תמונת רקע" url={shop.cover_url} loading={busy === 'cover'} onPress={() => upload('cover')} />
          </View>
        </View>
      </Card>

      <Card>
        <Text style={styles.h}>צבעי העסק</Text>
        <Muted>כך הלקוחות רואים את העסק באפליקציה. לחיצה על צבע שומרת אותו מיד.</Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
          {THEMES.map((t) => (
            <Pressable key={t.id} onPress={() => pickTheme(t)} disabled={!!busy} style={{ alignItems: 'center', gap: 6, width: 84 }}
              accessibilityRole="button" accessibilityLabel={`ערכת צבעים ${t.label}`} accessibilityState={{ selected: themeId === t.id }}>
              <View style={[styles.swatch, { backgroundColor: t.bg, borderColor: themeId === t.id ? t.primary : colors.border }]}>
                <View style={[styles.swatchTop, { backgroundColor: t.primary }]} />
                <View style={[styles.swatchDot, { backgroundColor: t.accent }]} />
                {themeId === t.id || busy === 'theme:' + t.id ? (
                  <View style={styles.swatchCheck}>
                    {busy === 'theme:' + t.id ? <Text style={{ color: '#fff' }}>…</Text> : <Feather name="check" size={14} color="#fff" />}
                  </View>
                ) : null}
              </View>
              <Text style={{ fontSize: 13, color: colors.text }}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>
      <Card>
        <Text style={styles.h}>גלריית עבודות</Text>
        <Muted>לחיצה על ה-X מוחקת תמונה.</Muted>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Pressable onPress={() => upload('gallery')} style={[styles.thumb, styles.add]}>
            <Text style={{ fontSize: 28, color: colors.muted }}>{busy === 'gallery' ? '…' : '+'}</Text>
          </Pressable>
          {gallery.map((g) => (
            <View key={g.id}>
              <Pressable onLongPress={() => removeImage(g)}>
                <Image source={{ uri: g.url }} style={styles.thumb} contentFit="cover" />
              </Pressable>
              <Pressable onPress={() => removeImage(g)} hitSlop={8} style={styles.del} accessibilityLabel="מחיקת תמונה">
                <Text style={styles.delText}>✕</Text>
              </Pressable>
            </View>
          ))}
        </View>
      </Card>

      <Card>
        <Text style={styles.h}>פרטי העסק</Text>
        <Field label="כמה מילים עלינו" value={about} onChangeText={setAbout} multiline style={{ height: 100, paddingTop: 12 }} />
        <Field label="טלפון" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        <Field label="וואטסאפ (אם שונה מהטלפון)" value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" />
        <Field label="אינסטגרם (שם משתמש)" value={instagram} onChangeText={setInstagram} autoCapitalize="none" />
        <Field label="כתובת (לניווט בוויז)" value={address} onChangeText={setAddress} />
        <Field label="קישור לתשלום ב-Bit (מהברקוד של ביט)" value={bit} onChangeText={setBit} autoCapitalize="none" placeholder="https://www.bitpay.co.il/app/me/..." />
        <Button title="שמירה" onPress={saveDetails} loading={busy === 'details'} />
      </Card>

      <ShopRules shop={shop} onSaved={refresh} />

      <Card>
        <Text style={styles.h}>קישור לקביעת תור מהדפדפן</Text>
        <Muted>ללקוחות שעוד לא הורידו את האפליקציה.</Muted>
        <Text selectable style={{ fontSize: 15, color: colors.accent, fontWeight: '700' }}>{link}</Text>
        <Button title="שיתוף הקישור" onPress={() => Share.share({ message: tr(`לקביעת תור ב${shop.name}: ${link}`) })} />
      </Card>

      <Button title="התנתקות" variant="outline" onPress={() => supabase.auth.signOut().then(refresh).then(() => router.replace('/(customer)'))} />
    </Screen>
  );
}

function ImageSlot({ label, url, round, loading, onPress }: { label: string; url: string | null; round?: boolean; loading?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ alignItems: 'center', gap: 6 }}>
      <View style={{ width: round ? 96 : '100%', height: 96, borderRadius: round ? 48 : 14, overflow: 'hidden', backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
        {url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          : <Text style={{ color: colors.muted }}>{loading ? 'מעלה…' : '+ העלאה'}</Text>}
      </View>
      <Muted>{label}</Muted>
    </Pressable>
  );
}

const styles = {
  h: { fontSize: 18, fontWeight: '800' as const, color: colors.text },
  thumb: { width: 72, height: 72, borderRadius: 10 },
  swatch: { width: 64, height: 64, borderRadius: 32, borderWidth: 3, overflow: 'hidden' as const, alignItems: 'center' as const, justifyContent: 'center' as const },
  swatchTop: { position: 'absolute' as const, top: 0, left: 0, right: 0, height: 28 },
  swatchDot: { position: 'absolute' as const, bottom: 10, width: 16, height: 16, borderRadius: 8 },
  swatchCheck: { width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center' as const, justifyContent: 'center' as const },
  del: {
    position: 'absolute' as const, top: -6, left: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: '#C0392B',
    alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 2, borderColor: '#fff',
  },
  delText: { color: '#fff', fontSize: 12, fontWeight: '900' as const, lineHeight: 14 },
  add: { borderWidth: 1, borderStyle: 'dashed' as const, borderColor: colors.muted, alignItems: 'center' as const, justifyContent: 'center' as const },
};
