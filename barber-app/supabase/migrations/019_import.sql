-- 019: ייבוא לקוחות ותורים מאפליקציה אחרת (רק מנהל הפלטפורמה)
--   • לקוחות: שם + טלפון (+ הערה). לקוח שכבר קיים (לפי טלפון) לא נוצר פעמיים
--   • תורים: תאריך, שעה, שם, טלפון, שירות, איש צוות, דקות. בלי הודעות ללקוחות בזמן הייבוא
--   • לקוח מיובא שנכנס לאפליקציה בפעם הראשונה עם אותו טלפון — רואה את התורים שלו

-- לקוח שנכנס לאפליקציה: נרשם במאגר של העסק, והתורים שנקבעו לטלפון שלו (בלי חשבון) עוברים אליו
create or replace function public.register_shop_customer(p_shop_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name  text;
  v_phone text;
  v_email text;
begin
  if auth.uid() is null then return; end if;
  if exists (select 1 from shops where id = p_shop_id and owner_id = auth.uid()) then return; end if;
  select p.full_name, p.phone into v_name, v_phone from profiles p where p.id = auth.uid() and p.role = 'customer';
  if not found then return; end if;
  select email into v_email from auth.users where id = auth.uid();
  if coalesce(v_phone, '') = '' and v_email like '%@phone.invalid' then v_phone := split_part(v_email, '@', 1); end if;
  if phone_key(v_phone) = '' then return; end if;
  insert into shop_customers (shop_id, phone_key, name, phone, user_id)
  values (p_shop_id, phone_key(v_phone), coalesce(v_name, ''), v_phone, auth.uid())
  on conflict (shop_id, phone_key) do update
    set user_id = coalesce(shop_customers.user_id, excluded.user_id),
        name = case when shop_customers.name = '' then excluded.name else shop_customers.name end;
  update appointments set customer_id = auth.uid()
   where shop_id = p_shop_id and customer_id is null and kind = 'booking' and phone_key(customer_phone) = phone_key(v_phone);
end;
$$;
revoke all on function public.register_shop_customer(uuid) from public;
grant execute on function public.register_shop_customer(uuid) to authenticated;

-- בדיקת חג: בייבוא (torim.silent) מדלגים — התורים כבר נקבעו באפליקציה הקודמת
create or replace function public.check_holiday_booking() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s shops%rowtype;
  h holidays%rowtype;
  v_day date := (new.starts_at at time zone 'Asia/Jerusalem')::date;
begin
  if new.kind <> 'booking' or new.status <> 'booked' then return new; end if;
  if tg_op = 'UPDATE' and new.starts_at = old.starts_at then return new; end if;
  if coalesce(current_setting('torim.silent', true), '') = '1' then return new; end if;
  select * into s from shops where id = new.shop_id;
  if auth.uid() is not null and auth.uid() = s.owner_id then return new; end if;
  select * into h from holidays where day = v_day;
  if not found then return new; end if;
  if h.kind = 'yomtov' and s.close_on_holidays then raise exception 'OUTSIDE_HOURS'; end if;
  if h.kind = 'erev' and s.erev_close is not null
     and (new.ends_at at time zone 'Asia/Jerusalem')::time > s.erev_close then raise exception 'OUTSIDE_HOURS'; end if;
  return new;
end;
$$;

-- הייבוא עצמו. p_commit = false → רק בדיקה (שום דבר לא נשמר), מחזיר מה היה קורה
-- p_customers: [{"name","phone","note"}]
-- p_appointments: [{"date":"2026-12-15","time":"10:30","name","phone","service","staff","minutes"}]
create or replace function public.platform_import(p_shop_id uuid, p_customers jsonb, p_appointments jsonb, p_commit boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c jsonb;
  a jsonb;
  v_key text;
  v_phone text;
  v_name text;
  v_new int := 0;
  v_upd int := 0;
  v_appt int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_row int := 0;
  v_start timestamptz;
  v_min int;
  v_svc services%rowtype;
  v_staff staff%rowtype;
  v_existed boolean;
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if not exists (select 1 from shops where id = p_shop_id) then raise exception 'NOT_ALLOWED'; end if;
  if jsonb_array_length(coalesce(p_customers, '[]')) + jsonb_array_length(coalesce(p_appointments, '[]')) > 20000 then
    raise exception 'TOO_MANY';
  end if;
  perform set_config('torim.silent', '1', true);

  begin
    -- לקוחות
    for c in select * from jsonb_array_elements(coalesce(p_customers, '[]')) loop
      v_row := v_row + 1;
      v_phone := trim(coalesce(c ->> 'phone', ''));
      v_key := phone_key(v_phone);
      v_name := left(trim(coalesce(c ->> 'name', '')), 60);
      if v_key !~ '^0\d{8,9}$' then
        v_errors := v_errors || jsonb_build_object('list', 'לקוחות', 'row', v_row, 'name', v_name, 'reason', 'טלפון לא תקין');
        continue;
      end if;
      select true into v_existed from shop_customers where shop_id = p_shop_id and phone_key = v_key;
      insert into shop_customers (shop_id, phone_key, name, phone, note)
      values (p_shop_id, v_key, v_name, v_key, left(trim(coalesce(c ->> 'note', '')), 500))
      on conflict (shop_id, phone_key) do update
        set name = case when shop_customers.name = '' then excluded.name else shop_customers.name end,
            note = case when shop_customers.note = '' then excluded.note else shop_customers.note end;
      if coalesce(v_existed, false) then v_upd := v_upd + 1; else v_new := v_new + 1; end if;
      v_existed := null;
    end loop;

    -- תורים
    v_row := 0;
    for a in select * from jsonb_array_elements(coalesce(p_appointments, '[]')) loop
      v_row := v_row + 1;
      v_name := left(trim(coalesce(a ->> 'name', '')), 60);
      v_phone := phone_key(trim(coalesce(a ->> 'phone', '')));
      -- אין טלפון → לפי השם ברשימת הלקוחות (רק אם יש בדיוק אחד בשם הזה)
      if v_phone !~ '^0\d{8,9}$' then
        select min(phone_key) into v_phone from shop_customers
         where shop_id = p_shop_id and trim(name) = v_name
        having count(*) = 1;
      end if;
      if v_phone is null or v_phone !~ '^0\d{8,9}$' then
        v_errors := v_errors || jsonb_build_object('list', 'תורים', 'row', v_row, 'name', v_name, 'reason', 'אין טלפון ללקוח');
        continue;
      end if;
      if char_length(v_name) < 2 then
        select name into v_name from shop_customers where shop_id = p_shop_id and phone_key = v_phone;
        if char_length(coalesce(v_name, '')) < 2 then v_name := 'לקוח'; end if;
      end if;
      begin
        v_start := ((a ->> 'date') || ' ' || coalesce(nullif(a ->> 'time', ''), 'x'))::timestamp at time zone 'Asia/Jerusalem';
      exception when others then
        v_errors := v_errors || jsonb_build_object('list', 'תורים', 'row', v_row, 'name', v_name, 'reason', 'תאריך או שעה לא תקינים');
        continue;
      end;
      -- שירות לפי שם (אם לא נמצא — שומרים את השם כמו שהוא)
      v_svc := null;
      select * into v_svc from services where shop_id = p_shop_id and trim(name) = trim(coalesce(a ->> 'service', '')) order by active desc limit 1;
      v_min := coalesce(nullif(regexp_replace(coalesce(a ->> 'minutes', ''), '\D', '', 'g'), '')::int, v_svc.duration_min, 30);
      if v_min < 5 or v_min > 480 then v_min := 30; end if;
      -- איש צוות לפי שם, אחרת הראשון ברשימה
      v_staff := null;
      select * into v_staff from staff where shop_id = p_shop_id and trim(name) = trim(coalesce(a ->> 'staff', '')) limit 1;
      if v_staff.id is null then
        select * into v_staff from staff where shop_id = p_shop_id order by active desc, sort, created_at limit 1;
      end if;
      if v_staff.id is null then
        v_errors := v_errors || jsonb_build_object('list', 'תורים', 'row', v_row, 'name', v_name, 'reason', 'אין צוות בעסק');
        continue;
      end if;
      -- אותו תור כבר קיים (ייבוא כפול) — מדלגים בשקט
      if exists (select 1 from appointments where shop_id = p_shop_id and staff_id = v_staff.id and starts_at = v_start
                  and status = 'booked' and phone_key(customer_phone) = v_phone) then
        continue;
      end if;
      begin
        insert into appointments (shop_id, service_id, service_name, staff_id, staff_name, customer_id,
                                  customer_name, customer_phone, starts_at, ends_at, reminded_day, reminded_hour)
        values (p_shop_id, v_svc.id, coalesce(v_svc.name, nullif(left(trim(coalesce(a ->> 'service', '')), 60), ''), 'תור'),
                v_staff.id, v_staff.name,
                (select user_id from shop_customers where shop_id = p_shop_id and phone_key = v_phone),
                v_name, v_phone, v_start, v_start + make_interval(mins => v_min),
                v_start < now() + interval '1 day', v_start < now() + interval '1 hour');
        v_appt := v_appt + 1;
      exception when exclusion_violation then
        v_errors := v_errors || jsonb_build_object('list', 'תורים', 'row', v_row, 'name', v_name, 'reason', 'חופף לתור אחר באותה שעה');
      when others then
        v_errors := v_errors || jsonb_build_object('list', 'תורים', 'row', v_row, 'name', v_name, 'reason', 'לא נשמר: ' || left(sqlerrm, 80));
      end;
    end loop;

    if not p_commit then raise exception 'DRY_RUN'; end if;
  exception when raise_exception then
    if sqlerrm <> 'DRY_RUN' then raise; end if;
  end;

  return jsonb_build_object('customers_new', v_new, 'customers_existing', v_upd, 'appointments', v_appt,
                            'errors', v_errors, 'saved', p_commit);
end;
$$;
revoke all on function public.platform_import(uuid, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.platform_import(uuid, jsonb, jsonb, boolean) to authenticated;
