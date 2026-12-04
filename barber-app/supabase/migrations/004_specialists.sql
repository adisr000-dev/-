-- =========================================================
-- עדכון 004: שירות בלי שיוך מבוצע רק על ידי אנשי צוות "כלליים"
-- (מי ששויך לשירותים מסוימים — למשל נופר ללייזר — מבצע רק אותם)
-- מריצים פעם אחת ב-Supabase → SQL Editor. בטוח להריץ שוב.
-- =========================================================

-- קביעת תור על ידי לקוח — עכשיו לפי מי שמבצע את השירות ולפי השעות של כל איש צוות.
-- p_staff_id ריק = "תמצא לי תור מהיר": התור משובץ לאיש הצוות הראשון (מבין מי שמבצע את השירות) שפנוי בשעה הזו
create or replace function public.book_appointment(
  p_shop_id uuid, p_service_id uuid, p_staff_id uuid, p_starts_at timestamptz,
  p_customer_name text, p_customer_phone text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_service   services%rowtype;
  v_staff     staff%rowtype;
  v_local     timestamp;
  v_end       timestamptz;
  v_end_local timestamp;
  v_dow       int;
  v_assigned  boolean;
  v_general   boolean;
  v_is_open   boolean;
  v_open      time;
  v_close     time;
  v_tried     int := 0;
  v_outside   int := 0;
  v_id        uuid;
begin
  select * into v_service from services
   where id = p_service_id and shop_id = p_shop_id and active;
  if not found then raise exception 'SERVICE_NOT_FOUND'; end if;

  if p_starts_at < now() then raise exception 'IN_THE_PAST'; end if;
  if p_starts_at > now() + interval '60 days' then raise exception 'TOO_FAR'; end if;
  if p_customer_phone is null or trim(p_customer_phone) !~ '^[0-9+\- ]{9,15}$' then raise exception 'BAD_PHONE'; end if;

  v_end       := p_starts_at + make_interval(mins => v_service.duration_min);
  v_local     := p_starts_at at time zone 'Asia/Jerusalem';
  v_end_local := v_end at time zone 'Asia/Jerusalem';
  v_dow       := extract(dow from v_local)::int;
  v_assigned  := exists (select 1 from service_staff where service_id = v_service.id);
  -- "כללי" = איש צוות שלא שויך לאף שירות. שירות בלי שיוך מבוצע על ידי אנשי הצוות הכלליים
  -- (מי ששויך לשירותים מסוימים, כמו נופר ללייזר, מבצע רק אותם). אם אין כלליים — כולם
  v_general   := exists (select 1 from staff t where t.shop_id = p_shop_id and t.active
                         and not exists (select 1 from service_staff ss where ss.staff_id = t.id));

  if p_staff_id is not null then
    if not exists (select 1 from staff where id = p_staff_id and shop_id = p_shop_id and active) then
      raise exception 'STAFF_NOT_FOUND';
    end if;
    if (v_assigned and not exists (select 1 from service_staff where service_id = v_service.id and staff_id = p_staff_id))
       or (not v_assigned and v_general and exists (select 1 from service_staff where staff_id = p_staff_id)) then
      raise exception 'STAFF_NOT_FOR_SERVICE';
    end if;
  end if;

  for v_staff in
    select * from staff t
     where t.shop_id = p_shop_id and t.active
       and (p_staff_id is null or t.id = p_staff_id)
       and (
         (v_assigned and exists (select 1 from service_staff ss where ss.service_id = v_service.id and ss.staff_id = t.id))
         or (not v_assigned and (not v_general or not exists (select 1 from service_staff ss where ss.staff_id = t.id)))
       )
     order by t.sort, t.created_at
  loop
    v_tried := v_tried + 1;

    -- השעות של איש הצוות: אישיות אם הוגדרו, אחרת של המספרה
    if exists (select 1 from staff_hours where staff_id = v_staff.id) then
      select h.is_open, h.open_time, h.close_time into v_is_open, v_open, v_close
        from staff_hours h where h.staff_id = v_staff.id and h.weekday = v_dow;
    else
      select h.is_open, h.open_time, h.close_time into v_is_open, v_open, v_close
        from working_hours h where h.shop_id = p_shop_id and h.weekday = v_dow;
    end if;
    if not found or not v_is_open
       or v_local::time < v_open or v_end_local::time > v_close
       or v_end_local::date <> v_local::date then
      v_outside := v_outside + 1;
      continue;
    end if;

    begin
      insert into appointments (shop_id, service_id, service_name, staff_id, staff_name,
                                customer_id, customer_name, customer_phone, starts_at, ends_at)
      values (p_shop_id, v_service.id, v_service.name, v_staff.id, v_staff.name,
              auth.uid(), trim(p_customer_name), trim(p_customer_phone), p_starts_at, v_end)
      returning id into v_id;
      return v_id;
    exception when exclusion_violation then
      -- תפוס — מנסים את איש הצוות הבא
    end;
  end loop;

  if v_tried = 0 then raise exception 'STAFF_NOT_FOUND'; end if;
  if v_outside = v_tried then raise exception 'OUTSIDE_HOURS'; end if;
  raise exception 'SLOT_TAKEN';
end;
$$;

revoke all on function public.book_appointment(uuid, uuid, uuid, timestamptz, text, text) from public;
grant execute on function public.book_appointment(uuid, uuid, uuid, timestamptz, text, text) to anon, authenticated;
