-- 015: לקוח שנכנס מטלפון חדש — נכנס מיד, בלי אישור של בעל העסק
-- (הבקשה מאושרת אוטומטית, ולא נשלחת הודעה לבעל העסק)

create or replace function public.request_device_login(p_slug text, p_name text, p_phone text, p_key text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_shop uuid;
  v_user uuid;
  v_key text := phone_key(p_phone);
begin
  if length(coalesce(p_key, '')) < 20 then raise exception 'BAD_KEY'; end if;
  if v_key !~ '^0\d{8,9}$' then raise exception 'BAD_PHONE'; end if;
  select id into v_shop from shops where slug = lower(p_slug);
  if v_shop is null then raise exception 'NOT_ALLOWED'; end if;
  select id into v_user from auth.users where email = v_key || '@phone.invalid';
  if v_user is null then raise exception 'NOT_ALLOWED'; end if;
  if (select count(*) from device_requests where user_id = v_user and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'TOO_MANY';
  end if;
  -- המכשיר החדש יכול להיכנס מיד
  update auth.users set encrypted_password = crypt(p_key, gen_salt('bf')), updated_at = now() where id = v_user;
  update appointments set customer_id = v_user
   where shop_id = v_shop and customer_id is null and kind = 'booking' and phone_key(customer_phone) = v_key;
  -- נשמר רק לספירת ניסיונות (הגבלה של 5 בשעה)
  insert into device_requests (shop_id, user_id, name, phone, pass_hash, status)
  values (v_shop, v_user, left(trim(coalesce(nullif(p_name, ''), 'לקוח')), 60), v_key, '-', 'approved');
end;
$$;
revoke all on function public.request_device_login(text, text, text, text) from public;
grant execute on function public.request_device_login(text, text, text, text) to anon, authenticated;

-- בלי הודעה לבעל העסק. בקשות ישנות שממתינות נסגרות (הלקוח פשוט ייכנס שוב)
drop trigger if exists device_request_push on public.device_requests;
update public.device_requests set status = 'rejected' where status = 'pending';
