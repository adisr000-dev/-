import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Card, Field, Muted, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { supabase, type Shop } from '../../lib/supabase';
import { colors } from '../../lib/theme';

export default function Search() {
  const { session } = useAuth();
  const [favorites, setFavorites] = useState<Shop[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Shop[]>([]);

  const loadFavorites = useCallback(async () => {
    if (!session) return;
    const { data } = await supabase
      .from('favorites').select('shops(*)').eq('customer_id', session.user.id).order('created_at', { ascending: false });
    setFavorites(((data ?? []) as unknown as { shops: Shop }[]).map((f) => f.shops).filter(Boolean));
  }, [session]);

  useFocusEffect(useCallback(() => { loadFavorites(); }, [loadFavorites]));

  useEffect(() => {
    const q = query.trim().replace(/[%_,()]/g, '');
    if (q.length < 2) { setResults([]); return; }
    const t = setTimeout(async () => {
      const { data } = await supabase.from('shops').select('*')
        .or(`name.ilike.%${q}%,address.ilike.%${q}%,slug.ilike.%${q}%`).limit(20);
      setResults((data as Shop[]) ?? []);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  return (
    <Screen>
      <Field label="חיפוש מספרה" value={query} onChangeText={setQuery} placeholder="שם המספרה או עיר" />

      {query.trim().length >= 2 ? (
        results.length ? results.map((s) => <ShopRow key={s.id} shop={s} />) : <Muted>לא נמצאו מספרות</Muted>
      ) : (
        <>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>המספרות שלי</Text>
          {favorites.length ? favorites.map((s) => <ShopRow key={s.id} shop={s} />)
            : <Muted>אחרי שתקבעו תור, המספרה תופיע כאן לקביעה מהירה בפעם הבאה.</Muted>}
        </>
      )}
    </Screen>
  );
}

function ShopRow({ shop }: { shop: Shop }) {
  return (
    <Pressable onPress={() => router.push(`/book/${shop.slug}`)}>
      <Card>
        <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{shop.name}</Text>
        {shop.address ? <Muted>{shop.address}</Muted> : null}
        <Text style={{ color: colors.accent, fontWeight: '700' }}>לקביעת תור ←</Text>
      </Card>
    </Pressable>
  );
}
