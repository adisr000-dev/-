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
