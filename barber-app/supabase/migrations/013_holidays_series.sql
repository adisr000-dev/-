-- 013: חגים, ערבי חג, תזכורות בלי שבת + נוסח לבחירה, ימים לשמירה, תורים קבועים

-- ===== חגים =====
create table if not exists public.holidays (
  day  date primary key,
  name text not null,
  kind text not null check (kind in ('yomtov', 'erev', 'holiday'))
);
grant select on public.holidays to anon, authenticated;
insert into public.holidays (day, name, kind) values
  ('2026-02-02', 'ט״ו בשבט', 'holiday'),
  ('2026-03-03', 'פורים', 'holiday'),
  ('2026-04-01', 'ערב פסח', 'erev'),
  ('2026-04-02', 'פסח', 'yomtov'),
  ('2026-04-03', 'חול המועד פסח', 'holiday'),
  ('2026-04-04', 'חול המועד פסח', 'holiday'),
  ('2026-04-05', 'חול המועד פסח', 'holiday'),
  ('2026-04-06', 'חול המועד פסח', 'holiday'),
  ('2026-04-07', 'ערב שביעי של פסח', 'erev'),
  ('2026-04-08', 'שביעי של פסח', 'yomtov'),
  ('2026-04-14', 'יום השואה', 'holiday'),
  ('2026-04-21', 'יום הזיכרון', 'holiday'),
  ('2026-04-22', 'יום העצמאות', 'holiday'),
  ('2026-05-05', 'ל״ג בעומר', 'holiday'),
  ('2026-05-15', 'יום ירושלים', 'holiday'),
  ('2026-05-21', 'ערב שבועות', 'erev'),
  ('2026-05-22', 'שבועות', 'yomtov'),
  ('2026-07-23', 'תשעה באב', 'holiday'),
  ('2026-09-11', 'ערב ראש השנה', 'erev'),
  ('2026-09-12', 'ראש השנה', 'yomtov'),
  ('2026-09-13', 'ראש השנה', 'yomtov'),
  ('2026-09-20', 'ערב יום כיפור', 'erev'),
  ('2026-09-21', 'יום כיפור', 'yomtov'),
  ('2026-09-25', 'ערב סוכות', 'erev'),
  ('2026-09-26', 'סוכות', 'yomtov'),
  ('2026-09-27', 'חול המועד סוכות', 'holiday'),
  ('2026-09-28', 'חול המועד סוכות', 'holiday'),
  ('2026-09-29', 'חול המועד סוכות', 'holiday'),
  ('2026-09-30', 'חול המועד סוכות', 'holiday'),
  ('2026-10-01', 'חול המועד סוכות', 'holiday'),
  ('2026-10-02', 'הושענא רבה (ערב חג)', 'erev'),
  ('2026-10-03', 'שמחת תורה', 'yomtov'),
  ('2026-12-05', 'חנוכה', 'holiday'),
  ('2026-12-06', 'חנוכה', 'holiday'),
  ('2026-12-07', 'חנוכה', 'holiday'),
  ('2026-12-08', 'חנוכה', 'holiday'),
  ('2026-12-09', 'חנוכה', 'holiday'),
  ('2026-12-10', 'חנוכה', 'holiday'),
  ('2026-12-11', 'חנוכה', 'holiday'),
  ('2026-12-12', 'חנוכה', 'holiday'),
  ('2027-01-23', 'ט״ו בשבט', 'holiday'),
  ('2027-03-23', 'פורים', 'holiday'),
  ('2027-04-21', 'ערב פסח', 'erev'),
  ('2027-04-22', 'פסח', 'yomtov'),
  ('2027-04-23', 'חול המועד פסח', 'holiday'),
  ('2027-04-24', 'חול המועד פסח', 'holiday'),
  ('2027-04-25', 'חול המועד פסח', 'holiday'),
  ('2027-04-26', 'חול המועד פסח', 'holiday'),
  ('2027-04-27', 'ערב שביעי של פסח', 'erev'),
  ('2027-04-28', 'שביעי של פסח', 'yomtov'),
  ('2027-05-04', 'יום השואה', 'holiday'),
  ('2027-05-11', 'יום הזיכרון', 'holiday'),
  ('2027-05-12', 'יום העצמאות', 'holiday'),
  ('2027-05-25', 'ל״ג בעומר', 'holiday'),
  ('2027-06-04', 'יום ירושלים', 'holiday'),
  ('2027-06-10', 'ערב שבועות', 'erev'),
  ('2027-06-11', 'שבועות', 'yomtov'),
  ('2027-08-12', 'תשעה באב', 'holiday'),
  ('2027-10-01', 'ערב ראש השנה', 'erev'),
  ('2027-10-02', 'ראש השנה', 'yomtov'),
  ('2027-10-03', 'ראש השנה', 'yomtov'),
  ('2027-10-10', 'ערב יום כיפור', 'erev'),
  ('2027-10-11', 'יום כיפור', 'yomtov'),
  ('2027-10-15', 'ערב סוכות', 'erev'),
  ('2027-10-16', 'סוכות', 'yomtov'),
  ('2027-10-17', 'חול המועד סוכות', 'holiday'),
  ('2027-10-18', 'חול המועד סוכות', 'holiday'),
  ('2027-10-19', 'חול המועד סוכות', 'holiday'),
  ('2027-10-20', 'חול המועד סוכות', 'holiday'),
  ('2027-10-21', 'חול המועד סוכות', 'holiday'),
  ('2027-10-22', 'הושענא רבה (ערב חג)', 'erev'),
  ('2027-10-23', 'שמחת תורה', 'yomtov'),
  ('2027-12-25', 'חנוכה', 'holiday'),
  ('2027-12-26', 'חנוכה', 'holiday'),
  ('2027-12-27', 'חנוכה', 'holiday'),
  ('2027-12-28', 'חנוכה', 'holiday'),
  ('2027-12-29', 'חנוכה', 'holiday'),
  ('2027-12-30', 'חנוכה', 'holiday'),
  ('2027-12-31', 'חנוכה', 'holiday'),
  ('2028-01-01', 'חנוכה', 'holiday'),
  ('2028-02-12', 'ט״ו בשבט', 'holiday'),
  ('2028-03-12', 'פורים', 'holiday'),
  ('2028-04-10', 'ערב פסח', 'erev'),
  ('2028-04-11', 'פסח', 'yomtov'),
  ('2028-04-12', 'חול המועד פסח', 'holiday'),
  ('2028-04-13', 'חול המועד פסח', 'holiday'),
  ('2028-04-14', 'חול המועד פסח', 'holiday'),
  ('2028-04-15', 'חול המועד פסח', 'holiday'),
  ('2028-04-16', 'ערב שביעי של פסח', 'erev'),
  ('2028-04-17', 'שביעי של פסח', 'yomtov'),
  ('2028-04-24', 'יום השואה', 'holiday'),
  ('2028-05-01', 'יום הזיכרון', 'holiday'),
  ('2028-05-02', 'יום העצמאות', 'holiday'),
  ('2028-05-14', 'ל״ג בעומר', 'holiday'),
  ('2028-05-24', 'יום ירושלים', 'holiday'),
  ('2028-05-30', 'ערב שבועות', 'erev'),
  ('2028-05-31', 'שבועות', 'yomtov'),
  ('2028-08-01', 'תשעה באב', 'holiday'),
  ('2028-09-20', 'ערב ראש השנה', 'erev'),
  ('2028-09-21', 'ראש השנה', 'yomtov'),
  ('2028-09-22', 'ראש השנה', 'yomtov'),
  ('2028-09-29', 'ערב יום כיפור', 'erev'),
  ('2028-09-30', 'יום כיפור', 'yomtov'),
  ('2028-10-04', 'ערב סוכות', 'erev'),
  ('2028-10-05', 'סוכות', 'yomtov'),
  ('2028-10-06', 'חול המועד סוכות', 'holiday'),
  ('2028-10-07', 'חול המועד סוכות', 'holiday'),
  ('2028-10-08', 'חול המועד סוכות', 'holiday'),
  ('2028-10-09', 'חול המועד סוכות', 'holiday'),
  ('2028-10-10', 'חול המועד סוכות', 'holiday'),
  ('2028-10-11', 'הושענא רבה (ערב חג)', 'erev'),
  ('2028-10-12', 'שמחת תורה', 'yomtov'),
  ('2028-12-13', 'חנוכה', 'holiday'),
  ('2028-12-14', 'חנוכה', 'holiday'),
  ('2028-12-15', 'חנוכה', 'holiday'),
  ('2028-12-16', 'חנוכה', 'holiday'),
  ('2028-12-17', 'חנוכה', 'holiday'),
  ('2028-12-18', 'חנוכה', 'holiday'),
  ('2028-12-19', 'חנוכה', 'holiday'),
  ('2028-12-20', 'חנוכה', 'holiday'),
  ('2029-01-31', 'ט״ו בשבט', 'holiday'),
  ('2029-03-01', 'פורים', 'holiday'),
  ('2029-03-30', 'ערב פסח', 'erev'),
  ('2029-03-31', 'פסח', 'yomtov'),
  ('2029-04-01', 'חול המועד פסח', 'holiday'),
  ('2029-04-02', 'חול המועד פסח', 'holiday'),
  ('2029-04-03', 'חול המועד פסח', 'holiday'),
  ('2029-04-04', 'חול המועד פסח', 'holiday'),
  ('2029-04-05', 'ערב שביעי של פסח', 'erev'),
  ('2029-04-06', 'שביעי של פסח', 'yomtov'),
  ('2029-04-12', 'יום השואה', 'holiday'),
  ('2029-04-18', 'יום הזיכרון', 'holiday'),
  ('2029-04-19', 'יום העצמאות', 'holiday'),
  ('2029-05-03', 'ל״ג בעומר', 'holiday'),
  ('2029-05-13', 'יום ירושלים', 'holiday'),
  ('2029-05-19', 'ערב שבועות', 'erev'),
  ('2029-05-20', 'שבועות', 'yomtov'),
  ('2029-07-22', 'תשעה באב', 'holiday'),
  ('2029-09-09', 'ערב ראש השנה', 'erev'),
  ('2029-09-10', 'ראש השנה', 'yomtov'),
  ('2029-09-11', 'ראש השנה', 'yomtov'),
  ('2029-09-18', 'ערב יום כיפור', 'erev'),
  ('2029-09-19', 'יום כיפור', 'yomtov'),
  ('2029-09-23', 'ערב סוכות', 'erev'),
  ('2029-09-24', 'סוכות', 'yomtov'),
  ('2029-09-25', 'חול המועד סוכות', 'holiday'),
  ('2029-09-26', 'חול המועד סוכות', 'holiday'),
  ('2029-09-27', 'חול המועד סוכות', 'holiday'),
  ('2029-09-28', 'חול המועד סוכות', 'holiday'),
  ('2029-09-29', 'חול המועד סוכות', 'holiday'),
  ('2029-09-30', 'הושענא רבה (ערב חג)', 'erev'),
  ('2029-10-01', 'שמחת תורה', 'yomtov'),
  ('2029-12-02', 'חנוכה', 'holiday'),
  ('2029-12-03', 'חנוכה', 'holiday'),
  ('2029-12-04', 'חנוכה', 'holiday'),
  ('2029-12-05', 'חנוכה', 'holiday'),
  ('2029-12-06', 'חנוכה', 'holiday'),
  ('2029-12-07', 'חנוכה', 'holiday'),
  ('2029-12-08', 'חנוכה', 'holiday'),
  ('2029-12-09', 'חנוכה', 'holiday'),
  ('2030-01-19', 'ט״ו בשבט', 'holiday'),
  ('2030-03-19', 'פורים', 'holiday'),
  ('2030-04-17', 'ערב פסח', 'erev'),
  ('2030-04-18', 'פסח', 'yomtov'),
  ('2030-04-19', 'חול המועד פסח', 'holiday'),
  ('2030-04-20', 'חול המועד פסח', 'holiday'),
  ('2030-04-21', 'חול המועד פסח', 'holiday'),
  ('2030-04-22', 'חול המועד פסח', 'holiday'),
  ('2030-04-23', 'ערב שביעי של פסח', 'erev'),
  ('2030-04-24', 'שביעי של פסח', 'yomtov'),
  ('2030-04-30', 'יום השואה', 'holiday'),
  ('2030-05-07', 'יום הזיכרון', 'holiday'),
  ('2030-05-08', 'יום העצמאות', 'holiday'),
  ('2030-05-21', 'ל״ג בעומר', 'holiday'),
  ('2030-05-31', 'יום ירושלים', 'holiday'),
  ('2030-06-06', 'ערב שבועות', 'erev'),
  ('2030-06-07', 'שבועות', 'yomtov'),
  ('2030-08-08', 'תשעה באב', 'holiday'),
  ('2030-09-27', 'ערב ראש השנה', 'erev'),
  ('2030-09-28', 'ראש השנה', 'yomtov'),
  ('2030-09-29', 'ראש השנה', 'yomtov'),
  ('2030-10-06', 'ערב יום כיפור', 'erev'),
  ('2030-10-07', 'יום כיפור', 'yomtov'),
  ('2030-10-11', 'ערב סוכות', 'erev'),
  ('2030-10-12', 'סוכות', 'yomtov'),
  ('2030-10-13', 'חול המועד סוכות', 'holiday'),
  ('2030-10-14', 'חול המועד סוכות', 'holiday'),
  ('2030-10-15', 'חול המועד סוכות', 'holiday'),
  ('2030-10-16', 'חול המועד סוכות', 'holiday'),
  ('2030-10-17', 'חול המועד סוכות', 'holiday'),
  ('2030-10-18', 'הושענא רבה (ערב חג)', 'erev'),
  ('2030-10-19', 'שמחת תורה', 'yomtov'),
  ('2030-12-21', 'חנוכה', 'holiday'),
  ('2030-12-22', 'חנוכה', 'holiday'),
  ('2030-12-23', 'חנוכה', 'holiday'),
  ('2030-12-24', 'חנוכה', 'holiday'),
  ('2030-12-25', 'חנוכה', 'holiday'),
  ('2030-12-26', 'חנוכה', 'holiday'),
  ('2030-12-27', 'חנוכה', 'holiday'),
  ('2030-12-28', 'חנוכה', 'holiday'),
  ('2031-02-08', 'ט״ו בשבט', 'holiday'),
  ('2031-03-09', 'פורים', 'holiday'),
  ('2031-04-07', 'ערב פסח', 'erev'),
  ('2031-04-08', 'פסח', 'yomtov'),
  ('2031-04-09', 'חול המועד פסח', 'holiday'),
  ('2031-04-10', 'חול המועד פסח', 'holiday'),
  ('2031-04-11', 'חול המועד פסח', 'holiday'),
  ('2031-04-12', 'חול המועד פסח', 'holiday'),
  ('2031-04-13', 'ערב שביעי של פסח', 'erev'),
  ('2031-04-14', 'שביעי של פסח', 'yomtov'),
  ('2031-04-21', 'יום השואה', 'holiday'),
  ('2031-04-28', 'יום הזיכרון', 'holiday'),
  ('2031-04-29', 'יום העצמאות', 'holiday'),
  ('2031-05-11', 'ל״ג בעומר', 'holiday'),
  ('2031-05-21', 'יום ירושלים', 'holiday'),
  ('2031-05-27', 'ערב שבועות', 'erev'),
  ('2031-05-28', 'שבועות', 'yomtov'),
  ('2031-07-29', 'תשעה באב', 'holiday'),
  ('2031-09-17', 'ערב ראש השנה', 'erev'),
  ('2031-09-18', 'ראש השנה', 'yomtov'),
  ('2031-09-19', 'ראש השנה', 'yomtov'),
  ('2031-09-26', 'ערב יום כיפור', 'erev'),
  ('2031-09-27', 'יום כיפור', 'yomtov'),
  ('2031-10-01', 'ערב סוכות', 'erev'),
  ('2031-10-02', 'סוכות', 'yomtov'),
  ('2031-10-03', 'חול המועד סוכות', 'holiday'),
  ('2031-10-04', 'חול המועד סוכות', 'holiday'),
  ('2031-10-05', 'חול המועד סוכות', 'holiday'),
  ('2031-10-06', 'חול המועד סוכות', 'holiday'),
  ('2031-10-07', 'חול המועד סוכות', 'holiday'),
  ('2031-10-08', 'הושענא רבה (ערב חג)', 'erev'),
  ('2031-10-09', 'שמחת תורה', 'yomtov'),
  ('2031-12-10', 'חנוכה', 'holiday'),
  ('2031-12-11', 'חנוכה', 'holiday'),
  ('2031-12-12', 'חנוכה', 'holiday'),
  ('2031-12-13', 'חנוכה', 'holiday'),
  ('2031-12-14', 'חנוכה', 'holiday'),
  ('2031-12-15', 'חנוכה', 'holiday'),
  ('2031-12-16', 'חנוכה', 'holiday'),
  ('2031-12-17', 'חנוכה', 'holiday')
on conflict (day) do update set name = excluded.name, kind = excluded.kind;

-- ===== הגדרות לעסק =====
alter table public.shops add column if not exists close_on_holidays boolean not null default true;   -- סגור בחגים
alter table public.shops add column if not exists erev_close  time default '14:00';                                -- ערב חג: סוגרים בשעה הזו (ריק = רגיל)
alter table public.shops add column if not exists no_shabbat_msgs boolean not null default true;     -- לא שולחים הודעות בשבת ובחג
alter table public.shops add column if not exists history_days int check (history_days is null or history_days between 0 and 365); -- כמה ימים אחורה רואים ביומן (ריק = תמיד)
alter table public.shops add column if not exists msg_day  text not null default 'היי #שם#, תזכורת לתור שלך #יום# בשעה #שעה# (#שירות# אצל #צוות#). אם לא תוכל/י להגיע, אפשר לבטל או לשנות באפליקציה.';
alter table public.shops add column if not exists msg_hour text not null default 'היי #שם#, התור שלך בעוד שעה, בשעה #שעה# אצל #צוות#. מחכים לך!';

-- ===== לקוח לא יכול לקבוע תור בחג או אחרי הסגירה בערב חג (בעל העסק כן יכול) =====
create or replace function public.check_holiday_booking() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s shops%rowtype;
  h holidays%rowtype;
  v_day date := (new.starts_at at time zone 'Asia/Jerusalem')::date;
begin
  if new.kind <> 'booking' or new.status <> 'booked' then return new; end if;
  if tg_op = 'UPDATE' and new.starts_at = old.starts_at then return new; end if;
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
drop trigger if exists appointments_holiday_check on public.appointments;
create trigger appointments_holiday_check before insert or update on public.appointments
  for each row execute function public.check_holiday_booking();

-- ===== תזכורות =====
-- שבת או חג עכשיו (שעון ישראל): מיום שישי / ערב חג ב-16:00 עד מוצאי שבת / חג ב-20:30
create or replace function public.quiet_now() returns boolean language sql stable set search_path = public as $$
  with n as (select now() at time zone 'Asia/Jerusalem' as t)
  select (extract(dow from t) = 5 and t::time >= '16:00')
      or (extract(dow from t) = 6 and t::time < '20:30')
      or exists (select 1 from holidays h where h.day = t::date and h.kind = 'erev' and t::time >= '16:00')
      or exists (select 1 from holidays h where h.day = t::date and h.kind = 'yomtov'
                   and (t::time < '20:30' or exists (select 1 from holidays h2 where h2.day = t::date + 1 and h2.kind = 'yomtov')))
    from n
$$;

-- ממלא את הנוסח: #שם# #שירות# #יום# #שעה# #צוות# #עסק# #תאריך#
create or replace function public.fill_msg(p_tpl text, a appointments, p_shop text) returns text
language sql stable set search_path = public as $$
  select replace(replace(replace(replace(replace(replace(replace(p_tpl,
    '#שם#', split_part(trim(a.customer_name), ' ', 1)),
    '#שירות#', a.service_name),
    '#יום#', il_day(a.starts_at)),
    '#שעה#', il_time(a.starts_at)),
    '#צוות#', a.staff_name),
    '#עסק#', p_shop),
    '#תאריך#', he_date((a.starts_at at time zone 'Asia/Jerusalem')::date))
$$;

create or replace function public.send_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare
  a appointments%rowtype;
  s shops%rowtype;
  v_quiet boolean := quiet_now();
begin
  -- יום לפני (רק לתורים שנקבעו לפחות 6 שעות מראש)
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
      perform send_push(customer_tokens(a.shop_id, a.customer_id, a.customer_phone),
        'תזכורת לתור ב' || s.name, fill_msg(s.msg_day, a, s.name));
    end if;
  end loop;

  -- שעה לפני (רק לתורים שנקבעו לפחות 90 דקות מראש)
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
      perform send_push(customer_tokens(a.shop_id, a.customer_id, a.customer_phone),
        'התור שלך בעוד שעה ⏰', fill_msg(s.msg_hour, a, s.name));
    end if;
  end loop;
end;
$$;
revoke all on function public.send_reminders() from public, anon, authenticated;

-- ===== תורים קבועים =====
create table if not exists public.appointment_series (
  id             uuid primary key default gen_random_uuid(),
  shop_id        uuid not null references public.shops(id) on delete cascade,
  customer_name  text not null,
  customer_phone text not null,
  service_name   text not null,
  staff_name     text not null,
  weekday        int  not null,
  at_time        time not null,
  every_weeks    int  not null check (every_weeks between 1 and 8),
  created_at     timestamptz not null default now()
);
grant select, delete on public.appointment_series to authenticated;
alter table public.appointment_series enable row level security;
drop policy if exists "series owner" on public.appointment_series;
create policy "series owner" on public.appointment_series for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));
alter table public.appointments add column if not exists series_id uuid references public.appointment_series(id) on delete set null;

-- יוצר סדרה: p_count תורים, כל p_every_weeks שבועות, מהתאריך p_first בשעה p_time.
-- מחזיר כמה נקבעו ואילו תאריכים דולגו (תפוס)
create or replace function public.create_series(
  p_shop_id uuid, p_service_id uuid, p_staff_id uuid, p_customer_name text, p_customer_phone text,
  p_first date, p_time time, p_every_weeks int, p_count int
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_srv services%rowtype;
  v_staff staff%rowtype;
  v_dur int;
  v_series uuid;
  v_user uuid;
  v_start timestamptz;
  v_made int := 0;
  v_skipped text[] := '{}';
  i int;
begin
  if not exists (select 1 from shops where id = p_shop_id and owner_id = auth.uid()) then raise exception 'NOT_ALLOWED'; end if;
  if p_count < 1 or p_count > 52 or p_every_weeks < 1 or p_every_weeks > 8 then raise exception 'BAD_NAME'; end if;
  select * into v_srv from services where id = p_service_id and shop_id = p_shop_id;
  select * into v_staff from staff where id = p_staff_id and shop_id = p_shop_id;
  if v_srv.id is null or v_staff.id is null then raise exception 'NOT_ALLOWED'; end if;
  v_dur := coalesce((select duration_min from service_durations where service_id = p_service_id and staff_id = p_staff_id), v_srv.duration_min);
  select user_id into v_user from shop_customers where shop_id = p_shop_id and phone_key = phone_key(p_customer_phone);

  insert into appointment_series (shop_id, customer_name, customer_phone, service_name, staff_name, weekday, at_time, every_weeks)
  values (p_shop_id, trim(p_customer_name), trim(p_customer_phone), v_srv.name, v_staff.name, extract(dow from p_first)::int, p_time, p_every_weeks)
  returning id into v_series;

  perform set_config('torim.silent', '1', true);
  for i in 0 .. p_count - 1 loop
    v_start := ((p_first + i * p_every_weeks * 7) + p_time) at time zone 'Asia/Jerusalem';
    if v_start < now() then continue; end if;
    begin
      insert into appointments (shop_id, service_id, service_name, staff_id, staff_name, customer_id, customer_name, customer_phone,
                                starts_at, ends_at, series_id)
      values (p_shop_id, v_srv.id, v_srv.name, v_staff.id, v_staff.name, v_user, trim(p_customer_name), trim(p_customer_phone),
              v_start, v_start + make_interval(mins => v_dur), v_series);
      v_made := v_made + 1;
    exception when exclusion_violation then
      v_skipped := v_skipped || to_char(p_first + i * p_every_weeks * 7, 'DD/MM');
    end;
  end loop;
  perform set_config('torim.silent', '', true);

  if v_made > 0 then
    perform send_push(customer_tokens(p_shop_id, v_user, p_customer_phone), 'נקבעו לך תורים קבועים ✓',
      v_made || ' תורים ' || case when p_every_weeks = 1 then 'כל יום ' else 'כל ' || p_every_weeks || ' שבועות ביום ' end
      || (array['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'])[extract(dow from p_first)::int + 1]
      || ' בשעה ' || to_char(p_time, 'HH24:MI') || ' אצל ' || v_staff.name);
  end if;
  return jsonb_build_object('series_id', v_series, 'created', v_made, 'skipped', to_jsonb(v_skipped));
end;
$$;
revoke all on function public.create_series(uuid, uuid, uuid, text, text, date, time, int, int) from public, anon;
grant execute on function public.create_series(uuid, uuid, uuid, text, text, date, time, int, int) to authenticated;

-- מבטל את כל התורים העתידיים של סדרה
create or replace function public.cancel_series(p_series_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not exists (select 1 from appointment_series q join shops s on s.id = q.shop_id
                  where q.id = p_series_id and s.owner_id = auth.uid()) then raise exception 'NOT_ALLOWED'; end if;
  perform set_config('torim.silent', '1', true);
  update appointments set status = 'cancelled' where series_id = p_series_id and status = 'booked' and starts_at > now();
  get diagnostics v_n = row_count;
  perform set_config('torim.silent', '', true);
  return v_n;
end;
$$;
revoke all on function public.cancel_series(uuid) from public, anon;
grant execute on function public.cancel_series(uuid) to authenticated;

-- ההודעות האוטומטיות על שינויים לא נשלחות בזמן יצירה/ביטול של סדרה (נשלחת הודעה אחת מסכמת)
create or replace function public.on_owner_change_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_tokens text[];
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

  v_tokens := customer_tokens(new.shop_id, new.customer_id, new.customer_phone);
  if tg_op = 'INSERT' and new.status = 'booked' then
    perform send_push(v_tokens, 'נקבע לך תור ✓',
      new.service_name || ' ' || il_day(new.starts_at) || ' בשעה ' || il_time(new.starts_at) || ' אצל ' || new.staff_name);
  elsif tg_op = 'UPDATE' and old.status = 'booked' and new.status = 'cancelled' and old.starts_at > now() then
    perform send_push(v_tokens, 'התור שלך בוטל',
      'התור ' || il_day(old.starts_at) || ' בשעה ' || il_time(old.starts_at) || ' בוטל. לקביעת תור חדש היכנסו לאפליקציה.');
  elsif tg_op = 'UPDATE' and new.status = 'booked'
        and (new.starts_at is distinct from old.starts_at or new.staff_id is distinct from old.staff_id) then
    perform send_push(v_tokens, 'התור שלך עודכן',
      'התור החדש: ' || il_day(new.starts_at) || ' בשעה ' || il_time(new.starts_at) || ' אצל ' || new.staff_name);
  end if;
  return new;
end;
$$;
