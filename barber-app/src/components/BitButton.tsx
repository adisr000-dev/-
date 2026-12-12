import { Image, Linking, Pressable, StyleSheet } from 'react-native';
import { Text } from './T';

// כפתור תשלום בביט עם הלוגו של ביט
export function BitButton({ url, amount }: { url: string; amount: number }) {
  return (
    <Pressable onPress={() => Linking.openURL(url)} style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}
      accessibilityRole="button" accessibilityLabel={`לתשלום בביט ${amount} שקלים`}>
      <Image source={require('../../assets/bit.png')} style={styles.logo} />
      <Text style={styles.text}>{`לתשלום ₪${amount}`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12,
    backgroundColor: '#00363D', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 16, minHeight: 56,
  },
  logo: { width: 38, height: 38, borderRadius: 9 },
  text: { color: '#3CEEF6', fontSize: 18, fontWeight: '800' },
});
