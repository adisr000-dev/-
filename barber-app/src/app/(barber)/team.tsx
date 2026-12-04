import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Switch, Text, TextInput, View } from 'react-native';
import { Button, Card, Field, Muted, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { pickAndUpload } from '../../lib/media';
import { friendlyError, supabase, type Staff } from '../../lib/supabase';
import { colors } from '../../lib/theme';
import { notify } from '../../lib/dialog';

export default function Team() {
  const { shop } = useAuth();
  const [list, setList] = useState<Staff[]>([]);
  const [name, setName] = useState('');
  const [uploading, setUploading] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  const load = useCallback(async () => {
    if (!shop) return;
    const { data } = await supabase.from('staff').select('*').eq('shop_id', shop.id).order('sort').order('created_at');
    setList((data as Staff[]) ?? []);
  }, [shop]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function add() {
    if (!name.trim()) return;
    const { error } = await supabase.from('staff').insert({ shop_id: shop!.id, name: name.trim(), sort: list.length });
    if (error) return notify('שגיאה', friendlyError(error));
    setName('');
    load();
  }

  async function update(m: Staff, patch: Partial<Staff>) {
    const { error } = await supabase.from('staff').update(patch).eq('id', m.id);
    if (error) return notify('שגיאה', friendlyError(error));
    load();
  }

  async function photo(m: Staff) {
    try {
      setUploading(m.id);
      const url = await pickAndUpload(shop!.id, 'staff', [4, 5]);
      if (url) await update(m, { photo_url: url });
    } catch (e) {
      notify('שגיאה', friendlyError(e));
    } finally {
      setUploading(null);
    }
  }

  async function saveName(m: Staff) {
    const v = editing?.name.trim();
    setEditing(null);
    if (v && v !== m.name) await update(m, { name: v });
  }

  return (
    <Screen>
      <Muted>אנשי הצוות שמופיעים ללקוחות. לקוח יכול לבחור אצל מי לקבוע, או "תור מהיר" אצל מי שפנוי.</Muted>
      {list.map((m) => (
        <Card key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable onPress={() => photo(m)} style={{ width: 64, height: 64, borderRadius: 32, overflow: 'hidden', backgroundColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
            {m.photo_url ? <Image source={{ uri: m.photo_url }} style={{ width: 64, height: 64 }} contentFit="cover" />
              : <Text style={{ fontSize: 12, color: colors.muted }}>{uploading === m.id ? '...' : '+ תמונה'}</Text>}
          </Pressable>
          <View style={{ flex: 1 }}>
            {editing?.id === m.id ? (
              <TextInput
                autoFocus value={editing.name} onChangeText={(t) => setEditing({ id: m.id, name: t })}
                onBlur={() => saveName(m)} onSubmitEditing={() => saveName(m)}
                style={{ fontSize: 17, fontWeight: '700', color: colors.text, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 2 }}
              />
            ) : (
              <Text onPress={() => setEditing({ id: m.id, name: m.name })} style={{ fontSize: 17, fontWeight: '700', color: m.active ? colors.text : colors.muted }}>{m.name} ✎</Text>
            )}
            <Muted>{m.active ? 'מקבל תורים' : 'לא מקבל תורים'}</Muted>
          </View>
          <Switch value={m.active} onValueChange={(v) => update(m, { active: v })} />
        </Card>
      ))}
      <Card>
        <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>איש צוות חדש</Text>
        <Field label="שם" value={name} onChangeText={setName} placeholder="מאור" />
        <Button title="הוספה" onPress={add} />
      </Card>
    </Screen>
  );
}
