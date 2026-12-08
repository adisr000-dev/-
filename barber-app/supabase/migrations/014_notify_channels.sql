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
