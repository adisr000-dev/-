-- 017: SMS בלי הגבלה + דוח חודשי לחיוב (כמות × מחיר להודעה)

-- הגדרות כלליות של הפלטפורמה (שורה אחת בלבד)
create table if not exists public.platform_settings (
  id        int primary key default 1 check (id = 1),
  sms_price numeric(8,3) not null default 0.10
);
insert into public.platform_settings (id) values (1) on conflict (id) do nothing;
alter table public.platform_settings enable row level security;
-- אין מדיניות גישה: קוראים ומשנים רק דרך הפונקציות למטה

-- בלי מכסה: ריק = בלי הגבלה (אפשר עדיין לקבוע מכסה לעסק מסוים אם צריך)
alter table public.shops alter column sms_quota drop not null;
alter table public.shops alter column sms_quota set default null;
update public.shops set sms_quota = null;

-- כמה חלקי הודעה נשלחו בחודש מסוים (0 = החודש, 1 = חודש קודם), לפי שעון ישראל
create or replace function public.sms_used_month(p_shop uuid, p_ago int) returns int
language sql stable security definer set search_path = public as $$
  with m as (select date_trunc('month', now() at time zone 'Asia/Jerusalem') - make_interval(months => p_ago) as st)
  select coalesce(sum(l.segments), 0)::int from sms_log l, m
   where l.shop_id = p_shop
     and l.created_at >= m.st at time zone 'Asia/Jerusalem'
     and l.created_at <  (m.st + interval '1 month') at time zone 'Asia/Jerusalem'
$$;
revoke all on function public.sms_used_month(uuid, int) from public, anon, authenticated;

create or replace function public.sms_price() returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sms_price from platform_settings where id = 1), 0)
$$;
revoke all on function public.sms_price() from public, anon, authenticated;

-- למסך ההגדרות של בעל העסק: כמה נשלח החודש ובחודש הקודם, ומחיר להודעה
create or replace function public.shop_sms_usage(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s shops%rowtype;
begin
  select * into s from shops where id = p_shop_id;
  if s.id is null or not (s.owner_id = auth.uid() or is_platform_admin()) then raise exception 'NOT_ALLOWED'; end if;
  return jsonb_build_object('used', sms_used_month(p_shop_id, 0), 'prev_used', sms_used_month(p_shop_id, 1),
    'price', sms_price(), 'quota', s.sms_quota,
    'sender', s.sms_sender, 'sender_ok', s.sms_sender_ok, 'ready', sms019_secret('sms019_user') is not null);
end;
$$;
revoke all on function public.shop_sms_usage(uuid) from public, anon;
grant execute on function public.shop_sms_usage(uuid) to authenticated;

-- שולח SMS ללקוח של העסק. מחזיר true אם נשלח (מכסה נבדקת רק אם נקבעה)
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
  if s.sms_quota is not null and sms_used(p_shop) + v_seg > s.sms_quota then return false; end if;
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

-- מנהל הפלטפורמה: קביעת מחיר להודעה (₪)
create or replace function public.platform_set_sms_price(p_price numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if p_price is null or p_price < 0 or p_price > 10 then raise exception 'BAD_PRICE'; end if;
  update platform_settings set sms_price = p_price where id = 1;
end;
$$;
revoke all on function public.platform_set_sms_price(numeric) from public, anon;
grant execute on function public.platform_set_sms_price(numeric) to authenticated;

-- דף הניהול הראשי: גם חודש קודם ומחיר
drop function if exists public.platform_shops();
create or replace function public.platform_shops()
returns table (id uuid, name text, slug text, owner_username text, logo_url text,
               primary_color text, accent_color text, background_color text,
               features jsonb, bit_url text, created_at timestamptz, customers bigint, upcoming bigint,
               notify_sms boolean, sms_quota int, sms_used int, sms_prev int, sms_price numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  return query
    select s.id, s.name, s.slug, split_part(u.email, '@', 1), s.logo_url,
           s.primary_color, s.accent_color, s.background_color, s.features, s.bit_url, s.created_at,
           (select count(*) from shop_customers c where c.shop_id = s.id),
           (select count(*) from appointments a where a.shop_id = s.id and a.status = 'booked' and a.kind = 'booking' and a.starts_at > now()),
           s.notify_sms, s.sms_quota, sms_used_month(s.id, 0), sms_used_month(s.id, 1), sms_price()
      from shops s left join auth.users u on u.id = s.owner_id
     order by s.created_at;
end;
$$;
revoke all on function public.platform_shops() from public;
grant execute on function public.platform_shops() to authenticated;
