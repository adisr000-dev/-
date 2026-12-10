-- 022: בעל העסק יכול לייבא לקוחות לעסק שלו (מקובץ אנשי קשר / Excel)
-- עד עכשיו רק מנהל הפלטפורמה יכול היה. הפונקציה עצמה לא משתנה, רק ההרשאה.
do $$
declare v_src text;
begin
  select pg_get_functiondef('public.platform_import(uuid, jsonb, jsonb, boolean)'::regprocedure) into v_src;
  v_src := replace(v_src,
    'if not is_platform_admin() then raise exception ''NOT_ALLOWED''; end if;',
    'if not is_platform_admin() and not exists (select 1 from shops where id = p_shop_id and owner_id = auth.uid()) then raise exception ''NOT_ALLOWED''; end if;');
  if position('owner_id = auth.uid()' in v_src) = 0 then raise exception 'platform_import: לא נמצאה שורת ההרשאה לעדכון'; end if;
  execute v_src;
end $$;
