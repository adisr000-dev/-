-- =========================================================
-- 024: פתיחת עסק עצמאית + חודש ניסיון + מסלולים
--   • בעל עסק פותח חנות לבד מהאפליקציה/האתר, אחרי אימות הנייד בקוד SMS
--   • 30 יום ניסיון, אחר כך מסלול: בסיס / פרו / זהב
--   • לכל מסלול: מכסת SMS חודשית ומספר אנשי צוות. הודעות מעבר למכסה → פוש (בחינם)
--   • נגמר המנוי: 7 ימי חסד, ואז לקוחות לא יכולים לקבוע תורים עד שמחדשים. שום מידע לא נמחק
--   • עסקים שנפתחו ידנית (plan ריק) — ממשיכים בדיוק כמו היום, בלי מסלול ובלי חסימה
-- צריך להריץ קודם את 022 ו-023. אפשר להריץ כמה פעמים — לא מזיק.
-- =========================================================

alter table public.shops add column if not exists business_kind text;
alter table public.shops add column if not exists plan          text;        -- null = עסק ידני. 'trial' / 'basic' / 'pro' / 'gold'
alter table public.shops add column if not exists trial_ends_at timestamptz;
alter table public.shops add column if not exists paid_until    timestamptz;
alter table public.shops add column if not exists sms_extra     int not null default 0;  -- הודעות מחבילות תוספת (לא פגות)
alter table public.shops add column if not exists signup_phone  text;
alter table public.shops add column if not exists trial_notice  smallint not null default 0; -- 0 / 7 / 1 / -1: איזו תזכורת כבר נשלחה
do $$ begin
  alter table public.shops add constraint shops_plan_check check (plan is null or plan in ('trial', 'basic', 'pro', 'gold'));
exception when duplicate_object then null; end $$;
create unique index if not exists shops_signup_phone_key on public.shops (signup_phone) where signup_phone is not null;

-- ---------- המסלולים (מקום אחד לשנות מספרים) ----------
create or replace function public.plan_sms(p_plan text) returns int language sql immutable as $$
  select case p_plan when 'trial' then 50 when 'basic' then 200 when 'pro' then 500 when 'gold' then 1000 else null end
$$;
create or replace function public.plan_staff(p_plan text) returns int language sql immutable as $$
  select case p_plan when 'basic' then 1 when 'pro' then 5 else null end   -- null = ללא הגבלה
$$;

-- מצב המנוי: manual (עסק ידני) / active / trial / grace (7 ימי חסד) / locked
create or replace function public.shop_billing_state(s public.shops) returns text
language sql stable as $$
  select case
    when s.plan is null then 'manual'
    when s.plan <> 'trial' and s.paid_until > now() then 'active'
    when s.plan = 'trial' and s.trial_ends_at > now() then 'trial'
    when greatest(coalesce(s.paid_until, '-infinity'), coalesce(s.trial_ends_at, '-infinity')) + interval '7 days' > now() then 'grace'
    else 'locked'
  end
$$;

create or replace function public.shop_billing(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s shops%rowtype;
begin
  select * into s from shops where id = p_shop_id;
  if s.id is null or not (s.owner_id = auth.uid() or is_platform_admin()) then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object(
    'state', shop_billing_state(s), 'plan', s.plan, 'trial_ends_at', s.trial_ends_at, 'paid_until', s.paid_until,
    'sms_quota', case when s.plan is null then s.sms_quota else plan_sms(s.plan) end,
    'sms_used', sms_used(s.id), 'sms_extra', s.sms_extra, 'staff_limit', plan_staff(s.plan),
    'staff', (select count(*) from staff t where t.shop_id = s.id and t.active));
end;
$$;
revoke all on function public.shop_billing(uuid) from public, anon;
grant execute on function public.shop_billing(uuid) to authenticated;

-- בעל העסק לא יכול לשנות לעצמו מסלול/תוקף/הודעות (עדכון ישיר לטבלה)
-- (בלי security definer: current_user צריך להיות התפקיד של מי שמעדכן, לא בעל הפונקציה)
create or replace function public.protect_plan_columns() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not is_platform_admin() then
    new.plan := old.plan; new.trial_ends_at := old.trial_ends_at; new.paid_until := old.paid_until;
    new.sms_extra := old.sms_extra; new.signup_phone := old.signup_phone; new.trial_notice := old.trial_notice;
    new.business_kind := old.business_kind;
  end if;
  return new;
end;
$$;
drop trigger if exists shops_protect_plan on public.shops;
create trigger shops_protect_plan before update on public.shops
  for each row execute function public.protect_plan_columns();

-- ---------- SMS: מכסה לפי מסלול, ואחריה חבילות תוספת ----------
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
  v_src := case when s.sms_sender_ok and il_mobile(s.sms_sender) is not null then il_mobile(s.sms_sender) else 'Torim' end;
  -- כשיוצא בשם Torim — מוסיפים את שם העסק כדי שהלקוח יידע ממי זה
  v_msg := case when v_src = 'Torim' then s.name || ': ' || trim(p_body) else trim(p_body) end;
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

-- ---------- מנוי שנגמר: לקוחות לא קובעים תורים (בעל העסק כן) ----------
create or replace function public.check_shop_active() returns trigger
language plpgsql security definer set search_path = public as $$
declare s shops%rowtype;
begin
  if new.kind <> 'booking' or current_setting('torim.silent', true) = 'on' then return new; end if;
  select * into s from shops where id = new.shop_id;
  if s.owner_id = auth.uid() then return new; end if;
  if shop_billing_state(s) = 'locked' then raise exception 'SHOP_INACTIVE'; end if;
  return new;
end;
$$;
drop trigger if exists appointments_shop_active on public.appointments;
create trigger appointments_shop_active before insert on public.appointments
  for each row execute function public.check_shop_active();

-- ---------- מספר אנשי צוות לפי מסלול ----------
create or replace function public.check_staff_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare s shops%rowtype; v_limit int;
begin
  if not new.active or (tg_op = 'UPDATE' and old.active) then return new; end if;
  select * into s from shops where id = new.shop_id;
  if shop_billing_state(s) not in ('active', 'grace') then return new; end if;  -- ניסיון / ידני — בלי הגבלה
  v_limit := plan_staff(s.plan);
  if v_limit is not null and (select count(*) from staff where shop_id = new.shop_id and active and id <> new.id) >= v_limit then
    raise exception 'PLAN_STAFF_LIMIT';
  end if;
  return new;
end;
$$;
drop trigger if exists staff_plan_limit on public.staff;
create trigger staff_plan_limit before insert or update of active on public.staff
  for each row execute function public.check_staff_limit();

-- =========================================================
-- קוד אימות ב-SMS לפני פתיחת עסק
-- =========================================================
create table if not exists public.signup_codes (
  phone      text primary key,
  code_hash  text not null,
  expires_at timestamptz not null,
  attempts   int not null default 0,
  sent_today int not null default 0,
  day        date not null default (now() at time zone 'Asia/Jerusalem')::date,
  last_sent  timestamptz not null default now()
);
alter table public.signup_codes enable row level security;
revoke all on public.signup_codes from anon, authenticated;

create or replace function public.signup_send_code(p_phone text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_phone text := il_mobile(p_phone);
  v_user text := sms019_secret('sms019_user');
  v_today date := (now() at time zone 'Asia/Jerusalem')::date;
  r signup_codes%rowtype;
  v_code text;
begin
  if v_phone is null then raise exception 'BAD_PHONE'; end if;
  if v_user is null then raise exception 'SMS_NOT_READY'; end if;
  if exists (select 1 from shops where signup_phone = v_phone) then raise exception 'PHONE_TAKEN'; end if;
  -- הגנה על החשבון ב-019: עד 300 קודים ביום בכל המערכת, 5 ביום לכל טלפון, ודקה בין שליחה לשליחה
  if (select coalesce(sum(sent_today), 0) from signup_codes where day = v_today) >= 300 then raise exception 'TOO_MANY'; end if;
  select * into r from signup_codes where phone = v_phone;
  if r.phone is not null then
    if r.last_sent > now() - interval '60 seconds' then raise exception 'WAIT_MINUTE'; end if;
    if r.day = v_today and r.sent_today >= 5 then raise exception 'TOO_MANY'; end if;
  end if;
  v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  insert into signup_codes (phone, code_hash, expires_at, attempts, sent_today, day, last_sent)
  values (v_phone, crypt(v_code, gen_salt('bf')), now() + interval '10 minutes', 0, 1, v_today, now())
  on conflict (phone) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0,
    sent_today = case when signup_codes.day = v_today then signup_codes.sent_today + 1 else 1 end,
    day = v_today, last_sent = now();
  perform sms019_call(jsonb_build_object('sms', jsonb_build_object(
    'user', jsonb_build_object('username', v_user),
    'source', 'Torim',
    'destinations', jsonb_build_object('phone', jsonb_build_array(jsonb_build_object('_', v_phone))),
    'message', 'קוד האימות שלך ב-Torim: ' || v_code)));
end;
$$;
revoke all on function public.signup_send_code(text) from public;
grant execute on function public.signup_send_code(text) to anon, authenticated;

-- בודק את הקוד (בלי לסמן אותו כמשומש). 5 ניסיונות שגויים — צריך קוד חדש
create or replace function public.signup_code_ok(p_phone text, p_code text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare r signup_codes%rowtype;
begin
  select * into r from signup_codes where phone = il_mobile(p_phone) for update;
  if r.phone is null or r.expires_at < now() or r.attempts >= 5 then return false; end if;
  if r.code_hash = crypt(coalesce(p_code, ''), r.code_hash) then return true; end if;
  update signup_codes set attempts = attempts + 1 where phone = r.phone;
  return false;
end;
$$;
revoke all on function public.signup_code_ok(text, text) from public, anon, authenticated;

-- לפני שיוצרים משתמש: הקוד נכון, ושם העסק ושם המשתמש פנויים (שם משתמש ריק = בודקים רק קוד ושם עסק)
create or replace function public.signup_check(p_phone text, p_code text, p_name text, p_username text) returns void
language plpgsql security definer set search_path = public as $$
declare v_user text := lower(trim(coalesce(p_username, '')));
begin
  if not signup_code_ok(p_phone, p_code) then raise exception 'WRONG_CODE'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(trim(p_name)) > 60 then raise exception 'BAD_NAME'; end if;
  if exists (select 1 from shops where shop_key(name) = shop_key(p_name)) then raise exception 'NAME_TAKEN'; end if;
  if v_user = '' then return; end if;  -- שלב ראשון: רק הקוד ושם העסק
  if v_user !~ '^[a-z][a-z0-9-]{2,29}$' then raise exception 'BAD_NEW_USERNAME'; end if;
  -- משתמש שכבר נוצר בניסיון קודם של אותו אדם (ומחובר עכשיו) — לא נחשב תפוס
  if exists (select 1 from shops where slug = v_user or shop_key(name) = shop_key(v_user))
     or exists (select 1 from auth.users where split_part(email, '@', 1) = v_user and id is distinct from auth.uid()) then
    raise exception 'USERNAME_TAKEN'; end if;
end;
$$;
revoke all on function public.signup_check(text, text, text, text) from public;
grant execute on function public.signup_check(text, text, text, text) to anon, authenticated;

-- פתיחת העסק: המשתמש כבר נוצר (שם המשתמש @torim.app) ומחובר. הקוד נמחק אחרי השימוש
--   p_services: [{name, duration, price}]   p_hours: [{weekday, open, start, end}]
--   p_address / p_about / p_instagram: לדף העסק (כפתור ניווט, תיאור, כפתור אינסטגרם)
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
  select email into v_email from auth.users where id = v_uid and created_at > now() - interval '1 hour';
  if v_email is null or v_email !~ '@torim\.app$' then raise exception 'NOT_ALLOWED'; end if;
  if exists (select 1 from shops where owner_id = v_uid) then raise exception 'NOT_ALLOWED'; end if;
  v_user := split_part(v_email, '@', 1);
  if v_phone is null then raise exception 'BAD_PHONE'; end if;
  if exists (select 1 from shops where signup_phone = v_phone) then raise exception 'PHONE_TAKEN'; end if;
  if not signup_code_ok(v_phone, p_code) then raise exception 'WRONG_CODE'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'BAD_NAME'; end if;
  if exists (select 1 from shops where shop_key(name) = shop_key(p_name)) then raise exception 'NAME_TAKEN'; end if;
  if v_user !~ '^[a-z][a-z0-9-]{2,29}$' or exists (select 1 from shops where slug = v_user) then raise exception 'USERNAME_TAKEN'; end if;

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

-- ---------- מנהל הפלטפורמה: קביעת מסלול ידנית (למשל מי ששילם באתר / בהעברה) ----------
create or replace function public.platform_set_plan(p_shop_id uuid, p_plan text, p_paid_until timestamptz, p_sms_extra int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if p_plan is not null and p_plan not in ('trial', 'basic', 'pro', 'gold') then raise exception 'NOT_ALLOWED'; end if;
  update shops set plan = p_plan, paid_until = p_paid_until, sms_extra = greatest(0, coalesce(p_sms_extra, sms_extra)),
         trial_ends_at = case when p_plan = 'trial' then coalesce(p_paid_until, trial_ends_at) else trial_ends_at end
   where id = p_shop_id;
  if not found then raise exception 'NOT_ALLOWED'; end if;
end;
$$;
revoke all on function public.platform_set_plan(uuid, text, timestamptz, int) from public, anon;
grant execute on function public.platform_set_plan(uuid, text, timestamptz, int) to authenticated;

-- ---------- תזכורות לבעל העסק: 7 ימים ויום לפני סוף הניסיון, וביום הסיום ----------
create or replace function public.trial_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare s shops%rowtype; v_left numeric; v_step smallint; v_msg text;
begin
  if quiet_now() then return; end if;
  for s in select * from shops where plan = 'trial' and trial_ends_at is not null loop
    v_left := extract(epoch from (s.trial_ends_at - now())) / 86400;
    v_step := case when v_left <= 0 then -1 when v_left <= 1 then 1 when v_left <= 7 then 7 else 0 end;
    continue when v_step = 0 or s.trial_notice = v_step or (s.trial_notice = -1)
                  or (s.trial_notice = 1 and v_step = 7);
    v_msg := case v_step
      when 7 then 'נשארו 7 ימים לתקופת הניסיון. כדי להמשיך בלי הפסקה — בוחרים מסלול באפליקציה, במסך "המנוי שלי".'
      when 1 then 'מחר מסתיימת תקופת הניסיון. כדי שהלקוחות ימשיכו לקבוע תורים — בוחרים מסלול באפליקציה.'
      else 'תקופת הניסיון הסתיימה. יש 7 ימים לבחור מסלול באפליקציה לפני שקביעת התורים נעצרת. שום מידע לא נמחק.' end;
    perform send_push(array(select token from push_tokens where user_id = s.owner_id), s.name, v_msg);
    update shops set trial_notice = v_step where id = s.id;
  end loop;
end;
$$;
revoke all on function public.trial_reminders() from public, anon, authenticated;
select cron.unschedule('torim-trial') where exists (select 1 from cron.job where jobname = 'torim-trial');
select cron.schedule('torim-trial', '0 * * * *', 'select public.trial_reminders()');
