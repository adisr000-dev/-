-- =========================================================
-- תור לספר — מבנה מסד הנתונים (Supabase / Postgres)
-- מריצים פעם אחת: Supabase → SQL Editor → מדביקים הכל → Run
-- =========================================================

create extension if not exists btree_gist;

-- ---------- מספרות (כל ספר/מספרה = עסק אחד במערכת) ----------
create table public.shops (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null unique references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 60),
  slug        text not null unique check (slug ~ '^[a-z0-9-]{3,30}$'),
  phone       text,
  address     text,
  created_at  timestamptz not null default now()
);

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
  customer_name   text not null check (char_length(customer_name) between 2 and 60),
  customer_phone  text not null check (customer_phone ~ '^[0-9+\- ]{9,15}$'),
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  status          text not null default 'booked' check (status in ('booked','cancelled')),
  created_at      timestamptz not null default now(),
  check (ends_at > starts_at),
  -- מונע שני תורים חופפים אצל אותו ספר
  exclude using gist (shop_id with =, tstzrange(starts_at, ends_at) with &&)
    where (status = 'booked')
);
create index on public.appointments (shop_id, starts_at);

-- =========================================================
-- הרשאות (RLS): כל ספר רואה ועורך רק את הנתונים שלו
-- =========================================================
alter table public.shops         enable row level security;
alter table public.services      enable row level security;
alter table public.working_hours enable row level security;
alter table public.appointments  enable row level security;

-- מספרות: כולם יכולים לראות פרטים בסיסיים (לדף ההזמנה), רק הבעלים עורך
create policy "shops public read"  on public.shops for select using (true);
create policy "shops owner insert" on public.shops for insert with check (owner_id = auth.uid());
create policy "shops owner update" on public.shops for update using (owner_id = auth.uid());
create policy "shops owner delete" on public.shops for delete using (owner_id = auth.uid());

-- שירותים ושעות: קריאה ציבורית, עריכה רק לבעלים
create policy "services public read" on public.services for select using (true);
create policy "services owner write" on public.services for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

create policy "hours public read" on public.working_hours for select using (true);
create policy "hours owner write" on public.working_hours for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

-- תורים: רק הבעלים רואה ועורך (לקוחות קובעים דרך הפונקציה book_appointment)
create policy "appointments owner all" on public.appointments for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

-- =========================================================
-- פונקציות ציבוריות לדף ההזמנה
-- =========================================================

-- שעות תפוסות ביום מסוים (בלי שמות/טלפונים של לקוחות)
create or replace function public.get_busy_slots(p_shop_id uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.starts_at, a.ends_at
  from appointments a
  where a.shop_id = p_shop_id and a.status = 'booked'
    and a.starts_at < p_to and a.ends_at > p_from
  order by a.starts_at;
$$;

-- קביעת תור על ידי לקוח (בודק שעות פעילות וחפיפות)
create or replace function public.book_appointment(
  p_shop_id uuid, p_service_id uuid, p_starts_at timestamptz,
  p_customer_name text, p_customer_phone text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_service services%rowtype;
  v_hours   working_hours%rowtype;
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

  begin
    insert into appointments (shop_id, service_id, service_name, customer_name, customer_phone, starts_at, ends_at)
    values (p_shop_id, v_service.id, v_service.name, trim(p_customer_name), trim(p_customer_phone), p_starts_at, v_end)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'SLOT_TAKEN';
  end;
  return v_id;
end;
$$;

revoke all on function public.get_busy_slots(uuid, timestamptz, timestamptz) from public;
revoke all on function public.book_appointment(uuid, uuid, timestamptz, text, text) from public;
grant execute on function public.get_busy_slots(uuid, timestamptz, timestamptz) to anon, authenticated;
grant execute on function public.book_appointment(uuid, uuid, timestamptz, text, text) to anon, authenticated;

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
  insert into services (shop_id, name, duration_min, price) values
    (new.id, 'תספורת גבר', 30, 70),
    (new.id, 'תספורת + זקן', 45, 100),
    (new.id, 'סידור זקן', 15, 40);
  return new;
end;
$$;

create trigger shops_seed_defaults after insert on public.shops
  for each row execute function public.seed_shop_defaults();
