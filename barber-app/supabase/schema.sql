-- =========================================================
-- תור לספר — מבנה מסד הנתונים (Supabase / Postgres)
-- מריצים פעם אחת: Supabase → SQL Editor → מדביקים הכל → Run
-- =========================================================

create extension if not exists btree_gist;

-- ---------- פרופילים: כל משתמש הוא לקוח או ספר ----------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  role        text not null default 'customer' check (role in ('customer','barber')),
  full_name   text,
  phone       text,
  created_at  timestamptz not null default now()
);

-- ---------- מספרות (כל ספר/מספרה = עסק אחד במערכת) ----------
create table public.shops (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null unique references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 60),
  slug        text not null unique check (slug ~ '^[a-z0-9-]{3,30}$'),
  phone       text,
  address     text,
  about       text,
  instagram   text,
  whatsapp    text,
  logo_url    text,
  cover_url   text,
  created_at  timestamptz not null default now()
);

-- ---------- אנשי צוות (ספרים במספרה) ----------
create table public.staff (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  photo_url   text,
  active      boolean not null default true,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);
create index on public.staff (shop_id);

-- ---------- גלריית עבודות ----------
create table public.gallery (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  url         text not null,
  created_at  timestamptz not null default now()
);
create index on public.gallery (shop_id, created_at desc);

-- ---------- שירותים (תספורת, זקן וכו') ----------
create table public.services (
  id            uuid primary key default gen_random_uuid(),
  shop_id       uuid not null references public.shops(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 60),
  duration_min  int  not null check (duration_min between 5 and 480),
  price         numeric(8,2) not null default 0 check (price >= 0),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
create index on public.services (shop_id);

-- ---------- שעות פעילות (0=ראשון ... 6=שבת) ----------
create table public.working_hours (
  shop_id    uuid not null references public.shops(id) on delete cascade,
  weekday    smallint not null check (weekday between 0 and 6),
  is_open    boolean not null default true,
  open_time  time not null default '09:00',
  close_time time not null default '19:00',
  primary key (shop_id, weekday),
  check (close_time > open_time)
);

-- ---------- תורים ----------
create table public.appointments (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.shops(id) on delete cascade,
  service_id      uuid references public.services(id) on delete set null,
  service_name    text not null,
  staff_id        uuid not null references public.staff(id),
  staff_name      text not null,
  customer_id     uuid references auth.users(id) on delete set null,
  customer_name   text not null check (char_length(customer_name) between 2 and 60),
  customer_phone  text not null,
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  status          text not null default 'booked' check (status in ('booked','cancelled')),
  -- booking = תור של לקוח, block = חסימה ("תור שמור") שבעל המספרה יצר
  kind            text not null default 'booking' constraint appointments_kind_check check (kind in ('booking','block')),
  created_at      timestamptz not null default now(),
  check (ends_at > starts_at),
  constraint appointments_customer_phone_check check (kind = 'block' or customer_phone ~ '^[0-9+\- ]{9,15}$'),
  -- מונע שני תורים חופפים אצל אותו איש צוות
  exclude using gist (staff_id with =, tstzrange(starts_at, ends_at) with &&)
    where (status = 'booked')
);
create index on public.appointments (shop_id, starts_at);
create index on public.appointments (customer_id, starts_at);
create index appointments_shop_name_idx on public.appointments (shop_id, customer_name);


-- גישה לטבלאות דרך האפליקציה (מה שמותר בפועל נקבע בכללי ה-RLS למטה)
grant usage on schema public to anon, authenticated;
grant select on public.shops, public.services, public.working_hours, public.staff, public.gallery to anon, authenticated;
grant insert, update, delete on public.services, public.working_hours, public.staff, public.gallery, public.appointments to authenticated;
grant select on public.appointments, public.profiles to authenticated;
grant update on public.shops to authenticated;

-- =========================================================
-- הרשאות (RLS): כל ספר רואה ועורך רק את הנתונים שלו
-- =========================================================
alter table public.profiles      enable row level security;
alter table public.shops         enable row level security;
alter table public.staff         enable row level security;
alter table public.gallery       enable row level security;
alter table public.services      enable row level security;
alter table public.working_hours enable row level security;
alter table public.appointments  enable row level security;

-- פרופיל: כל משתמש רואה ועורך רק את עצמו
create policy "profiles self read"   on public.profiles for select using (id = auth.uid());
create policy "profiles self update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- מספרות: כולם יכולים לראות פרטים בסיסיים (לדף ההזמנה), רק הבעלים עורך.
-- פתיחת מספרה חדשה — רק אתה, דרך הפונקציה create_shop (ראו SETUP.md)
create policy "shops public read"  on public.shops for select using (true);
create policy "shops owner update" on public.shops for update using (owner_id = auth.uid());

-- לקוח יכול לעדכן רק שם וטלפון בפרופיל, לא את התפקיד
revoke update on public.profiles from anon, authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- שירותים ושעות: קריאה ציבורית, עריכה רק לבעלים
create policy "services public read" on public.services for select using (true);
create policy "services owner write" on public.services for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

create policy "staff public read" on public.staff for select using (true);
create policy "staff owner write" on public.staff for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

create policy "gallery public read" on public.gallery for select using (true);
create policy "gallery owner write" on public.gallery for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

create policy "hours public read" on public.working_hours for select using (true);
create policy "hours owner write" on public.working_hours for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

-- תורים: הספר רואה ועורך את התורים במספרה שלו; לקוח רואה רק את התורים שלו
-- (לקוחות קובעים ומבטלים דרך הפונקציות book_appointment / cancel_my_appointment)
create policy "appointments customer read" on public.appointments for select
  using (customer_id = auth.uid());
create policy "appointments owner all" on public.appointments for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

-- =========================================================
-- פונקציות ציבוריות לדף ההזמנה
-- =========================================================

-- שעות תפוסות ביום מסוים (בלי שמות/טלפונים של לקוחות)
create or replace function public.get_busy_slots(p_shop_id uuid, p_from timestamptz, p_to timestamptz)
returns table (staff_id uuid, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.staff_id, a.starts_at, a.ends_at
  from appointments a
  where a.shop_id = p_shop_id and a.status = 'booked'
    and a.starts_at < p_to and a.ends_at > p_from
  order by a.starts_at;
$$;

-- קביעת תור על ידי לקוח (בודק שעות פעילות וחפיפות).
-- p_staff_id ריק = "תמצא לי תור מהיר": התור משובץ לאיש הצוות הראשון שפנוי בשעה הזו
create or replace function public.book_appointment(
  p_shop_id uuid, p_service_id uuid, p_staff_id uuid, p_starts_at timestamptz,
  p_customer_name text, p_customer_phone text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_service services%rowtype;
  v_hours   working_hours%rowtype;
  v_staff   staff%rowtype;
  v_local   timestamp;
  v_end     timestamptz;
  v_id      uuid;
begin
  select * into v_service from services
   where id = p_service_id and shop_id = p_shop_id and active;
  if not found then raise exception 'SERVICE_NOT_FOUND'; end if;

  if p_starts_at < now() then raise exception 'IN_THE_PAST'; end if;
  if p_starts_at > now() + interval '60 days' then raise exception 'TOO_FAR'; end if;

  v_end   := p_starts_at + make_interval(mins => v_service.duration_min);
  v_local := p_starts_at at time zone 'Asia/Jerusalem';

  select * into v_hours from working_hours
   where shop_id = p_shop_id and weekday = extract(dow from v_local)::int;
  if not found or not v_hours.is_open
     or v_local::time < v_hours.open_time
     or (v_end at time zone 'Asia/Jerusalem')::time > v_hours.close_time
     or (v_end at time zone 'Asia/Jerusalem')::date <> v_local::date then
    raise exception 'OUTSIDE_HOURS';
  end if;

  for v_staff in
    select * from staff
     where shop_id = p_shop_id and active and (p_staff_id is null or id = p_staff_id)
     order by sort, created_at
  loop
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

  if p_staff_id is not null and not exists (select 1 from staff where id = p_staff_id and shop_id = p_shop_id and active) then
    raise exception 'STAFF_NOT_FOUND';
  end if;
  raise exception 'SLOT_TAKEN';
end;
$$;

-- ביטול תור על ידי הלקוח שקבע אותו (רק תור עתידי)
create or replace function public.cancel_my_appointment(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update appointments set status = 'cancelled'
   where id = p_id and customer_id = auth.uid() and status = 'booked' and starts_at > now();
  if not found then raise exception 'CANNOT_CANCEL'; end if;
end;
$$;

-- כל התורים של הלקוח המחובר (עתידיים, שעברו ושבוטלו), כולל שם המספרה
create or replace function public.my_appointments()
returns table (id uuid, starts_at timestamptz, ends_at timestamptz, service_name text, staff_name text, status text,
               shop_name text, shop_slug text, shop_address text, shop_phone text)
language sql stable security definer set search_path = public as $$
  select a.id, a.starts_at, a.ends_at, a.service_name, a.staff_name, a.status, s.name, s.slug, s.address, s.phone
  from appointments a join shops s on s.id = a.shop_id
  where a.customer_id = auth.uid()
  order by a.starts_at desc
  limit 200;
$$;

revoke all on function public.cancel_my_appointment(uuid) from public;
revoke all on function public.my_appointments() from public;
grant execute on function public.cancel_my_appointment(uuid) to authenticated;
grant execute on function public.my_appointments() to authenticated;

revoke all on function public.get_busy_slots(uuid, timestamptz, timestamptz) from public;
revoke all on function public.book_appointment(uuid, uuid, uuid, timestamptz, text, text) from public;
grant execute on function public.get_busy_slots(uuid, timestamptz, timestamptz) to anon, authenticated;
grant execute on function public.book_appointment(uuid, uuid, uuid, timestamptz, text, text) to anon, authenticated;

-- =========================================================
-- כשספר יוצר מספרה: שעות ברירת מחדל (א'-ה' 9-19, ו' 8-14, שבת סגור)
-- =========================================================
create or replace function public.seed_shop_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into working_hours (shop_id, weekday, is_open, open_time, close_time) values
    (new.id, 0, true,  '09:00', '19:00'),
    (new.id, 1, true,  '09:00', '19:00'),
    (new.id, 2, true,  '09:00', '19:00'),
    (new.id, 3, true,  '09:00', '19:00'),
    (new.id, 4, true,  '09:00', '19:00'),
    (new.id, 5, true,  '08:00', '14:00'),
    (new.id, 6, false, '09:00', '19:00');
  insert into staff (shop_id, name) values (new.id, new.name);
  insert into services (shop_id, name, duration_min, price) values
    (new.id, 'תספורת גבר', 30, 70),
    (new.id, 'תספורת + זקן', 45, 100),
    (new.id, 'סידור זקן', 15, 40);
  return new;
end;
$$;

create trigger shops_seed_defaults after insert on public.shops
  for each row execute function public.seed_shop_defaults();

-- =========================================================
-- כשמשתמש נרשם: יוצרים לו פרופיל לפי מה שבחר (לקוח / ספר)
-- =========================================================
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- כל מי שנרשם דרך האפליקציה הוא לקוח. ספרים נוצרים רק עם create_shop
  insert into profiles (id, role, full_name, phone) values (
    new.id,
    'customer',
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'phone'), '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- =========================================================
-- פתיחת מספרה ללקוח עסקי חדש — רק אתה מריץ את זה (SQL Editor)
-- 1. Authentication → Users → Add user: אימייל וסיסמה לבעל העסק
--    (מסמנים Auto Confirm User)
-- 2. select create_shop('dani@dani-barber.app', 'המספרה של דני', 'dani-barber', '050-1234567', 'הרצל 1, תל אביב');
-- =========================================================
create or replace function public.create_shop(
  p_owner_email text, p_name text, p_slug text, p_phone text default null, p_address text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_shop uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(p_owner_email);
  if v_user is null then raise exception 'USER_NOT_FOUND: צרו קודם משתמש עם האימייל %', p_owner_email; end if;
  update profiles set role = 'barber' where id = v_user;
  insert into shops (owner_id, name, slug, phone, address)
  values (v_user, p_name, lower(p_slug), p_phone, p_address)
  returning id into v_shop;
  return v_shop;
end;
$$;
revoke all on function public.create_shop(text, text, text, text, text) from public, anon, authenticated;

-- =========================================================
-- תמונות (לוגו, תמונת רקע, גלריה, צוות) — Supabase Storage
-- כל מספרה מעלה רק לתיקייה שלה: shop-media/<shop_id>/...
-- =========================================================
insert into storage.buckets (id, name, public) values ('shop-media', 'shop-media', true)
  on conflict (id) do nothing;

create policy "shop media owner insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-media' and (storage.foldername(name))[1] in
    (select id::text from public.shops where owner_id = auth.uid()));
create policy "shop media owner update" on storage.objects for update to authenticated
  using (bucket_id = 'shop-media' and (storage.foldername(name))[1] in
    (select id::text from public.shops where owner_id = auth.uid()));
create policy "shop media owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'shop-media' and (storage.foldername(name))[1] in
    (select id::text from public.shops where owner_id = auth.uid()));

-- =========================================================
-- עדכון 003: קטגוריות שירותים, מי מבצע כל שירות, ושעות עבודה לכל איש צוות
-- מריצים פעם אחת ב-Supabase → SQL Editor. בטוח להריץ שוב.
-- =========================================================

-- קטגוריה לשירות (למשל "מספרה", "קליניקה"). ריק = בלי קטגוריה
alter table public.services add column if not exists category text;
alter table public.services drop constraint if exists services_category_check;
alter table public.services add constraint services_category_check check (category is null or char_length(category) <= 40);

-- מי מבצע כל שירות. שירות בלי אף שורה כאן = כל הצוות מבצע אותו
create table if not exists public.service_staff (
  shop_id    uuid not null references public.shops(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  staff_id   uuid not null references public.staff(id) on delete cascade,
  primary key (service_id, staff_id)
);

-- שעות עבודה אישיות. איש צוות בלי שורות כאן = עובד לפי שעות המספרה
create table if not exists public.staff_hours (
  shop_id    uuid not null references public.shops(id) on delete cascade,
  staff_id   uuid not null references public.staff(id) on delete cascade,
  weekday    smallint not null check (weekday between 0 and 6),
  is_open    boolean not null default true,
  open_time  time not null default '09:00',
  close_time time not null default '19:00',
  primary key (staff_id, weekday),
  check (close_time > open_time)
);

grant select on public.service_staff, public.staff_hours to anon, authenticated;
grant insert, update, delete on public.service_staff, public.staff_hours to authenticated;
alter table public.service_staff enable row level security;
alter table public.staff_hours   enable row level security;

drop policy if exists "service_staff public read" on public.service_staff;
drop policy if exists "service_staff owner write" on public.service_staff;
create policy "service_staff public read" on public.service_staff for select using (true);
create policy "service_staff owner write" on public.service_staff for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (
    exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid())
    and exists (select 1 from public.staff t where t.id = staff_id and t.shop_id = service_staff.shop_id)
    and exists (select 1 from public.services v where v.id = service_id and v.shop_id = service_staff.shop_id)
  );

drop policy if exists "staff_hours public read" on public.staff_hours;
drop policy if exists "staff_hours owner write" on public.staff_hours;
create policy "staff_hours public read" on public.staff_hours for select using (true);
create policy "staff_hours owner write" on public.staff_hours for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (
    exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid())
    and exists (select 1 from public.staff t where t.id = staff_id and t.shop_id = staff_hours.shop_id)
  );

-- קביעת תור על ידי לקוח — עכשיו לפי מי שמבצע את השירות ולפי השעות של כל איש צוות.
-- p_staff_id ריק = "תמצא לי תור מהיר": התור משובץ לאיש הצוות הראשון (מבין מי שמבצע את השירות) שפנוי בשעה הזו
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

  v_end       := p_starts_at + make_interval(mins => v_service.duration_min);
  v_local     := p_starts_at at time zone 'Asia/Jerusalem';
  v_end_local := v_end at time zone 'Asia/Jerusalem';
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

-- =========================================================
-- עדכון 005: הערות לתורים, רשימת המתנה, הודעות ללקוחות והתראות פוש
-- מריצים פעם אחת ב-Supabase → SQL Editor. בטוח להריץ שוב.
-- =========================================================

create extension if not exists pg_net;

-- ---------- הערות של בעל המספרה על תור (הלקוח לא רואה אותן) ----------
create table if not exists public.appointment_notes (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  shop_id        uuid not null references public.shops(id) on delete cascade,
  note           text not null check (length(note) between 1 and 1000),
  updated_at     timestamptz not null default now()
);
alter table public.appointment_notes enable row level security;
drop policy if exists "notes owner all" on public.appointment_notes;
create policy "notes owner all" on public.appointment_notes for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (
    exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid())
    and exists (select 1 from public.appointments a where a.id = appointment_id and a.shop_id = appointment_notes.shop_id)
  );
grant select, insert, update, delete on public.appointment_notes to authenticated;

-- ---------- רשימת המתנה ----------
create table if not exists public.waitlist (
  id             uuid primary key default gen_random_uuid(),
  shop_id        uuid not null references public.shops(id) on delete cascade,
  customer_id    uuid default auth.uid() references auth.users(id) on delete set null,
  customer_name  text not null check (length(trim(customer_name)) >= 2),
  customer_phone text not null check (customer_phone ~ '^[0-9+\- ]{9,15}$'),
  service_id     uuid references public.services(id) on delete set null,
  service_name   text not null default '',
  staff_id       uuid references public.staff(id) on delete set null,
  from_date      date not null,
  to_date        date not null check (to_date >= from_date),
  note           text,
  status         text not null default 'waiting' check (status in ('waiting', 'done')),
  created_at     timestamptz not null default now()
);
create index if not exists waitlist_shop_idx on public.waitlist (shop_id, status, from_date);
alter table public.waitlist enable row level security;
drop policy if exists "waitlist customer insert" on public.waitlist;
drop policy if exists "waitlist customer read" on public.waitlist;
drop policy if exists "waitlist customer delete" on public.waitlist;
drop policy if exists "waitlist owner all" on public.waitlist;
create policy "waitlist customer insert" on public.waitlist for insert to authenticated
  with check (customer_id = auth.uid() and status = 'waiting');
create policy "waitlist customer read" on public.waitlist for select using (customer_id = auth.uid());
create policy "waitlist customer delete" on public.waitlist for delete using (customer_id = auth.uid());
create policy "waitlist owner all" on public.waitlist for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));
grant select, insert, update, delete on public.waitlist to authenticated;

-- ---------- הודעות מבעל המספרה ללקוחות ----------
create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  title      text not null check (length(trim(title)) between 1 and 80),
  body       text not null default '' check (length(body) <= 1000),
  popup      boolean not null default true,  -- להציג כחלון כשפותחים את האפליקציה
  push       boolean not null default true,  -- לשלוח גם התראת פוש לטלפונים
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists announcements_shop_idx on public.announcements (shop_id, created_at desc);
alter table public.announcements enable row level security;
drop policy if exists "announcements public read" on public.announcements;
drop policy if exists "announcements owner all" on public.announcements;
create policy "announcements public read" on public.announcements for select using (active);
create policy "announcements owner all" on public.announcements for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));
grant select on public.announcements to anon, authenticated;
grant insert, update, delete on public.announcements to authenticated;

-- ---------- טלפונים שמקבלים פוש ----------
create table if not exists public.push_tokens (
  token      text primary key,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  updated_at timestamptz not null default now()
);
alter table public.push_tokens enable row level security;
drop policy if exists "push tokens own" on public.push_tokens;
create policy "push tokens own" on public.push_tokens for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.push_tokens to authenticated;

-- שליחה דרך שירות הפוש החינמי של Expo
create or replace function public.send_push(p_tokens text[], p_title text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_batch text[];
  i int := 1;
begin
  if p_tokens is null or array_length(p_tokens, 1) is null then return; end if;
  while i <= array_length(p_tokens, 1) loop
    v_batch := p_tokens[i : i + 99];
    perform net.http_post(
      url     := 'https://exp.host/--/api/v2/push/send',
      body    := (select jsonb_agg(jsonb_build_object('to', t, 'title', p_title, 'body', p_body, 'sound', 'default'))
                  from unnest(v_batch) t),
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
    i := i + 100;
  end loop;
end;
$$;
revoke all on function public.send_push(text[], text, text) from public, anon, authenticated;

-- הודעה חדשה → פוש לכל הלקוחות של המספרה
create or replace function public.on_announcement_push() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.push and new.active then
    perform public.send_push(
      array(select t.token from push_tokens t join shops s on s.id = t.shop_id
             where t.shop_id = new.shop_id and t.user_id <> s.owner_id),
      new.title, new.body);
  end if;
  return new;
end;
$$;
drop trigger if exists announcements_push on public.announcements;
create trigger announcements_push after insert on public.announcements
  for each row execute function public.on_announcement_push();

-- תאריך בעברית: "5 בדצמבר"
create or replace function public.he_date(d date) returns text language sql immutable as $$
  select extract(day from d)::int || ' ב' || (array['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'])[extract(month from d)::int]
$$;

-- מישהו נכנס לרשימת המתנה → פוש לבעל המספרה
create or replace function public.on_waitlist_push() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.send_push(
    array(select t.token from push_tokens t join shops s on s.id = t.shop_id
           where t.shop_id = new.shop_id and t.user_id = s.owner_id),
    'רשימת המתנה: ' || new.customer_name,
    coalesce(nullif(new.service_name, ''), 'תור') || ' · ' ||
      case when new.from_date = new.to_date then public.he_date(new.from_date)
           else public.he_date(new.from_date) || ' – ' || public.he_date(new.to_date) end);
  return new;
end;
$$;
drop trigger if exists waitlist_push on public.waitlist;
create trigger waitlist_push after insert on public.waitlist
  for each row execute function public.on_waitlist_push();

-- =========================================================
-- עדכון 006: משך שירות שונה לכל איש צוות
-- (למשל תספורת: בר 20 דקות, מתן 15 דקות)
-- מריצים פעם אחת ב-Supabase → SQL Editor. בטוח להריץ שוב.
-- =========================================================

create table if not exists public.service_durations (
  shop_id      uuid not null references public.shops(id) on delete cascade,
  service_id   uuid not null references public.services(id) on delete cascade,
  staff_id     uuid not null references public.staff(id) on delete cascade,
  duration_min int  not null check (duration_min between 5 and 600),
  primary key (service_id, staff_id)
);

grant select on public.service_durations to anon, authenticated;
grant insert, update, delete on public.service_durations to authenticated;
alter table public.service_durations enable row level security;

drop policy if exists "service_durations public read" on public.service_durations;
drop policy if exists "service_durations owner write" on public.service_durations;
create policy "service_durations public read" on public.service_durations for select using (true);
create policy "service_durations owner write" on public.service_durations for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (
    exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid())
    and exists (select 1 from public.staff t where t.id = staff_id and t.shop_id = service_durations.shop_id)
    and exists (select 1 from public.services v where v.id = service_id and v.shop_id = service_durations.shop_id)
  );

-- קביעת תור על ידי לקוח — עכשיו עם משך לפי איש הצוות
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

-- =========================================================
-- עדכון 008: תשלום ב-Bit + שינוי תור על ידי הלקוח
-- אפשר להריץ כמה פעמים — לא מזיק.
-- =========================================================

-- ---------- קישור לתשלום ב-Bit (נערך במסך "המספרה") ----------
alter table public.shops add column if not exists bit_url text;
alter table public.shops drop constraint if exists shops_bit_url_check;
alter table public.shops add constraint shops_bit_url_check check (bit_url is null or bit_url ~ '^https://');
update public.shops set bit_url = 'https://www.bitpay.co.il/app/me/754313D7-E081-E54D-CA1B-EE6E32425DDF8877'
 where slug = 'dani-barber' and bit_url is null;

-- התורים של הלקוח — עכשיו גם עם המחיר (לסכום לתשלום) ומזהי שירות / איש צוות (לשינוי תור)
drop function if exists public.my_appointments();
create function public.my_appointments()
returns table (id uuid, starts_at timestamptz, ends_at timestamptz, service_name text, staff_name text, status text,
               shop_name text, shop_slug text, shop_address text, shop_phone text,
               service_id uuid, staff_id uuid, price numeric)
language sql stable security definer set search_path = public as $$
  select a.id, a.starts_at, a.ends_at, a.service_name, a.staff_name, a.status, s.name, s.slug, s.address, s.phone,
         a.service_id, a.staff_id, coalesce(sv.price, 0)
  from appointments a
  join shops s on s.id = a.shop_id
  left join services sv on sv.id = a.service_id
  where a.customer_id = auth.uid()
  order by a.starts_at desc
  limit 200;
$$;
revoke all on function public.my_appointments() from public;
grant execute on function public.my_appointments() to authenticated;

-- ---------- שינוי תור על ידי הלקוח (יותר משעה לפני התור) ----------
-- מבטל את התור הישן וקובע את החדש באותה פעולה. אם החדש נכשל — הישן נשאר כמו שהיה
create or replace function public.reschedule_my_appointment(p_id uuid, p_starts_at timestamptz, p_staff_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  a appointments%rowtype;
begin
  select * into a from appointments
   where id = p_id and customer_id = auth.uid() and status = 'booked' and kind = 'booking';
  if not found then raise exception 'CANNOT_CANCEL'; end if;
  if a.starts_at <= now() + interval '1 hour' then raise exception 'NEEDS_APPROVAL'; end if;
  update appointments set status = 'cancelled' where id = a.id;
  return public.book_appointment(a.shop_id, a.service_id, p_staff_id, p_starts_at, a.customer_name, a.customer_phone);
end;
$$;
revoke all on function public.reschedule_my_appointment(uuid, timestamptz, uuid) from public;
grant execute on function public.reschedule_my_appointment(uuid, timestamptz, uuid) to authenticated;

-- ---------- בקשות לשינוי תור בשעה הקרובה (באישור בעל המספרה) ----------
create table if not exists public.reschedule_requests (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.shops(id) on delete cascade,
  appointment_id  uuid not null references public.appointments(id) on delete cascade,
  customer_id     uuid references auth.users(id) on delete set null,
  customer_name   text not null,
  service_name    text not null default '',
  old_starts_at   timestamptz not null,
  new_starts_at   timestamptz not null,
  new_staff_id    uuid not null references public.staff(id) on delete cascade,
  new_staff_name  text not null default '',
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at      timestamptz not null default now()
);
create index if not exists reschedule_requests_shop_idx on public.reschedule_requests (shop_id, status);
alter table public.reschedule_requests enable row level security;
drop policy if exists "reschedule customer read" on public.reschedule_requests;
drop policy if exists "reschedule owner all" on public.reschedule_requests;
create policy "reschedule customer read" on public.reschedule_requests for select using (customer_id = auth.uid());
create policy "reschedule owner all" on public.reschedule_requests for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));
grant select on public.reschedule_requests to authenticated;
grant update, delete on public.reschedule_requests to authenticated;

-- הלקוח שולח בקשה (רק לתור שלו, ורק אחד פתוח לכל תור)
create or replace function public.request_reschedule(p_id uuid, p_starts_at timestamptz, p_staff_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  a appointments%rowtype;
  v_staff staff%rowtype;
  v_id uuid;
begin
  select * into a from appointments
   where id = p_id and customer_id = auth.uid() and status = 'booked' and kind = 'booking' and ends_at > now();
  if not found then raise exception 'CANNOT_CANCEL'; end if;
  if p_starts_at <= now() then raise exception 'IN_THE_PAST'; end if;
  select * into v_staff from staff where id = coalesce(p_staff_id, a.staff_id) and shop_id = a.shop_id and active;
  if not found then raise exception 'STAFF_NOT_FOUND'; end if;
  delete from reschedule_requests where appointment_id = a.id and status = 'pending';
  insert into reschedule_requests (shop_id, appointment_id, customer_id, customer_name, service_name,
                                   old_starts_at, new_starts_at, new_staff_id, new_staff_name)
  values (a.shop_id, a.id, auth.uid(), a.customer_name, a.service_name, a.starts_at, p_starts_at, v_staff.id, v_staff.name)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.request_reschedule(uuid, timestamptz, uuid) from public;
grant execute on function public.request_reschedule(uuid, timestamptz, uuid) to authenticated;

-- שעה בעברית לפי שעון ישראל: "14:30"
create or replace function public.il_time(t timestamptz) returns text language sql stable as $$
  select to_char(t at time zone 'Asia/Jerusalem', 'HH24:MI')
$$;

-- בקשה חדשה → פוש לבעל המספרה. החלטה → פוש ללקוח
create or replace function public.on_reschedule_push() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.send_push(
      array(select t.token from push_tokens t join shops s on s.id = t.shop_id
             where t.shop_id = new.shop_id and t.user_id = s.owner_id),
      'בקשה לשינוי תור: ' || new.customer_name,
      'התור של ' || public.il_time(new.old_starts_at) || ' → ' || public.il_time(new.new_starts_at) || ' אצל ' || new.new_staff_name || '. נא לאשר באפליקציה.');
  elsif new.status <> old.status and new.customer_id is not null then
    perform public.send_push(
      array(select t.token from push_tokens t where t.shop_id = new.shop_id and t.user_id = new.customer_id),
      case when new.status = 'approved' then 'התור שלך שונה ✓' else 'הבקשה לשינוי התור לא אושרה' end,
      case when new.status = 'approved'
           then 'התור החדש: ' || public.he_date((new.new_starts_at at time zone 'Asia/Jerusalem')::date) || ' בשעה ' || public.il_time(new.new_starts_at)
           else 'התור נשאר בשעה ' || public.il_time(new.old_starts_at) || '.' end);
  end if;
  return new;
end;
$$;
drop trigger if exists reschedule_push on public.reschedule_requests;
create trigger reschedule_push after insert or update on public.reschedule_requests
  for each row execute function public.on_reschedule_push();

-- בעל המספרה מאשר / דוחה. באישור: התור עובר לשעה ולאיש הצוות החדשים (אותו אורך)
create or replace function public.decide_reschedule(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  r reschedule_requests%rowtype;
begin
  select q.* into r from reschedule_requests q join shops s on s.id = q.shop_id
   where q.id = p_id and s.owner_id = auth.uid() and q.status = 'pending';
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if p_approve then
    update appointments
       set ends_at = r.new_starts_at + (ends_at - starts_at), starts_at = r.new_starts_at,
           staff_id = r.new_staff_id, staff_name = r.new_staff_name
     where id = r.appointment_id and status = 'booked';
    if not found then raise exception 'CANNOT_CANCEL'; end if;
  end if;
  update reschedule_requests set status = case when p_approve then 'approved' else 'rejected' end where id = r.id;
end;
$$;
revoke all on function public.decide_reschedule(uuid, boolean) from public;
grant execute on function public.decide_reschedule(uuid, boolean) to authenticated;

-- =========================================================
-- עדכון 009: כניסת לקוחות עם שם + טלפון בלבד (בלי סיסמה)
-- כל טלפון של לקוח מקבל "מפתח מכשיר" סודי ששמור רק עליו.
-- לקוח שנכנס ממכשיר חדש — בעל המספרה מאשר אותו פעם אחת.
-- אפשר להריץ כמה פעמים — לא מזיק.
-- =========================================================

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.device_requests (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null,
  phone      text not null,
  pass_hash  text not null,
  status     text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);
create index if not exists device_requests_shop_idx on public.device_requests (shop_id, status);
alter table public.device_requests enable row level security;
drop policy if exists "device requests owner read" on public.device_requests;
create policy "device requests owner read" on public.device_requests for select
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));
-- בעל המספרה רואה רק שם, טלפון ומתי — לא את המפתח
revoke all on public.device_requests from anon, authenticated;
grant select (id, shop_id, name, phone, status, created_at) on public.device_requests to authenticated;

-- לקוח שהטלפון שלו כבר רשום (ממכשיר אחר) מבקש לאשר את המכשיר הזה
create or replace function public.request_device_login(p_slug text, p_name text, p_phone text, p_key text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_shop uuid;
  v_user uuid;
  v_key text := phone_key(p_phone);
begin
  if length(coalesce(p_key, '')) < 20 then raise exception 'BAD_KEY'; end if;
  if v_key !~ '^0\d{8,9}$' then raise exception 'BAD_PHONE'; end if;
  select id into v_shop from shops where slug = lower(p_slug);
  if v_shop is null then raise exception 'NOT_ALLOWED'; end if;
  select id into v_user from auth.users where email = v_key || '@phone.invalid';
  if v_user is null then raise exception 'NOT_ALLOWED'; end if;
  if (select count(*) from device_requests where user_id = v_user and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'TOO_MANY';
  end if;
  delete from device_requests where user_id = v_user and shop_id = v_shop and status = 'pending';
  insert into device_requests (shop_id, user_id, name, phone, pass_hash)
  values (v_shop, v_user, left(trim(coalesce(nullif(p_name, ''), 'לקוח')), 60), v_key, crypt(p_key, gen_salt('bf')));
end;
$$;
revoke all on function public.request_device_login(text, text, text, text) from public;
grant execute on function public.request_device_login(text, text, text, text) to anon, authenticated;

-- בעל המספרה מאשר / דוחה. באישור: המכשיר החדש יכול להיכנס, והתורים שנקבעו בלי חשבון עם אותו טלפון עוברים ללקוח
create or replace function public.decide_device_login(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  r device_requests%rowtype;
begin
  select q.* into r from device_requests q join shops s on s.id = q.shop_id
   where q.id = p_id and s.owner_id = auth.uid() and q.status = 'pending';
  if not found then raise exception 'NOT_ALLOWED'; end if;
  if p_approve then
    update auth.users set encrypted_password = r.pass_hash, updated_at = now() where id = r.user_id;
    update appointments set customer_id = r.user_id
     where shop_id = r.shop_id and customer_id is null and kind = 'booking' and phone_key(customer_phone) = r.phone;
  end if;
  update device_requests set status = case when p_approve then 'approved' else 'rejected' end where id = r.id;
end;
$$;
revoke all on function public.decide_device_login(uuid, boolean) from public;
grant execute on function public.decide_device_login(uuid, boolean) to authenticated;

-- בקשה חדשה → פוש לבעל המספרה
create or replace function public.on_device_request_push() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.send_push(
    array(select t.token from push_tokens t join shops s on s.id = t.shop_id
           where t.shop_id = new.shop_id and t.user_id = s.owner_id),
    'כניסה ממכשיר חדש: ' || new.name,
    new.phone || ' מבקש/ת להיכנס לאפליקציה מטלפון חדש. נא לאשר באפליקציה.');
  return new;
end;
$$;
drop trigger if exists device_request_push on public.device_requests;
create trigger device_request_push after insert on public.device_requests
  for each row execute function public.on_device_request_push();

-- ===== 010: Torim platform =====
-- =========================================================
-- עדכון 010: Torim — אפליקציה אחת לכמה עסקים
-- • לכל עסק: קוד קצר, צבעים ואפשרויות שמדליקים/מכבים
-- • הלקוח מוצא את העסק רק לפי השם המדויק (או הקוד) — בלי רשימה ובלי הצעות
-- • מנהל ראשי (אתה) פותח עסקים ומנהל אותם
-- אפשר להריץ כמה פעמים — לא מזיק.
-- =========================================================

alter table public.shops add column if not exists primary_color    text;
alter table public.shops add column if not exists accent_color     text;
alter table public.shops add column if not exists background_color text;
alter table public.shops add column if not exists features         jsonb not null default '{}'::jsonb;

-- "מתן סרוסי", "מתן  סרוסי", "מתן-סרוסי" → אותו מפתח
create or replace function public.shop_key(t text) returns text language sql immutable as $$
  select lower(regexp_replace(coalesce(t, ''), '[[:space:]_''"׳״.,-]', '', 'g'))
$$;

-- ---------- מנהלים ראשיים ----------
create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = auth.uid())
$$;
grant execute on function public.is_platform_admin() to authenticated;

-- ---------- חיפוש עסק: רק התאמה מדויקת לשם או לקוד ----------
create or replace function public.find_shop(p_query text)
returns setof public.shops
language sql stable security definer set search_path = public as $$
  select s.* from shops s
   where length(shop_key(p_query)) >= 2
     and (shop_key(s.name) = shop_key(p_query) or shop_key(s.slug) = shop_key(p_query))
   limit 1
$$;
revoke all on function public.find_shop(text) from public;
grant execute on function public.find_shop(text) to anon, authenticated;

-- שם משתמש של בעל עסק / מנהל ראשי → האימייל הפנימי שלו (לכניסה)
create or replace function public.owner_email(p_username text) returns text
language sql stable security definer set search_path = public as $$
  select u.email from auth.users u
   where split_part(u.email, '@', 1) = lower(trim(p_username))
     and (exists (select 1 from shops s where s.owner_id = u.id)
          or exists (select 1 from platform_admins a where a.user_id = u.id))
   order by u.created_at
   limit 1
$$;
revoke all on function public.owner_email(text) from public;
grant execute on function public.owner_email(text) to anon, authenticated;

-- ---------- פעולות של המנהל הראשי ----------
create or replace function public.platform_shops()
returns table (id uuid, name text, slug text, owner_username text, logo_url text,
               primary_color text, accent_color text, background_color text,
               features jsonb, bit_url text, created_at timestamptz, customers bigint, upcoming bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  return query
    select s.id, s.name, s.slug, split_part(u.email, '@', 1), s.logo_url,
           s.primary_color, s.accent_color, s.background_color, s.features, s.bit_url, s.created_at,
           (select count(*) from shop_customers c where c.shop_id = s.id),
           (select count(*) from appointments a where a.shop_id = s.id and a.status = 'booked' and a.kind = 'booking' and a.starts_at > now())
      from shops s left join auth.users u on u.id = s.owner_id
     order by s.created_at;
end;
$$;
revoke all on function public.platform_shops() from public;
grant execute on function public.platform_shops() to authenticated;

-- בדיקות לפני פתיחת עסק (שם וקוד לא תפוסים). נקרא לפני שיוצרים את המשתמש של בעל העסק
create or replace function public.platform_check_new_shop(p_name text, p_slug text, p_username text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'BAD_NAME'; end if;
  if p_slug !~ '^[a-z0-9-]{3,30}$' then raise exception 'BAD_CODE'; end if;
  if lower(trim(p_username)) !~ '^[a-z0-9._-]{3,30}$' then raise exception 'BAD_USERNAME'; end if;
  if exists (select 1 from shops where shop_key(name) = shop_key(p_name)) then raise exception 'NAME_TAKEN'; end if;
  if exists (select 1 from shops where shop_key(slug) = shop_key(p_slug) or shop_key(name) = shop_key(p_slug)) then raise exception 'CODE_TAKEN'; end if;
  if exists (select 1 from auth.users where split_part(email, '@', 1) = lower(trim(p_username))) then raise exception 'USERNAME_TAKEN'; end if;
end;
$$;
revoke all on function public.platform_check_new_shop(text, text, text) from public;
grant execute on function public.platform_check_new_shop(text, text, text) to authenticated;

-- פתיחת עסק: המשתמש של בעל העסק כבר נוצר (מהאפליקציה) — הופכים אותו לבעלים של עסק חדש
create or replace function public.platform_create_shop(
  p_name text, p_slug text, p_owner_email text,
  p_primary text, p_accent text, p_background text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_id uuid;
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if exists (select 1 from shops where shop_key(name) = shop_key(p_name)) then raise exception 'NAME_TAKEN'; end if;
  if exists (select 1 from shops where slug = p_slug) then raise exception 'CODE_TAKEN'; end if;
  select id into v_owner from auth.users where email = lower(p_owner_email);
  if v_owner is null then raise exception 'NOT_ALLOWED'; end if;
  update profiles set role = 'barber' where id = v_owner;
  insert into shops (owner_id, name, slug, primary_color, accent_color, background_color)
  values (v_owner, trim(p_name), p_slug, nullif(p_primary, ''), nullif(p_accent, ''), nullif(p_background, ''))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.platform_create_shop(text, text, text, text, text, text) from public;
grant execute on function public.platform_create_shop(text, text, text, text, text, text) to authenticated;

create or replace function public.platform_update_shop(
  p_id uuid, p_name text, p_slug text, p_primary text, p_accent text, p_background text,
  p_features jsonb, p_bit_url text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if exists (select 1 from shops where id <> p_id and shop_key(name) = shop_key(p_name)) then raise exception 'NAME_TAKEN'; end if;
  if exists (select 1 from shops where id <> p_id and slug = p_slug) then raise exception 'CODE_TAKEN'; end if;
  update shops set name = trim(p_name), slug = p_slug,
         primary_color = nullif(p_primary, ''), accent_color = nullif(p_accent, ''), background_color = nullif(p_background, ''),
         features = coalesce(p_features, '{}'::jsonb), bit_url = nullif(trim(coalesce(p_bit_url, '')), '')
   where id = p_id;
  if not found then raise exception 'NOT_ALLOWED'; end if;
end;
$$;
revoke all on function public.platform_update_shop(uuid, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.platform_update_shop(uuid, text, text, text, text, text, jsonb, text) to authenticated;

-- איפוס סיסמה לבעל עסק ששכח
create or replace function public.platform_set_owner_password(p_shop_id uuid, p_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if length(coalesce(p_password, '')) < 6 then raise exception 'Password should be at least 6'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now()
   where id = (select owner_id from shops where id = p_shop_id);
  if not found then raise exception 'NOT_ALLOWED'; end if;
end;
$$;
revoke all on function public.platform_set_owner_password(uuid, text) from public;
grant execute on function public.platform_set_owner_password(uuid, text) to authenticated;

-- המנהל הראשי הראשון: המשתמש adi@torim.app (פותחים אותו קודם ב-Authentication → Add user)
insert into public.platform_admins (user_id)
select id from auth.users where email = 'adi@torim.app'
on conflict do nothing;

-- ===== 011: delete account =====
-- 011: לקוח יכול למחוק את החשבון שלו (חובה של אפל וגוגל)
-- תורים עתידיים שלו מבוטלים, רשימת ההמתנה נמחקת, והמשתמש נמחק.
-- בעלי עסקים ומנהל ראשי לא נמחקים מכאן.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'NOT_ALLOWED'; end if;
  if exists (select 1 from public.shops where owner_id = uid)
     or exists (select 1 from public.platform_admins where user_id = uid) then
    raise exception 'OWNER_ACCOUNT';
  end if;
  update public.appointments set status = 'cancelled'
    where customer_id = uid and status = 'booked' and starts_at > now();
  delete from public.waitlist where customer_id = uid;
  delete from auth.users where id = uid;
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ===== 012: reminders and customer messages =====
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

-- ===== 013: holidays, shabbat, editable reminders, recurring appointments =====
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

-- ===== 014: notification channels =====
-- 014: איך ההודעות מגיעות ללקוחות — פוש (חינם), SMS, וואטסאפ
--   • פוש: עובד עכשיו. כיבוי = לא נשלחות תזכורות ועדכונים בפוש לעסק הזה
--   • SMS / וואטסאפ: שמורים לעתיד, יופעלו כשיחובר ספק

alter table public.shops add column if not exists notify_push     boolean not null default true;
alter table public.shops add column if not exists notify_sms      boolean not null default false;
alter table public.shops add column if not exists notify_whatsapp boolean not null default false;

-- הטלפונים של הלקוח — ריק אם העסק כיבה הודעות פוש
create or replace function public.customer_tokens(p_shop uuid, p_customer uuid, p_phone text) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct t.token), '{}')
    from push_tokens t
   where t.shop_id = p_shop
     and coalesce((select s.notify_push from shops s where s.id = p_shop), true)
     and t.user_id in (
       select p_customer where p_customer is not null
       union
       select c.user_id from shop_customers c
        where c.shop_id = p_shop and c.user_id is not null and p_phone is not null and c.phone_key = phone_key(p_phone));
$$;
revoke all on function public.customer_tokens(uuid, uuid, text) from public, anon, authenticated;

-- ===== 015: device login without owner approval =====
-- 015: לקוח שנכנס מטלפון חדש — נכנס מיד, בלי אישור של בעל העסק
-- (הבקשה מאושרת אוטומטית, ולא נשלחת הודעה לבעל העסק)

create or replace function public.request_device_login(p_slug text, p_name text, p_phone text, p_key text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_shop uuid;
  v_user uuid;
  v_key text := phone_key(p_phone);
begin
  if length(coalesce(p_key, '')) < 20 then raise exception 'BAD_KEY'; end if;
  if v_key !~ '^0\d{8,9}$' then raise exception 'BAD_PHONE'; end if;
  select id into v_shop from shops where slug = lower(p_slug);
  if v_shop is null then raise exception 'NOT_ALLOWED'; end if;
  select id into v_user from auth.users where email = v_key || '@phone.invalid';
  if v_user is null then raise exception 'NOT_ALLOWED'; end if;
  if (select count(*) from device_requests where user_id = v_user and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'TOO_MANY';
  end if;
  -- המכשיר החדש יכול להיכנס מיד
  update auth.users set encrypted_password = crypt(p_key, gen_salt('bf')), updated_at = now() where id = v_user;
  update appointments set customer_id = v_user
   where shop_id = v_shop and customer_id is null and kind = 'booking' and phone_key(customer_phone) = v_key;
  -- נשמר רק לספירת ניסיונות (הגבלה של 5 בשעה)
  insert into device_requests (shop_id, user_id, name, phone, pass_hash, status)
  values (v_shop, v_user, left(trim(coalesce(nullif(p_name, ''), 'לקוח')), 60), v_key, '-', 'approved');
end;
$$;
revoke all on function public.request_device_login(text, text, text, text) from public;
grant execute on function public.request_device_login(text, text, text, text) to anon, authenticated;

-- בלי הודעה לבעל העסק. בקשות ישנות שממתינות נסגרות (הלקוח פשוט ייכנס שוב)
drop trigger if exists device_request_push on public.device_requests;
update public.device_requests set status = 'rejected' where status = 'pending';

-- ===== 016: SMS via 019 =====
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

-- כמה הודעות זה לחיוב: ב-019 כל 201 תווים = הודעה אחת
create or replace function public.sms_segments(p text) returns int language sql immutable as $$
  select greatest(1, ceil(length(p) / 201.0)::int)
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

-- ===== 017: SMS billing =====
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

-- ===== 018: SMS balance + alerts =====
-- 018: יתרת החבילה ב-019, סיכום חודשי לכל העסקים, והתראה כשהחבילה עומדת להיגמר
-- (צריך להריץ קודם את 017_sms_billing.sql)

alter table public.platform_settings add column if not exists sms_balance     int;
alter table public.platform_settings add column if not exists sms_balance_at  timestamptz;
alter table public.platform_settings add column if not exists sms_balance_req bigint;
alter table public.platform_settings add column if not exists sms_alert_phone text;
alter table public.platform_settings add column if not exists sms_alert_level int not null default 0; -- 0 / 500 / 100: עד איזו רמה כבר נשלחה התראה

-- הודעה למנהל הפלטפורמה: SMS לטלפון שקבע + פוש לאפליקציה (אם יש)
create or replace function public.platform_alert(p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_phone text := il_mobile((select sms_alert_phone from platform_settings where id = 1));
  v_user text := sms019_secret('sms019_user');
begin
  if v_phone is not null and v_user is not null then
    perform sms019_call(jsonb_build_object('sms', jsonb_build_object(
      'user', jsonb_build_object('username', v_user),
      'source', 'Torim',
      'destinations', jsonb_build_object('phone', jsonb_build_array(jsonb_build_object('_', v_phone))),
      'message', 'Torim: ' || p_body)));
  end if;
  perform send_push(array(select distinct t.token from push_tokens t join platform_admins a on a.user_id = t.user_id), p_title, p_body);
end;
$$;
revoke all on function public.platform_alert(text, text) from public, anon, authenticated;

-- בודק את היתרה ב-019 (כל 15 דקות, וגם כשנכנסים לדף הניהול) ושולח התראה כשצריך
create or replace function public.sms_balance_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  p platform_settings%rowtype;
  v_user text := sms019_secret('sms019_user');
  v_resp record;
  v_json jsonb;
  v_bal int;
  v_level int;
begin
  select * into p from platform_settings where id = 1 for update;
  if p.id is null then return; end if;

  -- 1. התשובה לבדיקה הקודמת
  if p.sms_balance_req is not null then
    select status_code, content into v_resp from net._http_response where id = p.sms_balance_req;
    if found then
      begin
        v_json := v_resp.content::jsonb;
      exception when others then
        v_json := null;
      end;
      if v_resp.status_code = 200 and (v_json ->> 'status') = '0' then
        v_bal := nullif(regexp_replace(coalesce(v_json ->> 'balance', ''), '[^0-9.]', '', 'g'), '')::numeric::int;
        if v_bal is not null then
          update platform_settings set sms_balance = v_bal, sms_balance_at = now() where id = 1;
          p.sms_balance := v_bal;
          p.sms_balance_at := now();
        end if;
      end if;
      update platform_settings set sms_balance_req = null where id = 1;
      p.sms_balance_req := null;
    elsif p.sms_balance_at is null or p.sms_balance_at < now() - interval '30 minutes' then
      -- לא הגיעה תשובה — מנסים שוב
      update platform_settings set sms_balance_req = null where id = 1;
      p.sms_balance_req := null;
    end if;
  end if;

  -- 2. התראה כשהיתרה יורדת מתחת ל-500 ואחר כך מתחת ל-100 (פעם אחת לכל רמה)
  if p.sms_balance is not null then
    v_level := case when p.sms_balance < 100 then 100 when p.sms_balance < 500 then 500 else 0 end;
    if v_level = 0 and p.sms_alert_level <> 0 then
      update platform_settings set sms_alert_level = 0 where id = 1; -- קנו חבילה חדשה
    elsif v_level > 0 and (p.sms_alert_level = 0 or v_level < p.sms_alert_level) then
      perform platform_alert('החבילה של SMS עומדת להיגמר',
        'נשארו ' || p.sms_balance || ' הודעות SMS בחבילה של 019. כדאי לקנות חבילה חדשה.');
      update platform_settings set sms_alert_level = v_level where id = 1;
    end if;
  end if;

  -- 3. בדיקה חדשה (לכל היותר פעם ב-5 דקות)
  if p.sms_balance_req is null and v_user is not null
     and (p.sms_balance_at is null or p.sms_balance_at < now() - interval '5 minutes') then
    update platform_settings
       set sms_balance_req = sms019_call(jsonb_build_object('balance', jsonb_build_object('user', jsonb_build_object('username', v_user))))
     where id = 1;
  end if;
end;
$$;
revoke all on function public.sms_balance_tick() from public, anon, authenticated;

select cron.schedule('torim-sms-balance', '*/15 * * * *', 'select public.sms_balance_tick()');

-- דף הניהול: סיכום SMS
create or replace function public.platform_sms_summary() returns jsonb
language plpgsql security definer set search_path = public as $$
declare p platform_settings%rowtype;
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  perform sms_balance_tick();
  select * into p from platform_settings where id = 1;
  return jsonb_build_object(
    'month_total', (select coalesce(sum(sms_used_month(s.id, 0)), 0) from shops s),
    'prev_total',  (select coalesce(sum(sms_used_month(s.id, 1)), 0) from shops s),
    'price', p.sms_price, 'balance', p.sms_balance, 'balance_at', p.sms_balance_at,
    'alert_phone', p.sms_alert_phone);
end;
$$;
revoke all on function public.platform_sms_summary() from public, anon;
grant execute on function public.platform_sms_summary() to authenticated;

-- הטלפון שאליו נשלחת ההתראה (ריק = בלי SMS, רק פוש)
create or replace function public.platform_set_alert_phone(p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if coalesce(trim(p_phone), '') <> '' and il_mobile(p_phone) is null then raise exception 'BAD_PHONE'; end if;
  update platform_settings set sms_alert_phone = nullif(il_mobile(p_phone), '') where id = 1;
end;
$$;
revoke all on function public.platform_set_alert_phone(text) from public, anon;
grant execute on function public.platform_set_alert_phone(text) to authenticated;

-- ===== 019: import customers + appointments =====
-- 019: ייבוא לקוחות ותורים מאפליקציה אחרת (רק מנהל הפלטפורמה)
--   • לקוחות: שם + טלפון (+ הערה). לקוח שכבר קיים (לפי טלפון) לא נוצר פעמיים
--   • תורים: תאריך, שעה, שם, טלפון, שירות, איש צוות, דקות. בלי הודעות ללקוחות בזמן הייבוא
--   • לקוח מיובא שנכנס לאפליקציה בפעם הראשונה עם אותו טלפון — רואה את התורים שלו

-- לקוח שנכנס לאפליקציה: נרשם במאגר של העסק, והתורים שנקבעו לטלפון שלו (בלי חשבון) עוברים אליו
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
  update appointments set customer_id = auth.uid()
   where shop_id = p_shop_id and customer_id is null and kind = 'booking' and phone_key(customer_phone) = phone_key(v_phone);
end;
$$;
revoke all on function public.register_shop_customer(uuid) from public;
grant execute on function public.register_shop_customer(uuid) to authenticated;

-- בדיקת חג: בייבוא (torim.silent) מדלגים — התורים כבר נקבעו באפליקציה הקודמת
create or replace function public.check_holiday_booking() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s shops%rowtype;
  h holidays%rowtype;
  v_day date := (new.starts_at at time zone 'Asia/Jerusalem')::date;
begin
  if new.kind <> 'booking' or new.status <> 'booked' then return new; end if;
  if tg_op = 'UPDATE' and new.starts_at = old.starts_at then return new; end if;
  if coalesce(current_setting('torim.silent', true), '') = '1' then return new; end if;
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

-- הייבוא עצמו. p_commit = false → רק בדיקה (שום דבר לא נשמר), מחזיר מה היה קורה
-- p_customers: [{"name","phone","note"}]
-- p_appointments: [{"date":"2026-12-15","time":"10:30","name","phone","service","staff","minutes"}]
create or replace function public.platform_import(p_shop_id uuid, p_customers jsonb, p_appointments jsonb, p_commit boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c jsonb;
  a jsonb;
  v_key text;
  v_phone text;
  v_name text;
  v_new int := 0;
  v_upd int := 0;
  v_appt int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_row int := 0;
  v_start timestamptz;
  v_min int;
  v_svc services%rowtype;
  v_staff staff%rowtype;
  v_existed boolean;
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if not exists (select 1 from shops where id = p_shop_id) then raise exception 'NOT_ALLOWED'; end if;
  if jsonb_array_length(coalesce(p_customers, '[]')) + jsonb_array_length(coalesce(p_appointments, '[]')) > 20000 then
    raise exception 'TOO_MANY';
  end if;
  perform set_config('torim.silent', '1', true);

  begin
    -- לקוחות
    for c in select * from jsonb_array_elements(coalesce(p_customers, '[]')) loop
      v_row := v_row + 1;
      v_phone := trim(coalesce(c ->> 'phone', ''));
      v_key := phone_key(v_phone);
      v_name := left(trim(coalesce(c ->> 'name', '')), 60);
      if v_key !~ '^0\d{8,9}$' then
        v_errors := v_errors || jsonb_build_object('list', 'לקוחות', 'row', v_row, 'name', v_name, 'reason', 'טלפון לא תקין');
        continue;
      end if;
      select true into v_existed from shop_customers where shop_id = p_shop_id and phone_key = v_key;
      insert into shop_customers (shop_id, phone_key, name, phone, note)
      values (p_shop_id, v_key, v_name, v_key, left(trim(coalesce(c ->> 'note', '')), 500))
      on conflict (shop_id, phone_key) do update
        set name = case when shop_customers.name = '' then excluded.name else shop_customers.name end,
            note = case when shop_customers.note = '' then excluded.note else shop_customers.note end;
      if coalesce(v_existed, false) then v_upd := v_upd + 1; else v_new := v_new + 1; end if;
      v_existed := null;
    end loop;

    -- תורים
    v_row := 0;
    for a in select * from jsonb_array_elements(coalesce(p_appointments, '[]')) loop
      v_row := v_row + 1;
      v_name := left(trim(coalesce(a ->> 'name', '')), 60);
      v_phone := phone_key(trim(coalesce(a ->> 'phone', '')));
      -- אין טלפון → לפי השם ברשימת הלקוחות (רק אם יש בדיוק אחד בשם הזה)
      if v_phone !~ '^0\d{8,9}$' then
        select min(phone_key) into v_phone from shop_customers
         where shop_id = p_shop_id and trim(name) = v_name
        having count(*) = 1;
      end if;
      if v_phone is null or v_phone !~ '^0\d{8,9}$' then
        v_errors := v_errors || jsonb_build_object('list', 'תורים', 'row', v_row, 'name', v_name, 'reason', 'אין טלפון ללקוח');
        continue;
      end if;
      if char_length(v_name) < 2 then
        select name into v_name from shop_customers where shop_id = p_shop_id and phone_key = v_phone;
        if char_length(coalesce(v_name, '')) < 2 then v_name := 'לקוח'; end if;
      end if;
      begin
        v_start := ((a ->> 'date') || ' ' || coalesce(nullif(a ->> 'time', ''), 'x'))::timestamp at time zone 'Asia/Jerusalem';
      exception when others then
        v_errors := v_errors || jsonb_build_object('list', 'תורים', 'row', v_row, 'name', v_name, 'reason', 'תאריך או שעה לא תקינים');
        continue;
      end;
      -- שירות לפי שם (אם לא נמצא — שומרים את השם כמו שהוא)
      v_svc := null;
      select * into v_svc from services where shop_id = p_shop_id and trim(name) = trim(coalesce(a ->> 'service', '')) order by active desc limit 1;
      v_min := coalesce(nullif(regexp_replace(coalesce(a ->> 'minutes', ''), '\D', '', 'g'), '')::int, v_svc.duration_min, 30);
      if v_min < 5 or v_min > 480 then v_min := 30; end if;
      -- איש צוות לפי שם, אחרת הראשון ברשימה
      v_staff := null;
      select * into v_staff from staff where shop_id = p_shop_id and trim(name) = trim(coalesce(a ->> 'staff', '')) limit 1;
      if v_staff.id is null then
        select * into v_staff from staff where shop_id = p_shop_id order by active desc, sort, created_at limit 1;
      end if;
      if v_staff.id is null then
        v_errors := v_errors || jsonb_build_object('list', 'תורים', 'row', v_row, 'name', v_name, 'reason', 'אין צוות בעסק');
        continue;
      end if;
      -- אותו תור כבר קיים (ייבוא כפול) — מדלגים בשקט
      if exists (select 1 from appointments where shop_id = p_shop_id and staff_id = v_staff.id and starts_at = v_start
                  and status = 'booked' and phone_key(customer_phone) = v_phone) then
        continue;
      end if;
      begin
        insert into appointments (shop_id, service_id, service_name, staff_id, staff_name, customer_id,
                                  customer_name, customer_phone, starts_at, ends_at, reminded_day, reminded_hour)
        values (p_shop_id, v_svc.id, coalesce(v_svc.name, nullif(left(trim(coalesce(a ->> 'service', '')), 60), ''), 'תור'),
                v_staff.id, v_staff.name,
                (select user_id from shop_customers where shop_id = p_shop_id and phone_key = v_phone),
                v_name, v_phone, v_start, v_start + make_interval(mins => v_min),
                v_start < now() + interval '1 day', v_start < now() + interval '1 hour');
        v_appt := v_appt + 1;
      exception when exclusion_violation then
        v_errors := v_errors || jsonb_build_object('list', 'תורים', 'row', v_row, 'name', v_name, 'reason', 'חופף לתור אחר באותה שעה');
      when others then
        v_errors := v_errors || jsonb_build_object('list', 'תורים', 'row', v_row, 'name', v_name, 'reason', 'לא נשמר: ' || left(sqlerrm, 80));
      end;
    end loop;

    if not p_commit then raise exception 'DRY_RUN'; end if;
  exception when raise_exception then
    if sqlerrm <> 'DRY_RUN' then raise; end if;
  end;

  return jsonb_build_object('customers_new', v_new, 'customers_existing', v_upd, 'appointments', v_appt,
                            'errors', v_errors, 'saved', p_commit);
end;
$$;
revoke all on function public.platform_import(uuid, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.platform_import(uuid, jsonb, jsonb, boolean) to authenticated;

-- ===== 020: business leads =====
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

-- ===== 021: reminder channels =====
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

-- ===== 022_owner_import =====
-- 022: בעל העסק יכול לייבא לקוחות לעסק שלו (מקובץ אנשי קשר / Excel)
-- עד עכשיו רק מנהל הפלטפורמה יכול היה. הפונקציה עצמה לא משתנה, רק ההרשאה.
do $$
declare v_src text;
begin
  select pg_get_functiondef('public.platform_import(uuid, jsonb, jsonb, boolean)'::regprocedure) into v_src;
  v_src := replace(v_src,
    'if not is_platform_admin() then raise exception ''NOT_ALLOWED''; end if;',
    'if not is_platform_admin() and not exists (select 1 from shops where id = p_shop_id and owner_id = auth.uid()) then raise exception ''NOT_ALLOWED''; end if;');
  if position('owner_id = auth.uid()' in v_src) = 0 then raise exception 'platform_import: לא נמצאה שורת ההרשאה לעדכון'; end if;
  execute v_src;
end $$;

-- ===== 023_breaks =====
-- 023: זמני הפסקות בשעות הפעילות (למשל 12:30–13:00 בכל יום, או רק בימים מסוימים)
--   • בעל העסק מדליק "זמני הפסקות" במסך שעות ומוסיף הפסקות עם ימים לבחירה
--   • לקוחות לא יכולים לקבוע תור שנוגע בהפסקה (בעל העסק עצמו כן יכול, מהיומן)

alter table public.shops add column if not exists breaks_enabled boolean not null default false;
alter table if exists public.shop_breaks add column if not exists staff_ids uuid[] not null default '{}';

create table if not exists public.shop_breaks (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  start_time time not null,
  end_time   time not null,
  days       smallint[] not null,               -- 0 = ראשון ... 6 = שבת
  staff_ids  uuid[] not null default '{}',      -- ריק = כל היומנים
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  check (cardinality(days) between 1 and 7 and days <@ array[0,1,2,3,4,5,6]::smallint[])
);
create index if not exists shop_breaks_shop on public.shop_breaks (shop_id);

grant select on public.shop_breaks to anon, authenticated;
alter table public.shop_breaks enable row level security;
drop policy if exists "shop_breaks public read" on public.shop_breaks;
create policy "shop_breaks public read" on public.shop_breaks for select using (true);
-- כתיבה רק דרך save_breaks (בעל העסק)

-- שמירה בבת אחת: מתג + כל ההפסקות. p_breaks: [{"start":"12:30","end":"13:00","days":[0,1,2,3,4],"staff":["<staff id>"]}]
-- staff ריק = כל היומנים
create or replace function public.save_breaks(p_shop_id uuid, p_enabled boolean, p_breaks jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare b jsonb;
begin
  if not exists (select 1 from shops where id = p_shop_id and owner_id = auth.uid()) then raise exception 'NOT_ALLOWED'; end if;
  if jsonb_array_length(coalesce(p_breaks, '[]')) > 30 then raise exception 'TOO_MANY'; end if;
  update shops set breaks_enabled = coalesce(p_enabled, false) where id = p_shop_id;
  delete from shop_breaks where shop_id = p_shop_id;
  for b in select * from jsonb_array_elements(coalesce(p_breaks, '[]')) loop
    insert into shop_breaks (shop_id, start_time, end_time, days, staff_ids)
    values (p_shop_id, (b ->> 'start')::time, (b ->> 'end')::time,
            array(select distinct x::smallint from jsonb_array_elements_text(b -> 'days') x order by 1),
            array(select t.id from staff t
                   where t.shop_id = p_shop_id
                     and t.id::text in (select jsonb_array_elements_text(coalesce(b -> 'staff', '[]')))));
  end loop;
end;
$$;
revoke all on function public.save_breaks(uuid, boolean, jsonb) from public, anon;
grant execute on function public.save_breaks(uuid, boolean, jsonb) to authenticated;

-- בדיקה בשרת: תור של לקוח שנוגע בהפסקה נחסם
create or replace function public.check_break_booking() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s shops%rowtype;
  v_start timestamp := new.starts_at at time zone 'Asia/Jerusalem';
  v_end   timestamp := new.ends_at at time zone 'Asia/Jerusalem';
begin
  if new.kind <> 'booking' or new.status <> 'booked' then return new; end if;
  if tg_op = 'UPDATE' and new.starts_at = old.starts_at and new.ends_at = old.ends_at then return new; end if;
  if coalesce(current_setting('torim.silent', true), '') = '1' then return new; end if;
  select * into s from shops where id = new.shop_id;
  if not s.breaks_enabled then return new; end if;
  if auth.uid() is not null and auth.uid() = s.owner_id then return new; end if;
  if exists (
    select 1 from shop_breaks b
     where b.shop_id = new.shop_id
       and extract(dow from v_start)::smallint = any (b.days)
       and (cardinality(b.staff_ids) = 0 or new.staff_id = any (b.staff_ids))
       and v_start::time < b.end_time
       and (v_end::date > v_start::date or v_end::time > b.start_time)
  ) then
    raise exception 'BREAK_TIME';
  end if;
  return new;
end;
$$;
drop trigger if exists appointments_break_check on public.appointments;
create trigger appointments_break_check before insert or update on public.appointments
  for each row execute function public.check_break_booking();

-- ===== 024_self_signup =====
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

-- ===== 025_store_billing =====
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

-- ===== 026_review_fixes =====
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

-- ===== 027_sms_source.sql =====
-- =========================================================
-- 027: שולח ה-SMS של Torim (להריץ אחרי 026). אפשר להריץ כמה פעמים — לא מזיק.
-- 019 לא מאשרים לשלוח בשם "Torim" עד שהשם נרשם אצלם (שגיאה 515 Unverified source).
-- עכשיו אפשר לקבוע בדף הניהול הראשי מספר טלפון מאושר ב-019, ומשם ייצאו:
--   קודי האימות בפתיחת עסק, התראות למנהל, והודעות של עסקים שעוד לא אימתו מספר משלהם.
-- כל עוד לא נקבע מספר — יוצא בשם "Torim" (עובד רק אחרי ש-019 מאשרים את השם).
-- =========================================================

alter table public.platform_settings add column if not exists sms_source text;

create or replace function public.platform_sms_source() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(il_mobile((select sms_source from platform_settings where id = 1)), 'Torim')
$$;
revoke all on function public.platform_sms_source() from public, anon, authenticated;

-- מנהל הפלטפורמה קובע / מוחק (ריק = "Torim") את מספר השולח
create or replace function public.platform_set_sms_source(p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if nullif(trim(coalesce(p_phone, '')), '') is not null and il_mobile(p_phone) is null then raise exception 'BAD_PHONE'; end if;
  update platform_settings set sms_source = il_mobile(p_phone) where id = 1;
end;
$$;
revoke all on function public.platform_set_sms_source(text) from public, anon;
grant execute on function public.platform_set_sms_source(text) to authenticated;

create or replace function public.platform_get_sms_source() returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  return (select sms_source from platform_settings where id = 1);
end;
$$;
revoke all on function public.platform_get_sms_source() from public, anon;
grant execute on function public.platform_get_sms_source() to authenticated;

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
    'source', platform_sms_source(),
    'destinations', jsonb_build_object('phone', jsonb_build_array(jsonb_build_object('_', v_phone))),
    'message', 'קוד האימות שלך ב-Torim: ' || v_code)));
end;
$$;
revoke all on function public.signup_send_code(text) from public;
grant execute on function public.signup_send_code(text) to anon, authenticated;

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
  v_src := case when s.sms_sender_ok and il_mobile(s.sms_sender) is not null then il_mobile(s.sms_sender) else platform_sms_source() end;
  -- כשלא יוצא מהמספר של העסק עצמו — מוסיפים את שם העסק כדי שהלקוח יידע ממי זה
  v_msg := case when v_src is distinct from il_mobile(s.sms_sender) or not s.sms_sender_ok then s.name || ': ' || trim(p_body) else trim(p_body) end;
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

create or replace function public.platform_alert(p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_phone text := il_mobile((select sms_alert_phone from platform_settings where id = 1));
  v_user text := sms019_secret('sms019_user');
begin
  if v_phone is not null and v_user is not null then
    perform sms019_call(jsonb_build_object('sms', jsonb_build_object(
      'user', jsonb_build_object('username', v_user),
      'source', platform_sms_source(),
      'destinations', jsonb_build_object('phone', jsonb_build_array(jsonb_build_object('_', v_phone))),
      'message', 'Torim: ' || p_body)));
  end if;
  perform send_push(array(select distinct t.token from push_tokens t join platform_admins a on a.user_id = t.user_id), p_title, p_body);
end;
$$;
revoke all on function public.platform_alert(text, text) from public, anon, authenticated;

-- ===== 028_auto_sender_verify.sql =====
-- אימות אוטומטי של מספר השולח של עסק חדש.
-- כשעסק נפתח עם טלפון: מבקשים מיד מ-019 לשלוח לבעל העסק קישור אימות (במקום שיצטרך לבקש בהגדרות).
-- פעם ב-10 דקות בודקים מול 019 אילו מספרים כבר אומתו, ומסמנים את העסקים — בלי שבעל העסק יעשה עוד משהו.
-- עד שלוחצים על הקישור: ההודעות יוצאות מהשולח של Torim, עם שם העסק בתחילת ההודעה.

alter table public.platform_settings add column if not exists sms_verify_req bigint;  -- בדיקה אחרונה מול 019

create or replace function public.shop_auto_verify_sender() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_phone text := il_mobile(new.sms_sender);
  v_user text := sms019_secret('sms019_user');
begin
  if v_phone is null or v_user is null or new.sms_sender_ok then return new; end if;
  begin
    perform sms019_call(jsonb_build_object('verify_phone', jsonb_build_object(
      'user', jsonb_build_object('username', v_user),
      'phone', jsonb_build_array(substr(v_phone, 2)))));
  exception when others then
    null;  -- תקלה מול 019 לא עוצרת את פתיחת העסק; אפשר לאמת אחר כך בהגדרות
  end;
  return new;
end;
$$;
revoke all on function public.shop_auto_verify_sender() from public, anon, authenticated;
drop trigger if exists shops_auto_verify_sender on public.shops;
create trigger shops_auto_verify_sender after insert on public.shops
  for each row execute function public.shop_auto_verify_sender();

-- בדיקה תקופתית: קוראים את התשובה הקודמת של 019 ומסמנים, ואז שולחים בדיקה חדשה (רק אם יש עסק שמחכה)
create or replace function public.sms_verify_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user text := sms019_secret('sms019_user');
  v_req bigint;
  v_body jsonb;
begin
  if v_user is null then return; end if;
  select sms_verify_req into v_req from platform_settings where id = 1;
  if v_req is not null then
    select content::jsonb into v_body from net._http_response where id = v_req and status_code = 200;
    if v_body is not null then
      update shops s set sms_sender_ok = true, sms_check_req = null
       where not s.sms_sender_ok and il_mobile(s.sms_sender) is not null
         and exists (select 1 from jsonb_array_elements(coalesce(v_body -> 'verified_phones', '[]')) v
                      where right(regexp_replace(v ->> 'PHONE', '\D', '', 'g'), 9) = right(il_mobile(s.sms_sender), 9));
    end if;
  end if;
  if exists (select 1 from shops where not sms_sender_ok and il_mobile(sms_sender) is not null
                                   and created_at > now() - interval '30 days') then
    update platform_settings set sms_verify_req = sms019_call(jsonb_build_object('getVerifiedPhones', jsonb_build_object(
      'user', jsonb_build_object('username', v_user), 'is_subs', '1'))) where id = 1;
  else
    update platform_settings set sms_verify_req = null where id = 1;
  end if;
end;
$$;
revoke all on function public.sms_verify_tick() from public, anon, authenticated;

select cron.unschedule('torim-sms-verify') where exists (select 1 from cron.job where jobname = 'torim-sms-verify');
select cron.schedule('torim-sms-verify', '*/10 * * * *', 'select public.sms_verify_tick()');
