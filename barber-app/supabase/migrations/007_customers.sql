-- =========================================================
-- עדכון 007: מאגר לקוחות של המספרה
-- כל מי שנרשם באפליקציה או קבע תור נכנס לרשימה, עם הערות וחסימה.
-- מריצים פעם אחת ב-Supabase → SQL Editor. בטוח להריץ שוב.
-- =========================================================

-- טלפון "נקי" להשוואה: רק ספרות, ו-972 בהתחלה הופך ל-0
create or replace function public.phone_key(p text) returns text
language sql immutable as $$
  select case when d like '972%' then '0' || substr(d, 4) else d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;

create table if not exists public.shop_customers (
  shop_id    uuid not null references public.shops(id) on delete cascade,
  phone_key  text not null,
  name       text not null default '',
  phone      text not null default '',
  user_id    uuid references auth.users(id) on delete set null,
  note       text not null default '',
  blocked    boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (shop_id, phone_key)
);

grant select, insert, update, delete on public.shop_customers to authenticated;
alter table public.shop_customers enable row level security;
drop policy if exists "shop_customers owner" on public.shop_customers;
create policy "shop_customers owner" on public.shop_customers for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

-- כל תור חדש של לקוח מוסיף אותו למאגר (אם הוא עוד לא שם)
create or replace function public.add_customer_from_booking() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'booking' and phone_key(new.customer_phone) <> '' then
    insert into shop_customers (shop_id, phone_key, name, phone, user_id)
    values (new.shop_id, phone_key(new.customer_phone), new.customer_name, new.customer_phone, new.customer_id)
    on conflict (shop_id, phone_key) do update
      set user_id = coalesce(shop_customers.user_id, excluded.user_id),
          name = case when shop_customers.name = '' then excluded.name else shop_customers.name end;
  end if;
  return new;
end;
$$;
drop trigger if exists appointments_add_customer on public.appointments;
create trigger appointments_add_customer after insert on public.appointments
  for each row execute function public.add_customer_from_booking();

-- לקוח שנכנס לאפליקציה של המספרה נרשם במאגר שלה (גם בלי לקבוע תור)
create or replace function public.register_shop_customer(p_shop_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name  text;
  v_phone text;
  v_email text;
begin
  if auth.uid() is null then return; end if;
  if exists (select 1 from shops where id = p_shop_id and owner_id = auth.uid()) then return; end if;
  select p.full_name, p.phone into v_name, v_phone from profiles p where p.id = auth.uid() and p.role = 'customer';
  if not found then return; end if;
  select email into v_email from auth.users where id = auth.uid();
  if coalesce(v_phone, '') = '' and v_email like '%@phone.invalid' then v_phone := split_part(v_email, '@', 1); end if;
  if phone_key(v_phone) = '' then return; end if;
  insert into shop_customers (shop_id, phone_key, name, phone, user_id)
  values (p_shop_id, phone_key(v_phone), coalesce(v_name, ''), v_phone, auth.uid())
  on conflict (shop_id, phone_key) do update
    set user_id = coalesce(shop_customers.user_id, excluded.user_id),
        name = case when shop_customers.name = '' then excluded.name else shop_customers.name end;
end;
$$;
revoke all on function public.register_shop_customer(uuid) from public;
grant execute on function public.register_shop_customer(uuid) to authenticated;

-- הלקוחות שכבר קבעו תורים בעבר נכנסים למאגר (השם מהתור האחרון)
insert into public.shop_customers (shop_id, phone_key, name, phone, user_id)
select distinct on (a.shop_id, public.phone_key(a.customer_phone))
       a.shop_id, public.phone_key(a.customer_phone), a.customer_name, a.customer_phone, a.customer_id
  from public.appointments a
 where a.kind = 'booking' and public.phone_key(a.customer_phone) <> ''
 order by a.shop_id, public.phone_key(a.customer_phone), a.starts_at desc
on conflict (shop_id, phone_key) do nothing;

-- רשימת הלקוחות לבעל המספרה, עם מספר תורים, ביקור אחרון ותור הבא
create or replace function public.shop_customer_list(p_shop_id uuid)
returns table (phone_key text, name text, phone text, note text, blocked boolean, registered boolean,
               created_at timestamptz, visits int, last_visit timestamptz, next_visit timestamptz)
language sql stable security definer set search_path = public as $$
  select c.phone_key, c.name, c.phone, c.note, c.blocked, c.user_id is not null, c.created_at,
         coalesce(x.visits, 0), x.last_visit, x.next_visit
    from shop_customers c
    left join lateral (
      select count(*) filter (where a.status = 'booked' and a.starts_at <= now())::int as visits,
             max(a.starts_at) filter (where a.status = 'booked' and a.starts_at <= now()) as last_visit,
             min(a.starts_at) filter (where a.status = 'booked' and a.starts_at > now()) as next_visit
        from appointments a
       where a.shop_id = c.shop_id and a.kind = 'booking' and phone_key(a.customer_phone) = c.phone_key
    ) x on true
   where c.shop_id = p_shop_id
     and exists (select 1 from shops s where s.id = p_shop_id and s.owner_id = auth.uid())
   order by c.name;
$$;
revoke all on function public.shop_customer_list(uuid) from public;
grant execute on function public.shop_customer_list(uuid) to authenticated;

-- תיק לקוח: כל התורים שלו (עבר, עתיד ובוטלו)
create or replace function public.shop_customer_history(p_shop_id uuid, p_key text)
returns setof public.appointments
language sql stable security definer set search_path = public as $$
  select a.* from appointments a
   where a.shop_id = p_shop_id and a.kind = 'booking' and phone_key(a.customer_phone) = p_key
     and exists (select 1 from shops s where s.id = p_shop_id and s.owner_id = auth.uid())
   order by a.starts_at desc
   limit 500;
$$;
revoke all on function public.shop_customer_history(uuid, text) from public;
grant execute on function public.shop_customer_history(uuid, text) to authenticated;

-- ביטול כל התורים העתידיים של לקוח. מחזיר כמה בוטלו
create or replace function public.cancel_customer_future(p_shop_id uuid, p_key text) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not exists (select 1 from shops s where s.id = p_shop_id and s.owner_id = auth.uid()) then
    raise exception 'NOT_ALLOWED';
  end if;
  update appointments set status = 'cancelled'
   where shop_id = p_shop_id and kind = 'booking' and status = 'booked'
     and starts_at > now() and phone_key(customer_phone) = p_key;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.cancel_customer_future(uuid, text) from public;
grant execute on function public.cancel_customer_future(uuid, text) to authenticated;

-- קביעת תור על ידי לקוח — עכשיו גם בודק שהלקוח לא חסום
create or replace function public.book_appointment(
  p_shop_id uuid, p_service_id uuid, p_staff_id uuid, p_starts_at timestamptz,
  p_customer_name text, p_customer_phone text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_service   services%rowtype;
  v_staff     staff%rowtype;
  v_local     timestamp;
  v_end       timestamptz;
  v_end_local timestamp;
  v_dow       int;
  v_assigned  boolean;
  v_general   boolean;
  v_is_open   boolean;
  v_open      time;
  v_close     time;
  v_tried     int := 0;
  v_outside   int := 0;
  v_id        uuid;
begin
  select * into v_service from services
   where id = p_service_id and shop_id = p_shop_id and active;
  if not found then raise exception 'SERVICE_NOT_FOUND'; end if;

  if p_starts_at < now() then raise exception 'IN_THE_PAST'; end if;
  if p_starts_at > now() + interval '60 days' then raise exception 'TOO_FAR'; end if;
  if p_customer_phone is null or trim(p_customer_phone) !~ '^[0-9+\- ]{9,15}$' then raise exception 'BAD_PHONE'; end if;
  -- לקוח שבעל המספרה חסם לא יכול לקבוע תור בעצמו
  if exists (select 1 from shop_customers c where c.shop_id = p_shop_id and c.blocked
             and (c.phone_key = phone_key(p_customer_phone) or (auth.uid() is not null and c.user_id = auth.uid()))) then
    raise exception 'CUSTOMER_BLOCKED';
  end if;

  v_local     := p_starts_at at time zone 'Asia/Jerusalem';
  v_dow       := extract(dow from v_local)::int;
  v_assigned  := exists (select 1 from service_staff where service_id = v_service.id);
  -- "כללי" = איש צוות שלא שויך לאף שירות. שירות בלי שיוך מבוצע על ידי אנשי הצוות הכלליים
  -- (מי ששויך לשירותים מסוימים, כמו נופר ללייזר, מבצע רק אותם). אם אין כלליים — כולם
  v_general   := exists (select 1 from staff t where t.shop_id = p_shop_id and t.active
                         and not exists (select 1 from service_staff ss where ss.staff_id = t.id));

  if p_staff_id is not null then
    if not exists (select 1 from staff where id = p_staff_id and shop_id = p_shop_id and active) then
      raise exception 'STAFF_NOT_FOUND';
    end if;
    if (v_assigned and not exists (select 1 from service_staff where service_id = v_service.id and staff_id = p_staff_id))
       or (not v_assigned and v_general and exists (select 1 from service_staff where staff_id = p_staff_id)) then
      raise exception 'STAFF_NOT_FOR_SERVICE';
    end if;
  end if;

  for v_staff in
    select * from staff t
     where t.shop_id = p_shop_id and t.active
       and (p_staff_id is null or t.id = p_staff_id)
       and (
         (v_assigned and exists (select 1 from service_staff ss where ss.service_id = v_service.id and ss.staff_id = t.id))
         or (not v_assigned and (not v_general or not exists (select 1 from service_staff ss where ss.staff_id = t.id)))
       )
     order by t.sort, t.created_at
  loop
    v_tried := v_tried + 1;

    -- משך התור: זמן אישי של איש הצוות לשירות הזה אם הוגדר, אחרת משך השירות
    v_end := p_starts_at + make_interval(mins => coalesce(
      (select d.duration_min from service_durations d where d.service_id = v_service.id and d.staff_id = v_staff.id),
      v_service.duration_min));
    v_end_local := v_end at time zone 'Asia/Jerusalem';

    -- השעות של איש הצוות: אישיות אם הוגדרו, אחרת של המספרה
    if exists (select 1 from staff_hours where staff_id = v_staff.id) then
      select h.is_open, h.open_time, h.close_time into v_is_open, v_open, v_close
        from staff_hours h where h.staff_id = v_staff.id and h.weekday = v_dow;
    else
      select h.is_open, h.open_time, h.close_time into v_is_open, v_open, v_close
        from working_hours h where h.shop_id = p_shop_id and h.weekday = v_dow;
    end if;
    if not found or not v_is_open
       or v_local::time < v_open or v_end_local::time > v_close
       or v_end_local::date <> v_local::date then
      v_outside := v_outside + 1;
      continue;
    end if;

    begin
      insert into appointments (shop_id, service_id, service_name, staff_id, staff_name,
                                customer_id, customer_name, customer_phone, starts_at, ends_at)
      values (p_shop_id, v_service.id, v_service.name, v_staff.id, v_staff.name,
              auth.uid(), trim(p_customer_name), trim(p_customer_phone), p_starts_at, v_end)
      returning id into v_id;
      return v_id;
    exception when exclusion_violation then
      -- תפוס — מנסים את איש הצוות הבא
    end;
  end loop;

  if v_tried = 0 then raise exception 'STAFF_NOT_FOUND'; end if;
  if v_outside = v_tried then raise exception 'OUTSIDE_HOURS'; end if;
  raise exception 'SLOT_TAKEN';
end;
$$;

revoke all on function public.book_appointment(uuid, uuid, uuid, timestamptz, text, text) from public;
grant execute on function public.book_appointment(uuid, uuid, uuid, timestamptz, text, text) to anon, authenticated;
