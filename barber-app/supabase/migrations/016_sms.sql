-- 016: הודעות SMS ללקוחות דרך 019 SMS
--   • ללקוח שיש לו את האפליקציה — פוש (חינם). ללקוח בלי האפליקציה — SMS (אם העסק הפעיל SMS)
--   • כל עסק מקבל מכסה חודשית (ברירת מחדל 200). מנהל הפלטפורמה משנה אותה
--   • ההודעות יוצאות מהטלפון של העסק אחרי שאומת ב-019. עד אז — בשם Torim
--   • פרטי החשבון ב-019 נשמרים ב-Vault (מוצפן) ולא בקוד:
--       select vault.create_secret('<שם המשתמש ב-019>', 'sms019_user');
--       select vault.create_secret('<הטוקן מ-019>', 'sms019_token');

alter table public.shops add column if not exists sms_quota     int  not null default 200;
alter table public.shops add column if not exists sms_sender    text;               -- הטלפון שממנו יוצאות ההודעות
alter table public.shops add column if not exists sms_sender_ok boolean not null default false;
alter table public.shops add column if not exists sms_check_req bigint;             -- בקשת בדיקה אחרונה מול 019

create table if not exists public.sms_log (
  id         bigint generated always as identity primary key,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  phone      text not null,
  body       text not null,
  segments   int  not null,
  request_id bigint,
  created_at timestamptz not null default now()
);
create index if not exists sms_log_shop_month on public.sms_log (shop_id, created_at);
alter table public.sms_log enable row level security;
grant select on public.sms_log to authenticated;
drop policy if exists "sms log owner" on public.sms_log;
create policy "sms log owner" on public.sms_log for select
  using (public.is_platform_admin() or exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

-- כמה הודעות זה (עברית: 70 תווים להודעה אחת, מעבר לזה 67 לכל חלק)
create or replace function public.sms_segments(p text) returns int language sql immutable as $$
  select case when length(p) <= 70 then 1 else ceil(length(p) / 67.0)::int end
$$;

-- 05xxxxxxxx בלבד, או null אם זה לא נייד ישראלי
create or replace function public.il_mobile(p text) returns text language sql immutable as $$
  with d as (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as x)
  select case
    when x ~ '^9725\d{8}$' then '0' || substr(x, 4)
    when x ~ '^05\d{8}$'   then x
    when x ~ '^5\d{8}$'    then '0' || x
  end from d
$$;

-- כמה חלקי הודעה העסק שלח החודש (לפי שעון ישראל)
create or replace function public.sms_used(p_shop uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(segments), 0)::int from sms_log
   where shop_id = p_shop
     and created_at >= date_trunc('month', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem'
$$;
revoke all on function public.sms_used(uuid) from public, anon, authenticated;

-- למסך ההגדרות: כמה נשלח החודש ומה המכסה
create or replace function public.shop_sms_usage(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s shops%rowtype;
begin
  select * into s from shops where id = p_shop_id;
  if s.id is null or not (s.owner_id = auth.uid() or is_platform_admin()) then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object('used', sms_used(p_shop_id), 'quota', s.sms_quota,
    'sender', s.sms_sender, 'sender_ok', s.sms_sender_ok, 'ready', sms019_secret('sms019_user') is not null);
end;
$$;
revoke all on function public.shop_sms_usage(uuid) from public, anon;
grant execute on function public.shop_sms_usage(uuid) to authenticated;

create or replace function public.sms019_secret(p_name text) returns text
language sql stable security definer set search_path = public as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name limit 1
$$;
revoke all on function public.sms019_secret(text) from public, anon, authenticated;

-- בקשה ל-019. מחזיר מספר בקשה (התשובה מגיעה לטבלה net._http_response)
create or replace function public.sms019_call(p_body jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_token text := sms019_secret('sms019_token');
begin
  if v_token is null then return null; end if;
  return net.http_post(
    url     := 'https://019sms.co.il/api',
    body    := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_token));
end;
$$;
revoke all on function public.sms019_call(jsonb) from public, anon, authenticated;

-- שולח SMS ללקוח של העסק. מחזיר true אם נשלח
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
begin
  select * into s from shops where id = p_shop;
  if s.id is null or not s.notify_sms or v_phone is null or v_user is null
     or length(trim(coalesce(p_body, ''))) = 0 then return false; end if;
  v_src := case when s.sms_sender_ok and il_mobile(s.sms_sender) is not null then il_mobile(s.sms_sender) else 'Torim' end;
  -- כשיוצא בשם Torim — מוסיפים את שם העסק כדי שהלקוח יידע ממי זה
  v_msg := case when v_src = 'Torim' then s.name || ': ' || trim(p_body) else trim(p_body) end;
  v_msg := left(v_msg, 600);
  v_seg := sms_segments(v_msg);
  if sms_used(p_shop) + v_seg > s.sms_quota then return false; end if;
  v_req := sms019_call(jsonb_build_object('sms', jsonb_build_object(
    'user', jsonb_build_object('username', v_user),
    'source', v_src,
    'destinations', jsonb_build_object('phone', jsonb_build_array(jsonb_build_object('_', v_phone))),
    'message', v_msg)));
  if v_req is null then return false; end if;
  insert into sms_log (shop_id, phone, body, segments, request_id) values (p_shop, v_phone, v_msg, v_seg, v_req);
  return true;
end;
$$;
revoke all on function public.send_sms(uuid, text, text) from public, anon, authenticated;

-- הודעה ללקוח: פוש אם יש לו את האפליקציה, אחרת SMS
create or replace function public.notify_customer(p_shop uuid, p_customer uuid, p_phone text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare v_tokens text[] := customer_tokens(p_shop, p_customer, p_phone);
begin
  if array_length(v_tokens, 1) is not null then
    perform send_push(v_tokens, p_title, p_body);
  else
    perform send_sms(p_shop, p_phone, p_body);
  end if;
end;
$$;
revoke all on function public.notify_customer(uuid, uuid, text, text, text) from public, anon, authenticated;

-- ===== אימות הטלפון של העסק כשולח =====
-- שלב 1: 019 שולחים לטלפון של בעל העסק הודעה עם קישור. לוחצים עליו — והמספר מאומת
create or replace function public.sms_verify_start(p_shop_id uuid, p_phone text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_phone text := il_mobile(p_phone);
  v_user text := sms019_secret('sms019_user');
begin
  if not exists (select 1 from shops where id = p_shop_id and (owner_id = auth.uid() or is_platform_admin())) then
    raise exception 'NOT_ALLOWED'; end if;
  if v_phone is null then raise exception 'BAD_PHONE'; end if;
  if v_user is null then raise exception 'SMS_NOT_READY'; end if;
  update shops set sms_sender = v_phone, sms_sender_ok = false, sms_check_req = null where id = p_shop_id;
  perform sms019_call(jsonb_build_object('verify_phone', jsonb_build_object(
    'user', jsonb_build_object('username', v_user),
    'phone', jsonb_build_array(substr(v_phone, 2)))));
end;
$$;
revoke all on function public.sms_verify_start(uuid, text) from public, anon;
grant execute on function public.sms_verify_start(uuid, text) to authenticated;

-- שלב 2: בודקים מול 019 אם המספר כבר אומת.
-- התשובה של 019 מגיעה אחרי שנייה-שתיים, לכן קוראים לפונקציה פעמיים: הקריאה הראשונה שולחת בדיקה,
-- והשנייה קוראת את התשובה. מחזיר 'verified' / 'waiting' / 'none'
create or replace function public.sms_verify_check(p_shop_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  s shops%rowtype;
  v_user text := sms019_secret('sms019_user');
  v_body jsonb;
begin
  select * into s from shops where id = p_shop_id;
  if s.id is null or not (s.owner_id = auth.uid() or is_platform_admin()) then raise exception 'NOT_ALLOWED'; end if;
  if s.sms_sender_ok then return 'verified'; end if;
  if s.sms_sender is null or v_user is null then return 'none'; end if;

  if s.sms_check_req is not null then
    select content::jsonb into v_body from net._http_response where id = s.sms_check_req and status_code = 200;
    if v_body is not null and exists (
         select 1 from jsonb_array_elements(coalesce(v_body -> 'verified_phones', '[]')) v
          where right(regexp_replace(v ->> 'PHONE', '\D', '', 'g'), 9) = right(s.sms_sender, 9)) then
      update shops set sms_sender_ok = true, sms_check_req = null where id = p_shop_id;
      return 'verified';
    end if;
  end if;

  update shops set sms_check_req = sms019_call(jsonb_build_object('getVerifiedPhones', jsonb_build_object(
    'user', jsonb_build_object('username', v_user), 'is_subs', '1'))) where id = p_shop_id;
  return 'waiting';
end;
$$;
revoke all on function public.sms_verify_check(uuid) from public, anon;
grant execute on function public.sms_verify_check(uuid) to authenticated;

-- מנהל הפלטפורמה קובע מכסה חודשית לעסק
create or replace function public.platform_set_sms_quota(p_shop_id uuid, p_quota int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if p_quota < 0 or p_quota > 100000 then raise exception 'BAD_NAME'; end if;
  update shops set sms_quota = p_quota where id = p_shop_id;
end;
$$;
revoke all on function public.platform_set_sms_quota(uuid, int) from public, anon;
grant execute on function public.platform_set_sms_quota(uuid, int) to authenticated;

-- בעל העסק לא משנה לבד את המכסה, את האימות ואת הבקשה
-- (בלי security definer, כדי ש-current_user יהיה המשתמש האמיתי ולא בעל הפונקציה)
create or replace function public.protect_sms_columns() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not is_platform_admin() then
    new.sms_quota := old.sms_quota;
    new.sms_sender := old.sms_sender;
    new.sms_sender_ok := old.sms_sender_ok;
    new.sms_check_req := old.sms_check_req;
  end if;
  return new;
end;
$$;
drop trigger if exists shops_protect_sms on public.shops;
create trigger shops_protect_sms before update on public.shops
  for each row execute function public.protect_sms_columns();

-- ===== מעבירים את ההודעות האוטומטיות ל-notify_customer (פוש, ואם אין — SMS) =====
create or replace function public.send_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare
  a appointments%rowtype;
  s shops%rowtype;
  v_quiet boolean := quiet_now();
begin
  for a in
    select ap.* from appointments ap join shops sh on sh.id = ap.shop_id
     where ap.status = 'booked' and ap.kind = 'booking' and not ap.reminded_day
       and ap.starts_at > now() + interval '2 hours' and ap.starts_at <= now() + interval '24 hours'
       and coalesce(sh.features ->> 'reminders', '') <> 'false'
       and not (v_quiet and sh.no_shabbat_msgs)
  loop
    select * into s from shops where id = a.shop_id;
    update appointments set reminded_day = true where id = a.id;
    if a.created_at <= a.starts_at - interval '6 hours' then
      perform notify_customer(a.shop_id, a.customer_id, a.customer_phone,
        'תזכורת לתור ב' || s.name, fill_msg(s.msg_day, a, s.name));
    end if;
  end loop;

  for a in
    select ap.* from appointments ap join shops sh on sh.id = ap.shop_id
     where ap.status = 'booked' and ap.kind = 'booking' and not ap.reminded_hour
       and ap.starts_at > now() and ap.starts_at <= now() + interval '60 minutes'
       and coalesce(sh.features ->> 'reminders', '') <> 'false'
       and not (v_quiet and sh.no_shabbat_msgs)
  loop
    select * into s from shops where id = a.shop_id;
    update appointments set reminded_hour = true where id = a.id;
    if a.created_at <= a.starts_at - interval '90 minutes' then
      perform notify_customer(a.shop_id, a.customer_id, a.customer_phone,
        'התור שלך בעוד שעה ⏰', fill_msg(s.msg_hour, a, s.name));
    end if;
  end loop;
end;
$$;
revoke all on function public.send_reminders() from public, anon, authenticated;

create or replace function public.on_owner_change_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
begin
  if new.kind <> 'booking' then return new; end if;
  if coalesce(current_setting('torim.silent', true), '') = '1' then return new; end if;
  select owner_id into v_owner from shops where id = new.shop_id;
  if auth.uid() is null or auth.uid() is distinct from v_owner then return new; end if;
  if tg_op = 'UPDATE' then
    if exists (select 1 from reschedule_requests q where q.appointment_id = new.id and q.status = 'pending'
                and q.new_starts_at = new.starts_at) then return new; end if;
  end if;
  if new.starts_at < now() and tg_op = 'INSERT' then return new; end if;

  if tg_op = 'INSERT' and new.status = 'booked' then
    perform notify_customer(new.shop_id, new.customer_id, new.customer_phone, 'נקבע לך תור ✓',
      'נקבע לך תור: ' || new.service_name || ' ' || il_day(new.starts_at) || ' בשעה ' || il_time(new.starts_at) || ' אצל ' || new.staff_name);
  elsif tg_op = 'UPDATE' and old.status = 'booked' and new.status = 'cancelled' and old.starts_at > now() then
    perform notify_customer(new.shop_id, new.customer_id, new.customer_phone, 'התור שלך בוטל',
      'התור ' || il_day(old.starts_at) || ' בשעה ' || il_time(old.starts_at) || ' בוטל.');
  elsif tg_op = 'UPDATE' and new.status = 'booked'
        and (new.starts_at is distinct from old.starts_at or new.staff_id is distinct from old.staff_id) then
    perform notify_customer(new.shop_id, new.customer_id, new.customer_phone, 'התור שלך עודכן',
      'התור שלך עודכן: ' || il_day(new.starts_at) || ' בשעה ' || il_time(new.starts_at) || ' אצל ' || new.staff_name);
  end if;
  return new;
end;
$$;

-- הודעה אישית מבעל העסק ללקוח: פוש, ואם אין לו את האפליקציה — SMS.
-- מחזיר 1 = פוש, 2 = SMS, 0 = לא נשלח
create or replace function public.send_customer_message(p_shop_id uuid, p_key text, p_title text, p_body text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_tokens text[];
  v_phone text;
begin
  if not exists (select 1 from shops where id = p_shop_id and owner_id = auth.uid()) then raise exception 'NOT_ALLOWED'; end if;
  if length(trim(coalesce(p_body, ''))) < 1 then raise exception 'BAD_NAME'; end if;
  select array(select t.token from push_tokens t join shop_customers c on c.user_id = t.user_id and c.shop_id = t.shop_id
                where c.shop_id = p_shop_id and c.phone_key = p_key) into v_tokens;
  if array_length(v_tokens, 1) is not null then
    perform send_push(v_tokens, coalesce(nullif(trim(p_title), ''), (select name from shops where id = p_shop_id)), trim(p_body));
    return 1;
  end if;
  select phone into v_phone from shop_customers where shop_id = p_shop_id and phone_key = p_key;
  if send_sms(p_shop_id, v_phone, p_body) then return 2; end if;
  return 0;
end;
$$;
revoke all on function public.send_customer_message(uuid, text, text, text) from public, anon;
grant execute on function public.send_customer_message(uuid, text, text, text) to authenticated;

-- דף הניהול הראשי: גם נתוני SMS לכל עסק
drop function if exists public.platform_shops();
create or replace function public.platform_shops()
returns table (id uuid, name text, slug text, owner_username text, logo_url text,
               primary_color text, accent_color text, background_color text,
               features jsonb, bit_url text, created_at timestamptz, customers bigint, upcoming bigint,
               notify_sms boolean, sms_quota int, sms_used int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  return query
    select s.id, s.name, s.slug, split_part(u.email, '@', 1), s.logo_url,
           s.primary_color, s.accent_color, s.background_color, s.features, s.bit_url, s.created_at,
           (select count(*) from shop_customers c where c.shop_id = s.id),
           (select count(*) from appointments a where a.shop_id = s.id and a.status = 'booked' and a.kind = 'booking' and a.starts_at > now()),
           s.notify_sms, s.sms_quota, sms_used(s.id)
      from shops s left join auth.users u on u.id = s.owner_id
     order by s.created_at;
end;
$$;
revoke all on function public.platform_shops() from public;
grant execute on function public.platform_shops() to authenticated;
