-- 020: "רוצה אפליקציה כזו לעסק שלך?" — בעלי עסקים משאירים פרטים, והמנהל מקבל SMS + רואה אותם בדף הניהול
-- (צריך את 018_sms_balance.sql — משתמשים ב-platform_alert ובטלפון להתראה)

create table if not exists public.business_leads (
  id         bigint generated always as identity primary key,
  name       text not null,
  phone      text not null,
  business   text not null default '',
  kind       text not null default '',
  city       text not null default '',
  note       text not null default '',
  from_shop  uuid references public.shops(id) on delete set null, -- מאיזה עסק הגיע (הלקוח היה באפליקציה שלו)
  handled    boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.business_leads enable row level security;
revoke all on public.business_leads from anon, authenticated;

-- שליחת הטופס (גם בלי להתחבר)
create or replace function public.submit_business_lead(p_name text, p_phone text, p_business text, p_kind text,
                                                      p_city text, p_note text, p_shop uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_phone text := il_mobile(p_phone);
  v_name text := left(trim(coalesce(p_name, '')), 60);
  v_biz text := left(trim(coalesce(p_business, '')), 80);
begin
  if char_length(v_name) < 2 then raise exception 'BAD_NAME'; end if;
  if v_phone is null then raise exception 'BAD_PHONE'; end if;
  -- הגנה מספאם: אותו טלפון — פעם בשעה; כל הפלטפורמה — עד 50 ביום
  if exists (select 1 from business_leads where phone = v_phone and created_at > now() - interval '1 hour') then return; end if;
  if (select count(*) from business_leads where created_at > now() - interval '1 day') >= 50 then raise exception 'TOO_MANY'; end if;

  insert into business_leads (name, phone, business, kind, city, note, from_shop)
  values (v_name, v_phone, v_biz, left(trim(coalesce(p_kind, '')), 40), left(trim(coalesce(p_city, '')), 40),
          left(trim(coalesce(p_note, '')), 300), (select id from shops where id = p_shop));

  perform platform_alert('פנייה חדשה מבעל עסק',
    'פנייה חדשה: ' || v_name || ' ' || v_phone
    || case when v_biz <> '' then ', ' || v_biz else '' end
    || case when trim(coalesce(p_kind, '')) <> '' then ' (' || left(trim(p_kind), 40) || ')' else '' end
    || case when trim(coalesce(p_city, '')) <> '' then ', ' || left(trim(p_city), 40) else '' end);
end;
$$;
revoke all on function public.submit_business_lead(text, text, text, text, text, text, uuid) from public;
grant execute on function public.submit_business_lead(text, text, text, text, text, text, uuid) to anon, authenticated;

-- דף הניהול: רשימת הפניות
create or replace function public.platform_leads() returns setof public.business_leads
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  return query select * from business_leads order by handled, created_at desc limit 100;
end;
$$;
revoke all on function public.platform_leads() from public, anon;
grant execute on function public.platform_leads() to authenticated;

create or replace function public.platform_lead_done(p_id bigint, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  update business_leads set handled = p_done where id = p_id;
end;
$$;
revoke all on function public.platform_lead_done(bigint, boolean) from public, anon;
grant execute on function public.platform_lead_done(bigint, boolean) to authenticated;
