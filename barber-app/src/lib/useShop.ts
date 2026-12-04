import { useCallback, useEffect, useState } from 'react';
import { SHOP } from './shop';
import { supabase, type GalleryImage, type Service, type Shop, type Staff, type WorkingHours } from './supabase';

// כל הנתונים של המספרה הנוכחית (לשימוש במסכי הלקוח)
export function useShopData() {
  const [shop, setShop] = useState<Shop | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [hours, setHours] = useState<WorkingHours[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const { data: s } = await supabase.from('shops').select('*').eq('slug', SHOP.slug).maybeSingle();
    if (!s) { setLoaded(true); return; }
    setShop(s as Shop);
    const [sv, hr, st, gl] = await Promise.all([
      supabase.from('services').select('*').eq('shop_id', s.id).eq('active', true).order('created_at'),
      supabase.from('working_hours').select('*').eq('shop_id', s.id).order('weekday'),
      supabase.from('staff').select('*').eq('shop_id', s.id).eq('active', true).order('sort').order('created_at'),
      supabase.from('gallery').select('*').eq('shop_id', s.id).order('created_at', { ascending: false }).limit(60),
    ]);
    setServices((sv.data as Service[]) ?? []);
    setHours((hr.data as WorkingHours[]) ?? []);
    setStaff((st.data as Staff[]) ?? []);
    setGallery((gl.data as GalleryImage[]) ?? []);
    setLoaded(true);
  }, []);

  useEffect(() => { load(); }, [load]);
  return { shop, services, hours, staff, gallery, loaded, reload: load };
}
