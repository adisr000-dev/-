import { Image } from 'expo-image';
import { useState } from 'react';
import { Dimensions, FlatList, Modal, Pressable, View } from 'react-native';
import { Muted, Screen } from '../../components/ui';
import { useShopData } from '../../lib/useShop';
import { colors } from '../../lib/theme';

const GAP = 4;
const SIZE = (Math.min(Dimensions.get('window').width, 600) - GAP * 4) / 3;

export default function Gallery() {
  const { gallery, loaded } = useShopData();
  const [open, setOpen] = useState<string | null>(null);

  if (loaded && gallery.length === 0) return <Screen><Muted>בקרוב יעלו לכאן תמונות של העבודות שלנו.</Muted></Screen>;

  return (
    <>
      <FlatList
        data={gallery}
        keyExtractor={(g) => g.id}
        numColumns={3}
        style={{ backgroundColor: colors.bg }}
        contentContainerStyle={{ padding: GAP, gap: GAP, paddingBottom: 130 }}
        columnWrapperStyle={{ gap: GAP }}
        renderItem={({ item }) => (
          <Pressable onPress={() => setOpen(item.url)}>
            <Image source={{ uri: item.url }} style={{ width: SIZE, height: SIZE, borderRadius: 6 }} contentFit="cover" />
          </Pressable>
        )}
      />
      <Modal visible={Boolean(open)} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }} onPress={() => setOpen(null)}>
          <View style={{ width: '100%', aspectRatio: 1 }}>
            {open ? <Image source={{ uri: open }} style={{ flex: 1 }} contentFit="contain" /> : null}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
