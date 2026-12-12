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
