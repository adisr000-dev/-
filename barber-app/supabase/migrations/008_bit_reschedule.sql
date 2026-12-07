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
