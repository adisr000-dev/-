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
