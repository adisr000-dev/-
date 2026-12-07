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
