-- 0137 (Tùng 10/12/2026 10:36): "mở chấm công cuối ngày từ 10h, có thể chấm sớm, tính theo giờ thực tế làm. Ghi cuối ngày mở từ 10h40 sáng."
-- Chấm ra mở từ checkout_open (10:00); chấm ra trước work_end (11:00) vẫn tính tới giờ chấm ra như cũ (0115).
-- Ghi cuối ngày cho hôm nay mở từ day_end_open (10:40); ghi bù ngày trước không bị chặn giờ. Hai mốc sửa ở Thiết lập.
alter table public.org_attendance_settings add column if not exists checkout_open time not null default '10:00';
alter table public.org_attendance_settings add column if not exists day_end_open time not null default '10:40';

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public._att_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, 's.photo_keep_days := 45;', 's.photo_keep_days := 45; s.checkout_open := ''10:00''; s.day_end_open := ''10:40'';');
  if v_new = v_def then raise exception 'không vá được _att_settings'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_attendance_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$'photo_keep_days', s.photo_keep_days,$a$,
    $a$'photo_keep_days', s.photo_keep_days, 'checkout_open', to_char(s.checkout_open, 'HH24:MI'), 'day_end_open', to_char(s.day_end_open, 'HH24:MI'),$a$);
  if v_new = v_def then raise exception 'không vá được fn_attendance_settings'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$'photo_keep_days', a.photo_keep_days),$a$,
    $a$'photo_keep_days', a.photo_keep_days, 'checkout_open', to_char(a.checkout_open, 'HH24:MI'), 'day_end_open', to_char(a.day_end_open, 'HH24:MI')),$a$);
  if v_new = v_def then raise exception 'không vá được fn_org_settings'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_set_org_setting(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$('kitchen.frozen_alert_days', 'org_kitchen_settings', 'frozen_alert_days', 'int', 1, 365)$a$,
    $a$('kitchen.frozen_alert_days', 'org_kitchen_settings', 'frozen_alert_days', 'int', 1, 365),
    ('attendance.checkout_open', 'org_attendance_settings', 'checkout_open', 'time', null, null),
    ('attendance.day_end_open', 'org_attendance_settings', 'day_end_open', 'time', null, null)$a$);
  if v_new = v_def then raise exception 'không vá được fn_set_org_setting'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_check_attendance(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$    if v_kind = 'out' and (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_last then$a$,
    $a$    -- 0137: chấm công cuối ngày mở từ checkout_open (Tùng 10/12 10:36)
    if v_kind = 'out' and (now() at time zone 'Asia/Ho_Chi_Minh')::time < coalesce(s.checkout_open, '10:00') then
      raise exception 'Chấm công cuối ngày mở từ %. Bán tiếp rồi quay lại chấm ra.', to_char(coalesce(s.checkout_open, '10:00'), 'HH24:MI') using errcode = 'P0001';
    end if;
    if v_kind = 'out' and (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_last then$a$);
  if v_new = v_def then raise exception 'không vá được fn_check_attendance'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_post_day_end(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$  if v_date > public.vn_today() then raise exception 'Không ghi cuối ngày cho ngày chưa tới' using errcode = 'P0001'; end if;$a$,
    $a$  if v_date > public.vn_today() then raise exception 'Không ghi cuối ngày cho ngày chưa tới' using errcode = 'P0001'; end if;
  -- 0137: ghi cuối ngày cho hôm nay mở từ day_end_open (Tùng 10/12 10:36); ghi bù ngày trước không chặn giờ
  if v_date = public.vn_today() and (now() at time zone 'Asia/Ho_Chi_Minh')::time < coalesce((public._att_settings(v_outlet)).day_end_open, '10:40') then
    raise exception 'Ghi cuối ngày mở từ %. Quay lại sau giờ đó.', to_char(coalesce((public._att_settings(v_outlet)).day_end_open, '10:40'), 'HH24:MI') using errcode = 'P0001';
  end if;$a$);
  if v_new = v_def then raise exception 'không vá được fn_post_day_end'; end if;
  execute v_new;
end $$;
