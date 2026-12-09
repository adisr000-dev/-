-- 021: בעל העסק בוחר לכל תזכורת אם היא יוצאת בפוש או ב-SMS, ומתי יוצאת התזכורת השנייה (שעה / חצי שעה לפני)
--   ברירת מחדל: יום לפני — פוש, חצי שעה לפני — SMS
--   פוש ללקוח בלי האפליקציה → SMS. SMS כשה-SMS כבוי אצל העסק או שאין נייד → פוש

alter table public.shops add column if not exists remind_day_channel  text not null default 'push';
alter table public.shops add column if not exists remind_soon_channel text not null default 'sms';
alter table public.shops add column if not exists remind_soon_min     int  not null default 30;
do $$ begin
  alter table public.shops add constraint shops_remind_day_channel_check  check (remind_day_channel in ('push', 'sms'));
  alter table public.shops add constraint shops_remind_soon_channel_check check (remind_soon_channel in ('push', 'sms'));
  alter table public.shops add constraint shops_remind_soon_min_check     check (remind_soon_min in (30, 60));
exception when duplicate_object then null; end $$;

-- הנוסח של התזכורת השנייה: #בעוד# = "חצי שעה" / "שעה"
alter table public.shops alter column msg_hour set default 'היי #שם#, התור שלך בעוד #בעוד#, בשעה #שעה# אצל #צוות#. מחכים לך!';
update public.shops set msg_hour = 'היי #שם#, התור שלך בעוד #בעוד#, בשעה #שעה# אצל #צוות#. מחכים לך!'
 where msg_hour = 'היי #שם#, התור שלך בעוד שעה, בשעה #שעה# אצל #צוות#. מחכים לך!';

-- הודעה ללקוח בערוץ שנבחר (עם גיבוי לערוץ השני)
create or replace function public.notify_customer_via(p_shop uuid, p_customer uuid, p_phone text, p_title text, p_body text, p_channel text)
returns void language plpgsql security definer set search_path = public as $$
declare v_tokens text[] := customer_tokens(p_shop, p_customer, p_phone);
begin
  if p_channel = 'sms' then
    if send_sms(p_shop, p_phone, p_body) then return; end if;
    if array_length(v_tokens, 1) is not null then perform send_push(v_tokens, p_title, p_body); end if;
  else
    if array_length(v_tokens, 1) is not null then
      perform send_push(v_tokens, p_title, p_body);
    else
      perform send_sms(p_shop, p_phone, p_body);
    end if;
  end if;
end;
$$;
revoke all on function public.notify_customer_via(uuid, uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.send_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare
  a appointments%rowtype;
  s shops%rowtype;
  v_quiet boolean := quiet_now();
  v_in text;
begin
  -- יום לפני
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
      perform notify_customer_via(a.shop_id, a.customer_id, a.customer_phone,
        'תזכורת לתור ב' || s.name, fill_msg(s.msg_day, a, s.name), s.remind_day_channel);
    end if;
  end loop;

  -- חצי שעה / שעה לפני
  for a in
    select ap.* from appointments ap join shops sh on sh.id = ap.shop_id
     where ap.status = 'booked' and ap.kind = 'booking' and not ap.reminded_hour
       and ap.starts_at > now() and ap.starts_at <= now() + make_interval(mins => sh.remind_soon_min)
       and coalesce(sh.features ->> 'reminders', '') <> 'false'
       and not (v_quiet and sh.no_shabbat_msgs)
  loop
    select * into s from shops where id = a.shop_id;
    update appointments set reminded_hour = true where id = a.id;
    v_in := case when s.remind_soon_min = 30 then 'חצי שעה' else 'שעה' end;
    -- רק לתור שנקבע מספיק זמן מראש (לא מי שקבע הרגע)
    if a.created_at <= a.starts_at - make_interval(mins => s.remind_soon_min + 30) then
      perform notify_customer_via(a.shop_id, a.customer_id, a.customer_phone,
        'התור שלך בעוד ' || v_in || ' ⏰', replace(fill_msg(s.msg_hour, a, s.name), '#בעוד#', v_in), s.remind_soon_channel);
    end if;
  end loop;
end;
$$;
revoke all on function public.send_reminders() from public, anon, authenticated;
