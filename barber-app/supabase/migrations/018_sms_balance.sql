-- 018: יתרת החבילה ב-019, סיכום חודשי לכל העסקים, והתראה כשהחבילה עומדת להיגמר
-- (צריך להריץ קודם את 017_sms_billing.sql)

alter table public.platform_settings add column if not exists sms_balance     int;
alter table public.platform_settings add column if not exists sms_balance_at  timestamptz;
alter table public.platform_settings add column if not exists sms_balance_req bigint;
alter table public.platform_settings add column if not exists sms_alert_phone text;
alter table public.platform_settings add column if not exists sms_alert_level int not null default 0; -- 0 / 500 / 100: עד איזו רמה כבר נשלחה התראה

-- הודעה למנהל הפלטפורמה: SMS לטלפון שקבע + פוש לאפליקציה (אם יש)
create or replace function public.platform_alert(p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_phone text := il_mobile((select sms_alert_phone from platform_settings where id = 1));
  v_user text := sms019_secret('sms019_user');
begin
  if v_phone is not null and v_user is not null then
    perform sms019_call(jsonb_build_object('sms', jsonb_build_object(
      'user', jsonb_build_object('username', v_user),
      'source', 'Torim',
      'destinations', jsonb_build_object('phone', jsonb_build_array(jsonb_build_object('_', v_phone))),
      'message', 'Torim: ' || p_body)));
  end if;
  perform send_push(array(select distinct t.token from push_tokens t join platform_admins a on a.user_id = t.user_id), p_title, p_body);
end;
$$;
revoke all on function public.platform_alert(text, text) from public, anon, authenticated;

-- בודק את היתרה ב-019 (כל 15 דקות, וגם כשנכנסים לדף הניהול) ושולח התראה כשצריך
create or replace function public.sms_balance_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  p platform_settings%rowtype;
  v_user text := sms019_secret('sms019_user');
  v_resp record;
  v_json jsonb;
  v_bal int;
  v_level int;
begin
  select * into p from platform_settings where id = 1 for update;
  if p.id is null then return; end if;

  -- 1. התשובה לבדיקה הקודמת
  if p.sms_balance_req is not null then
    select status_code, content into v_resp from net._http_response where id = p.sms_balance_req;
    if found then
      begin
        v_json := v_resp.content::jsonb;
      exception when others then
        v_json := null;
      end;
      if v_resp.status_code = 200 and (v_json ->> 'status') = '0' then
        v_bal := nullif(regexp_replace(coalesce(v_json ->> 'balance', ''), '[^0-9.]', '', 'g'), '')::numeric::int;
        if v_bal is not null then
          update platform_settings set sms_balance = v_bal, sms_balance_at = now() where id = 1;
          p.sms_balance := v_bal;
          p.sms_balance_at := now();
        end if;
      end if;
      update platform_settings set sms_balance_req = null where id = 1;
      p.sms_balance_req := null;
    elsif p.sms_balance_at is null or p.sms_balance_at < now() - interval '30 minutes' then
      -- לא הגיעה תשובה — מנסים שוב
      update platform_settings set sms_balance_req = null where id = 1;
      p.sms_balance_req := null;
    end if;
  end if;

  -- 2. התראה כשהיתרה יורדת מתחת ל-500 ואחר כך מתחת ל-100 (פעם אחת לכל רמה)
  if p.sms_balance is not null then
    v_level := case when p.sms_balance < 100 then 100 when p.sms_balance < 500 then 500 else 0 end;
    if v_level = 0 and p.sms_alert_level <> 0 then
      update platform_settings set sms_alert_level = 0 where id = 1; -- קנו חבילה חדשה
    elsif v_level > 0 and (p.sms_alert_level = 0 or v_level < p.sms_alert_level) then
      perform platform_alert('החבילה של SMS עומדת להיגמר',
        'נשארו ' || p.sms_balance || ' הודעות SMS בחבילה של 019. כדאי לקנות חבילה חדשה.');
      update platform_settings set sms_alert_level = v_level where id = 1;
    end if;
  end if;

  -- 3. בדיקה חדשה (לכל היותר פעם ב-5 דקות)
  if p.sms_balance_req is null and v_user is not null
     and (p.sms_balance_at is null or p.sms_balance_at < now() - interval '5 minutes') then
    update platform_settings
       set sms_balance_req = sms019_call(jsonb_build_object('balance', jsonb_build_object('user', jsonb_build_object('username', v_user))))
     where id = 1;
  end if;
end;
$$;
revoke all on function public.sms_balance_tick() from public, anon, authenticated;

select cron.schedule('torim-sms-balance', '*/15 * * * *', 'select public.sms_balance_tick()');

-- דף הניהול: סיכום SMS
create or replace function public.platform_sms_summary() returns jsonb
language plpgsql security definer set search_path = public as $$
declare p platform_settings%rowtype;
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  perform sms_balance_tick();
  select * into p from platform_settings where id = 1;
  return jsonb_build_object(
    'month_total', (select coalesce(sum(sms_used_month(s.id, 0)), 0) from shops s),
    'prev_total',  (select coalesce(sum(sms_used_month(s.id, 1)), 0) from shops s),
    'price', p.sms_price, 'balance', p.sms_balance, 'balance_at', p.sms_balance_at,
    'alert_phone', p.sms_alert_phone);
end;
$$;
revoke all on function public.platform_sms_summary() from public, anon;
grant execute on function public.platform_sms_summary() to authenticated;

-- הטלפון שאליו נשלחת ההתראה (ריק = בלי SMS, רק פוש)
create or replace function public.platform_set_alert_phone(p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'NOT_ALLOWED'; end if;
  if coalesce(trim(p_phone), '') <> '' and il_mobile(p_phone) is null then raise exception 'BAD_PHONE'; end if;
  update platform_settings set sms_alert_phone = nullif(il_mobile(p_phone), '') where id = 1;
end;
$$;
revoke all on function public.platform_set_alert_phone(text) from public, anon;
grant execute on function public.platform_set_alert_phone(text) to authenticated;
