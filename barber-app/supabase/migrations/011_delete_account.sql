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
