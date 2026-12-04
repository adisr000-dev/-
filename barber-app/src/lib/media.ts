import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';

function base64ToBytes(b64: string): Uint8Array {
  const bin = globalThis.atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * בוחרים תמונה מהגלריה של הטלפון ומעלים לתיקייה של המספרה.
 * מחזיר כתובת ציבורית, או null אם המשתמש ביטל.
 */
export async function pickAndUpload(shopId: string, folder: string, aspect?: [number, number]): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: 'images',
    allowsEditing: Boolean(aspect),
    aspect,
    quality: 0.7,
    base64: true,
  });
  if (res.canceled || !res.assets[0]?.base64) return null;
  const asset = res.assets[0];
  const ext = asset.mimeType === 'image/png' ? 'png' : 'jpg';
  const path = `${shopId}/${folder}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from('shop-media')
    .upload(path, base64ToBytes(asset.base64!), { contentType: asset.mimeType ?? 'image/jpeg', upsert: false });
  if (error) throw error;
  return supabase.storage.from('shop-media').getPublicUrl(path).data.publicUrl;
}
