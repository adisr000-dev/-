-- 025: תשלום דרך אפל / גוגל (RevenueCat).
-- מריצים אחרי 024. את המסלול מעדכנת רק פונקציית השרת (supabase/functions/revenuecat),
-- שמקבלת הודעה מ-RevenueCat אחרי כל רכישה / חידוש / ביטול. האפליקציה עצמה לא יכולה לשנות מסלול.

-- רכישות חד-פעמיות שכבר נספרו (כדי שחבילת SMS לא תתווסף פעמיים)
create table if not exists public.store_events (
  id text primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  product text not null,
  created_at timestamptz not null default now()
);
alter table public.store_events enable row level security;
revoke all on public.store_events from anon, authenticated;

-- מצב המנוי לפי החנות: p_plan = basic/pro/gold ותאריך התוקף.
-- כשאין מנוי פעיל: p_plan = null, ו-p_paid_until = מתי המנוי האחרון הסתיים (או null אם לא היה).
-- המסלול נשאר, והתוקף שעבר מעביר את העסק לתקופת חסד ואחר כך לנעילה.
create or replace function public.store_sync(p_shop uuid, p_plan text, p_paid_until timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare s shops%rowtype;
begin
  select * into s from shops where id = p_shop for update;
  if s.id is null or s.plan is null then return; end if; -- עסק ידני (בלי מסלול) לא משתנה מהחנות
  if p_plan is not null then
    if p_plan not in ('basic', 'pro', 'gold') then raise exception 'BAD_PLAN'; end if;
    update shops set plan = p_plan, paid_until = p_paid_until where id = p_shop;
  elsif p_paid_until is not null and s.plan <> 'trial' then
    update shops set paid_until = p_paid_until where id = p_shop;
  end if;
end;
$$;

-- חבילת SMS שנקנתה (פעם אחת לכל רכישה)
create or replace function public.store_add_sms(p_shop uuid, p_event text, p_product text, p_count int)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_count is null or p_count <= 0 or p_count > 10000 then raise exception 'BAD_COUNT'; end if;
  insert into store_events (id, shop_id, product) values (p_event, p_shop, p_product) on conflict (id) do nothing;
  if not found then return false; end if;
  update shops set sms_extra = coalesce(sms_extra, 0) + p_count where id = p_shop;
  return true;
end;
$$;

revoke all on function public.store_sync(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.store_add_sms(uuid, text, text, int) from public, anon, authenticated;
grant execute on function public.store_sync(uuid, text, timestamptz) to service_role;
grant execute on function public.store_add_sms(uuid, text, text, int) to service_role;

-- ---------- מנהל הפלטפורמה: מצב המנוי של כל העסקים (לדף הניהול הראשי) ----------
create or replace function public.platform_billing()
returns table (id uuid, plan text, state text, trial_ends_at timestamptz, paid_until timestamptz, sms_extra int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  return query select s.id, s.plan, shop_billing_state(s), s.trial_ends_at, s.paid_until, s.sms_extra from shops s;
end;
$$;
revoke all on function public.platform_billing() from public, anon;
grant execute on function public.platform_billing() to authenticated;
