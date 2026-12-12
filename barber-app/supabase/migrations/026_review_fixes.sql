-- =========================================================
-- 026: תיקונים אחרי בדיקה (להריץ אחרי 025). אפשר להריץ כמה פעמים — לא מזיק.
--   • קוד אימות: ניסיונות שגויים נספרים באמת (קודם הם התבטלו), קוד אקראי מאובטח, תוקף שעה
--   • הגבלה של 20 קודים ביום לכל כתובת רשת
--   • פתיחת עסק שנקטעה: אפשר להשלים עד 24 שעות
--   • עסק שהמנוי שלו חסום: גם הזזת תור ע"י לקוח נחסמת; ייבוא של מנהל הפלטפורמה לא נחסם
--   • הארכת ניסיון ע"י מנהל הפלטפורמה מאפסת את התזכורות; חבילת SMS לעסק שנמחק לא נתקעת
-- =========================================================

create table if not exists public.signup_ips (
  ip   text not null,
  day  date not null,
  sent int  not null default 0,
  primary key (ip, day)
);
alter table public.signup_ips enable row level security;
revoke all on public.signup_ips from anon, authenticated;

-- כתובת הרשת של מי שקורא לפונקציה (מהכותרות ש-Supabase מעביר), או ריק
create or replace function public.signup_client_ip() returns text
language plpgsql stable set search_path = public as $$
declare h json;
begin
  begin h := current_setting('request.headers', true)::json; exception when others then return ''; end;
  if h is null then return ''; end if;
  -- רק כותרות שהשרת של Supabase / Cloudflare קובע (X-Forwarded-For הראשון — הלקוח יכול לזייף)
  return left(coalesce(nullif(h->>'cf-connecting-ip', ''), nullif(h->>'x-real-ip', ''), ''), 64);
end;
$$;
revoke all on function public.signup_client_ip() from public, anon, authenticated;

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
    'source', 'Torim',
    'destinations', jsonb_build_object('phone', jsonb_build_array(jsonb_build_object('_', v_phone))),
    'message', 'קוד האימות שלך ב-Torim: ' || v_code)));
end;
$$;
revoke all on function public.signup_send_code(text) from public;
grant execute on function public.signup_send_code(text) to anon, authenticated;

-- signup_check מחזיר עכשיו טקסט: 'WRONG_CODE' כשהקוד שגוי (בלי שגיאה, כדי שהניסיון ייספר), אחרת ריק
drop function if exists public.signup_check(text, text, text, text);
create or replace function public.signup_check(p_phone text, p_code text, p_name text, p_username text) returns text
language plpgsql security definer set search_path = public as $$
declare v_user text := lower(trim(coalesce(p_username, '')));
begin
  if not signup_code_ok(p_phone, p_code) then return 'WRONG_CODE'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(trim(p_name)) > 60 then raise exception 'BAD_NAME'; end if;
  if exists (select 1 from shops where shop_key(name) = shop_key(p_name)) then raise exception 'NAME_TAKEN'; end if;
  if v_user = '' then return null; end if;  -- שלב ראשון: רק הקוד ושם העסק
  if v_user !~ '^[a-z][a-z0-9-]{2,29}$' then raise exception 'BAD_NEW_USERNAME'; end if;
  -- משתמש שכבר נוצר בניסיון קודם של אותו אדם (ומחובר עכשיו) — לא נחשב תפוס
  if exists (select 1 from shops where slug = v_user or shop_key(name) = shop_key(v_user))
     or exists (select 1 from auth.users where split_part(email, '@', 1) = v_user and id is distinct from auth.uid()) then
    raise exception 'USERNAME_TAKEN'; end if;
  return null;
end;
$$;
revoke all on function public.signup_check(text, text, text, text) from public;
grant execute on function public.signup_check(text, text, text, text) to anon, authenticated;

-- self_create_shop מחזיר ריק כשהקוד שגוי (בלי שגיאה, כדי שהניסיון ייספר)
create or replace function public.self_create_shop(
  p_phone text, p_code text, p_name text, p_kind text,
  p_primary text, p_accent text, p_background text, p_services jsonb, p_hours jsonb,
  p_address text default null, p_about text default null, p_instagram text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_user text;
  v_phone text := il_mobile(p_phone);
  v_id uuid;
  x jsonb;
  n int := 0;
begin
  if v_uid is null then raise exception 'NOT_ALLOWED'; end if;
  select email into v_email from auth.users where id = v_uid and created_at > now() - interval '24 hours';
  if v_email is null or v_email !~ '@torim\.app$' then raise exception 'NOT_ALLOWED'; end if;
  if exists (select 1 from shops where owner_id = v_uid) then raise exception 'NOT_ALLOWED'; end if;
  v_user := split_part(v_email, '@', 1);
  if v_phone is null then raise exception 'BAD_PHONE'; end if;
  if exists (select 1 from shops where signup_phone = v_phone) then raise exception 'PHONE_TAKEN'; end if;
  if not signup_code_ok(v_phone, p_code) then return null; end if;  -- בלי raise: כך נשמר מונה הניסיונות השגויים
  if length(trim(coalesce(p_name, ''))) < 2 or length(trim(p_name)) > 60 then raise exception 'BAD_NAME'; end if;
  if exists (select 1 from shops where shop_key(name) = shop_key(p_name)) then raise exception 'NAME_TAKEN'; end if;
  if v_user !~ '^[a-z][a-z0-9-]{2,29}$' or exists (select 1 from shops where slug = v_user or shop_key(name) = shop_key(v_user)) then raise exception 'USERNAME_TAKEN'; end if;

  update profiles set role = 'barber', phone = coalesce(phone, v_phone) where id = v_uid;
  insert into shops (owner_id, name, slug, phone, business_kind, primary_color, accent_color, background_color,
                     plan, trial_ends_at, signup_phone, sms_sender, address, about, instagram)
  values (v_uid, trim(p_name), v_user, v_phone, left(nullif(trim(coalesce(p_kind, '')), ''), 40),
          case when p_primary ~* '^#[0-9a-f]{6}$' then p_primary end,
          case when p_accent ~* '^#[0-9a-f]{6}$' then p_accent end,
          case when p_background ~* '^#[0-9a-f]{6}$' then p_background end,
          'trial', now() + interval '30 days', v_phone, v_phone,
          left(nullif(trim(coalesce(p_address, '')), ''), 120), left(nullif(trim(coalesce(p_about, '')), ''), 500),
          case when lower(trim(coalesce(p_instagram, ''))) ~ '^[a-z0-9._]{1,30}$' then lower(trim(p_instagram)) end)
  returning id into v_id;

  -- שירותים מהתבנית במקום ברירת המחדל של מספרה
  if jsonb_typeof(p_services) = 'array' and jsonb_array_length(p_services) > 0 then
    delete from services where shop_id = v_id;
    for x in select * from jsonb_array_elements(p_services) loop
      n := n + 1;
      exit when n > 30;
      if length(trim(coalesce(x->>'name', ''))) between 1 and 60
         and (x->>'duration') ~ '^\d+$' and (x->>'duration')::int between 5 and 480 then
        insert into services (shop_id, name, duration_min, price)
        values (v_id, trim(x->>'name'), (x->>'duration')::int,
                case when (x->>'price') ~ '^\d+(\.\d+)?$' then least((x->>'price')::numeric, 99999) else 0 end);
      end if;
    end loop;
  end if;
  -- שעות פתיחה מהתבנית
  if jsonb_typeof(p_hours) = 'array' then
    for x in select * from jsonb_array_elements(p_hours) loop
      if (x->>'weekday') ~ '^[0-6]$' and (x->>'start') ~ '^\d\d:\d\d$' and (x->>'end') ~ '^\d\d:\d\d$'
         and (x->>'end')::time > (x->>'start')::time then
        update working_hours set is_open = coalesce((x->>'open')::boolean, true),
               open_time = (x->>'start')::time, close_time = (x->>'end')::time
         where shop_id = v_id and weekday = (x->>'weekday')::int;
      end if;
    end loop;
  end if;
  delete from signup_codes where phone = v_phone;
  return v_id;
end;
$$;
revoke all on function public.self_create_shop(text, text, text, text, text, text, text, jsonb, jsonb, text, text, text) from public, anon;
grant execute on function public.self_create_shop(text, text, text, text, text, text, text, jsonb, jsonb, text, text, text) to authenticated;

-- מנוי חסום: גם הזזת תור חסומה ללקוחות. במצב "שקט" (ייבוא / סדרות) — לא חוסמים
create or replace function public.check_shop_active() returns trigger
language plpgsql security definer set search_path = public as $$
declare s shops%rowtype;
begin
  if new.kind <> 'booking' or coalesce(current_setting('torim.silent', true), '') = '1' then return new; end if;
  if tg_op = 'UPDATE' and new.starts_at is not distinct from old.starts_at and new.ends_at is not distinct from old.ends_at then return new; end if;
  select * into s from shops where id = new.shop_id;
  if s.owner_id = auth.uid() then return new; end if;
  if shop_billing_state(s) = 'locked' then raise exception 'SHOP_INACTIVE'; end if;
  return new;
end;
$$;
drop trigger if exists appointments_shop_active on public.appointments;
create trigger appointments_shop_active before insert or update of starts_at, ends_at on public.appointments
  for each row execute function public.check_shop_active();

-- הארכת ניסיון מאפסת את התזכורות (7 ימים / יום / סיום)
create or replace function public.platform_set_plan(p_shop_id uuid, p_plan text, p_paid_until timestamptz, p_sms_extra int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if p_plan is not null and p_plan not in ('trial', 'basic', 'pro', 'gold') then raise exception 'NOT_ALLOWED'; end if;
  update shops set plan = p_plan, paid_until = p_paid_until, sms_extra = greatest(0, coalesce(p_sms_extra, sms_extra)),
         trial_ends_at = case when p_plan = 'trial' then coalesce(p_paid_until, trial_ends_at) else trial_ends_at end,
         -- רק כשהניסיון באמת מתארך (או עובר לניסיון) — שמירה רגילה לא שולחת שוב תזכורות
         trial_notice = case when p_plan = 'trial' and (plan is distinct from 'trial' or coalesce(p_paid_until, trial_ends_at) > trial_ends_at) then 0 else trial_notice end
   where id = p_shop_id;
  if not found then raise exception 'NOT_ALLOWED'; end if;
end;
$$;
revoke all on function public.platform_set_plan(uuid, text, timestamptz, int) from public, anon;
grant execute on function public.platform_set_plan(uuid, text, timestamptz, int) to authenticated;

-- חבילת SMS לעסק שכבר לא קיים: מדלגים (אחרת RevenueCat מנסה שוב ושוב)
create or replace function public.store_add_sms(p_shop uuid, p_event text, p_product text, p_count int)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_count is null or p_count <= 0 or p_count > 10000 then raise exception 'BAD_COUNT'; end if;
  if not exists (select 1 from shops where id = p_shop) then return false; end if;
  insert into store_events (id, shop_id, product) values (p_event, p_shop, p_product) on conflict (id) do nothing;
  if not found then return false; end if;
  update shops set sms_extra = coalesce(sms_extra, 0) + p_count where id = p_shop;
  return true;
end;
$$;
revoke all on function public.store_add_sms(uuid, text, text, int) from public, anon, authenticated;
grant execute on function public.store_add_sms(uuid, text, text, int) to service_role;
