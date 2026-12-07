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
