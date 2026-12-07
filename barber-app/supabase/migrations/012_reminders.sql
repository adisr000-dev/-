-- 012: הודעות ללקוחות
--   • תזכורת יום לפני התור ושעה לפני התור (רץ אוטומטית כל 5 דקות)
--   • הודעה ללקוח כשבעל העסק קובע לו תור, מזיז אותו או מבטל אותו
--   • הודעה אישית מבעל העסק ללקוח מסוים (מתוך כרטיס הלקוח)
-- אפשר לכבות תזכורות לעסק מסוים בדף הניהול הראשי (features.reminders = false)

create extension if not exists pg_cron;

alter table public.appointments add column if not exists reminded_day  boolean not null default false;
alter table public.appointments add column if not exists reminded_hour boolean not null default false;

-- כל הטלפונים של לקוח בעסק: לפי החשבון שקבע את התור, או לפי מספר הטלפון שלו ברשימת הלקוחות
create or replace function public.customer_tokens(p_shop uuid, p_customer uuid, p_phone text) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct t.token), '{}')
    from push_tokens t
   where t.shop_id = p_shop
     and t.user_id in (
       select p_customer where p_customer is not null
       union
       select c.user_id from shop_customers c
        where c.shop_id = p_shop and c.user_id is not null and p_phone is not null and c.phone_key = phone_key(p_phone));
$$;
revoke all on function public.customer_tokens(uuid, uuid, text) from public, anon, authenticated;

-- "היום" / "מחר" / "ביום שלישי 9 בדצמבר"
create or replace function public.il_day(t timestamptz) returns text language sql stable as $$
  select case (t at time zone 'Asia/Jerusalem')::date - (now() at time zone 'Asia/Jerusalem')::date
           when 0 then 'היום'
           when 1 then 'מחר'
           else 'ביום ' || (array['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'])[extract(dow from t at time zone 'Asia/Jerusalem')::int + 1]
                || ' ' || public.he_date((t at time zone 'Asia/Jerusalem')::date)
         end
$$;

-- תזכורות: נקרא כל 5 דקות
create or replace function public.send_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare
  a record;
begin
  -- יום לפני (רק לתורים שנקבעו לפחות 6 שעות מראש)
  for a in
    select ap.*, s.name as shop_name from appointments ap join shops s on s.id = ap.shop_id
     where ap.status = 'booked' and ap.kind = 'booking' and not ap.reminded_day
       and ap.starts_at > now() + interval '2 hours' and ap.starts_at <= now() + interval '24 hours'
       and coalesce(s.features ->> 'reminders', '') <> 'false'
  loop
    update appointments set reminded_day = true where id = a.id;
    if a.created_at <= a.starts_at - interval '6 hours' then
      perform send_push(customer_tokens(a.shop_id, a.customer_id, a.customer_phone),
        'תזכורת לתור ב' || a.shop_name,
        a.service_name || ' ' || il_day(a.starts_at) || ' בשעה ' || il_time(a.starts_at) || ' אצל ' || a.staff_name);
    end if;
  end loop;

  -- שעה לפני (רק לתורים שנקבעו לפחות 90 דקות מראש)
  for a in
    select ap.*, s.name as shop_name from appointments ap join shops s on s.id = ap.shop_id
     where ap.status = 'booked' and ap.kind = 'booking' and not ap.reminded_hour
       and ap.starts_at > now() and ap.starts_at <= now() + interval '60 minutes'
       and coalesce(s.features ->> 'reminders', '') <> 'false'
  loop
    update appointments set reminded_hour = true where id = a.id;
    if a.created_at <= a.starts_at - interval '90 minutes' then
      perform send_push(customer_tokens(a.shop_id, a.customer_id, a.customer_phone),
        'התור שלך בעוד שעה ⏰',
        a.service_name || ' בשעה ' || il_time(a.starts_at) || ' אצל ' || a.staff_name || ' · ' || a.shop_name);
    end if;
  end loop;
end;
$$;
revoke all on function public.send_reminders() from public, anon, authenticated;

-- תור שזז לשעה אחרת → התזכורות נשלחות מחדש לפי השעה החדשה
create or replace function public.reset_reminders() returns trigger language plpgsql as $$
begin
  if new.starts_at is distinct from old.starts_at then
    new.reminded_day := false;
    new.reminded_hour := false;
  end if;
  return new;
end;
$$;
drop trigger if exists appointments_reset_reminders on public.appointments;
create trigger appointments_reset_reminders before update on public.appointments
  for each row execute function public.reset_reminders();

-- בעל העסק קבע / הזיז / ביטל תור → הודעה ללקוח
-- (שינויים שהלקוח עושה בעצמו לא שולחים לו הודעה)
create or replace function public.on_owner_change_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_tokens text[];
begin
  if new.kind <> 'booking' then return new; end if;
  select owner_id into v_owner from shops where id = new.shop_id;
  if auth.uid() is null or auth.uid() is distinct from v_owner then return new; end if;
  if tg_op = 'UPDATE' then
    -- אישור בקשה לשינוי תור כבר שולח הודעה משלו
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
drop trigger if exists appointments_owner_push on public.appointments;
create trigger appointments_owner_push after insert or update on public.appointments
  for each row execute function public.on_owner_change_push();

-- הודעה אישית מבעל העסק ללקוח. מחזיר כמה טלפונים קיבלו (0 = ללקוח אין את האפליקציה)
create or replace function public.send_customer_message(p_shop_id uuid, p_key text, p_title text, p_body text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_tokens text[];
begin
  if not exists (select 1 from shops where id = p_shop_id and owner_id = auth.uid()) then raise exception 'NOT_ALLOWED'; end if;
  if length(trim(coalesce(p_body, ''))) < 1 then raise exception 'BAD_NAME'; end if;
  select array(select t.token from push_tokens t join shop_customers c on c.user_id = t.user_id and c.shop_id = t.shop_id
                where c.shop_id = p_shop_id and c.phone_key = p_key) into v_tokens;
  perform send_push(v_tokens, coalesce(nullif(trim(p_title), ''), (select name from shops where id = p_shop_id)), trim(p_body));
  return coalesce(array_length(v_tokens, 1), 0);
end;
$$;
revoke all on function public.send_customer_message(uuid, text, text, text) from public, anon;
grant execute on function public.send_customer_message(uuid, text, text, text) to authenticated;

-- מפעילים את התזכורות כל 5 דקות
select cron.unschedule(jobid) from cron.job where jobname = 'torim-reminders';
select cron.schedule('torim-reminders', '*/5 * * * *', 'select public.send_reminders()');
