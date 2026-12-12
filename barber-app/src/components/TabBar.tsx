import Feather from '@expo/vector-icons/Feather';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './T';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SHOP } from '../lib/shop';
import { colors, themed } from '../lib/theme';

type Props = {
  state: { index: number; routes: { key: string; name: string }[] };
  navigation?: { navigate?: (name: string) => void };
  logoUrl?: string | null;
};

const ICONS: Record<string, keyof typeof Feather.glyphMap> = {
  index: 'home',
  appointments: 'calendar',
  gallery: 'image',
  profile: 'user',
};

// סרגל תחתון צף, עם הלוגו של המספרה באמצע (לחיצה = קביעת תור)
export function FloatingTabBar({ state, navigation, logoUrl }: Props) {
  const insets = useSafeAreaInsets();
  const routes = state.routes.filter((r) => ICONS[r.name]);
  const half = Math.ceil(routes.length / 2);

  // מעבר בין לשוניות: אם הסרגל קיבל navigation משתמשים בו, אחרת בנתיב ישיר
  const go = (name: string) => {
    if (navigation?.navigate) navigation.navigate(name);
    else router.navigate(name === 'index' ? '/(customer)' : (`/(customer)/${name}` as never));
  };

  const tab = (r: { key: string; name: string }) => {
    const focused = state.routes[state.index]?.key === r.key;
    return (
      <Pressable key={r.key} onPress={() => go(r.name)} style={[styles.tab, focused && styles.tabActive]} hitSlop={6}>
        <Feather name={ICONS[r.name]} size={24} color={focused ? '#fff' : 'rgba(255,255,255,0.6)'} />
      </Pressable>
    );
  };

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) }]}>
      <View style={styles.bar}>
        {routes.slice(0, half).map(tab)}
        <Pressable onPress={() => router.push(`/book/${SHOP.slug}`)} style={styles.center}>
          {logoUrl ? (
            <Image source={{ uri: logoUrl }} style={styles.logo} contentFit="cover" />
          ) : (
            <Text style={styles.logoText}>{SHOP.name.slice(0, 2)}</Text>
          )}
        </Pressable>
        {routes.slice(half).map(tab)}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16 },
  bar: {
    height: 72, borderRadius: 36, backgroundColor: '#1C1C1E', flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-around', paddingHorizontal: 10,
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 12,
  },
  tab: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: 'rgba(255,255,255,0.12)' },
  center: {
    width: 68, height: 68, borderRadius: 34, marginTop: -18, backgroundColor: colors.accent,
    borderWidth: 4, borderColor: '#1C1C1E', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  logo: { width: '100%', height: '100%' },
  logoText: { color: '#fff', fontSize: 22, fontWeight: '900' },
}));
