-- =========================================================
-- עדכון 002: יומן שבועי, תורים שבעל המספרה קובע, וחסימות ("תור שמור")
-- מריצים פעם אחת ב-Supabase → SQL Editor. בטוח להריץ שוב.
-- =========================================================

-- סוג הרשומה: תור רגיל של לקוח, או חסימה שבעל המספרה יצר כדי שלא יתפסו את השעה
alter table public.appointments
  add column if not exists kind text not null default 'booking';
alter table public.appointments drop constraint if exists appointments_kind_check;
alter table public.appointments
  add constraint appointments_kind_check check (kind in ('booking', 'block'));

-- בחסימה אין טלפון של לקוח
alter table public.appointments drop constraint if exists appointments_customer_phone_check;
alter table public.appointments
  add constraint appointments_customer_phone_check
  check (kind = 'block' or customer_phone ~ '^[0-9+\- ]{9,15}$');

-- לחיפוש מהיר לפי שם לקוח
create index if not exists appointments_shop_name_idx on public.appointments (shop_id, customer_name);
