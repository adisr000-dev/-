-- =========================================================
-- 027: שולח ה-SMS של Torim (להריץ אחרי 026). אפשר להריץ כמה פעמים — לא מזיק.
-- 019 לא מאשרים לשלוח בשם "Torim" עד שהשם נרשם אצלם (שגיאה 515 Unverified source).
-- עכשיו אפשר לקבוע בדף הניהול הראשי מספר טלפון מאושר ב-019, ומשם ייצאו:
--   קודי האימות בפתיחת עסק, התראות למנהל, והודעות של עסקים שעוד לא אימתו מספר משלהם.
-- כל עוד לא נקבע מספר — יוצא בשם "Torim" (עובד רק אחרי ש-019 מאשרים את השם).
-- =========================================================

alter table public.platform_settings add column if not exists sms_source text;

create or replace function public.platform_sms_source() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(il_mobile((select sms_source from platform_settings where id = 1)), 'Torim')
$$;
revoke all on function public.platform_sms_source() from public, anon, authenticated;

-- מנהל הפלטפורמה קובע / מוחק (ריק = "Torim") את מספר השולח
create or replace function public.platform_set_sms_source(p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if nullif(trim(coalesce(p_phone, '')), '') is not null and il_mobile(p_phone) is null then raise exception 'BAD_PHONE'; end if;
  update platform_settings set sms_source = il_mobile(p_phone) where id = 1;
end;
$$;
revoke all on function public.platform_set_sms_source(text) from public, anon;
grant execute on function public.platform_set_sms_source(text) to authenticated;

create or replace function public.platform_get_sms_source() returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  return (select sms_source from platform_settings where id = 1);
end;
$$;
revoke all on function public.platform_get_sms_source() from public, anon;
grant execute on function public.platform_get_sms_source() to authenticated;

create or replace function public.signup_send_code(p_phone text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_phone text := il_mobile(p_phone);
  v_user text := sms019_secret('sms019_user');
  v_today date := (now() at time zone 'Asia/Jerusalem')::date;
  r signup_codes%rowtype;
  v_ip text := signup_client_ip();
  v_code text;
begin
  if v_phone is null then raise exception 'BAD_PHONE'; end if;
  if v_user is null then raise exception 'SMS_NOT_READY'; end if;
  if exists (select 1 from shops where signup_phone = v_phone) then raise exception 'PHONE_TAKEN'; end if;
  -- הגנה על החשבון ב-019: עד 300 קודים ביום בכל המערכת, 5 ביום לכל טלפון, ודקה בין שליחה לשליחה
  if (select coalesce(sum(sent_today), 0) from signup_codes where day = v_today) >= 300 then raise exception 'TOO_MANY'; end if;
  -- עד 20 קודים ביום מאותה כתובת רשת (נגד סקריפט ששולח לטלפונים אקראיים; גבוה מספיק לרשת סלולרית משותפת)
  if v_ip <> '' then
    delete from signup_ips where day < v_today - 2;
    insert into signup_ips (ip, day, sent) values (v_ip, v_today, 0) on conflict (ip, day) do nothing;
    if (select sent from signup_ips where ip = v_ip and day = v_today) >= 20 then raise exception 'TOO_MANY'; end if;
  end if;
  select * into r from signup_codes where phone = v_phone;
  if r.phone is not null then
    if r.last_sent > now() - interval '60 seconds' then raise exception 'WAIT_MINUTE'; end if;
    if r.day = v_today and r.sent_today >= 5 then raise exception 'TOO_MANY'; end if;
  end if;
  v_code := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  insert into signup_codes (phone, code_hash, expires_at, attempts, sent_today, day, last_sent)
  values (v_phone, crypt(v_code, gen_salt('bf')), now() + interval '60 minutes', 0, 1, v_today, now())
  on conflict (phone) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0,
    sent_today = case when signup_codes.day = v_today then signup_codes.sent_today + 1 else 1 end,
    day = v_today, last_sent = now();
  if v_ip <> '' then update signup_ips set sent = sent + 1 where ip = v_ip and day = v_today; end if;
  perform sms019_call(jsonb_build_object('sms', jsonb_build_object(
    'user', jsonb_build_object('username', v_user),
    'source', platform_sms_source(),
    'destinations', jsonb_build_object('phone', jsonb_build_array(jsonb_build_object('_', v_phone))),
    'message', 'קוד האימות שלך ב-Torim: ' || v_code)));
end;
$$;
revoke all on function public.signup_send_code(text) from public;
grant execute on function public.signup_send_code(text) to anon, authenticated;

create or replace function public.send_sms(p_shop uuid, p_phone text, p_body text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  s shops%rowtype;
  v_phone text := il_mobile(p_phone);
  v_user text := sms019_secret('sms019_user');
  v_src text;
  v_msg text;
  v_seg int;
  v_req bigint;
  v_quota int;
  v_from_extra int := 0;
begin
  select * into s from shops where id = p_shop for update;
  if s.id is null or not s.notify_sms or v_phone is null or v_user is null
     or length(trim(coalesce(p_body, ''))) = 0 then return false; end if;
  if shop_billing_state(s) = 'locked' then return false; end if;
  v_src := case when s.sms_sender_ok and il_mobile(s.sms_sender) is not null then il_mobile(s.sms_sender) else platform_sms_source() end;
  -- כשלא יוצא מהמספר של העסק עצמו — מוסיפים את שם העסק כדי שהלקוח יידע ממי זה
  v_msg := case when v_src is distinct from il_mobile(s.sms_sender) or not s.sms_sender_ok then s.name || ': ' || trim(p_body) else trim(p_body) end;
  v_msg := left(v_msg, 600);
  v_seg := sms_segments(v_msg);
  v_quota := case when s.plan is null then s.sms_quota else plan_sms(s.plan) end;
  if v_quota is not null and sms_used(p_shop) + v_seg > v_quota then
    -- המכסה החודשית נגמרה: משתמשים בחבילת תוספת, ואם אין — לא שולחים (התזכורת תצא בפוש)
    if s.sms_extra < v_seg then return false; end if;
    v_from_extra := v_seg;
  end if;
  v_req := sms019_call(jsonb_build_object('sms', jsonb_build_object(
    'user', jsonb_build_object('username', v_user),
    'source', v_src,
    'destinations', jsonb_build_object('phone', jsonb_build_array(jsonb_build_object('_', v_phone))),
    'message', v_msg)));
  if v_req is null then return false; end if;
  insert into sms_log (shop_id, phone, body, segments, request_id) values (p_shop, v_phone, v_msg, v_seg, v_req);
  if v_from_extra > 0 then update shops set sms_extra = sms_extra - v_from_extra where id = p_shop; end if;
  return true;
end;
$$;
revoke all on function public.send_sms(uuid, text, text) from public, anon, authenticated;

create or replace function public.platform_alert(p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_phone text := il_mobile((select sms_alert_phone from platform_settings where id = 1));
  v_user text := sms019_secret('sms019_user');
begin
  if v_phone is not null and v_user is not null then
    perform sms019_call(jsonb_build_object('sms', jsonb_build_object(
      'user', jsonb_build_object('username', v_user),
      'source', platform_sms_source(),
      'destinations', jsonb_build_object('phone', jsonb_build_array(jsonb_build_object('_', v_phone))),
      'message', 'Torim: ' || p_body)));
  end if;
  perform send_push(array(select distinct t.token from push_tokens t join platform_admins a on a.user_id = t.user_id), p_title, p_body);
end;
$$;
revoke all on function public.platform_alert(text, text) from public, anon, authenticated;
