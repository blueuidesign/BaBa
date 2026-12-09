-- 0115 · Luật chấm công mới (Tùng 09/12/2026 14:47, docs/Thong_tin_cung_cap.md)
-- Chấm vào 05:45–06:10, chấm ra 11:00–11:30, giờ công 06:00–11:00, 10 phút đầu là du di.
-- Chấm vào sau 06:10 hoặc chấm ra trước 11:00: tính theo số phút thật (như cũ).
-- Chấm vào trước 05:45, chấm ra sau 11:30, hoặc quá 11:30 chưa chấm ra: chưa tính công, chờ chủ duyệt; không duyệt thì không tính.
-- Chủ duyệt thì tính như chấm đúng giờ: dùng fn_adjust_attendance có sẵn với approve_from, approve_to do fn_attendance trả về.

alter table public.org_attendance_settings add column if not exists checkin_earliest time not null default '05:45';

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in
  ('reorder', 'expiry', 'day_close_missing', 'count_diff', 'invite', 'info', 'attendance_missing', 'attendance_late', 'checkout_missing',
   'day_end_missing', 'day_end_posted', 'day_end_edit', 'cash_handover', 'cash_open', 'attendance_pending'));

-- Lý do chờ duyệt: in_early, out_late, out_missing; null khi tính công bình thường
create or replace function public.att_pending(p_in time, p_out time, p_closed boolean, p_earliest time, p_out_deadline time) returns text
language sql immutable as $$
  select case when p_in is null then null
              when p_in < p_earliest then 'in_early'
              when p_out is not null and p_out > p_out_deadline then 'out_late'
              when p_out is null and p_closed then 'out_missing' end
$$;

create or replace function public._att_settings(p_outlet uuid) returns public.org_attendance_settings
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings;
begin
  select a.* into s from org_attendance_settings a join outlets o on o.org_id = a.org_id where o.id = p_outlet;
  if not found then
    s.checkin_earliest := '05:45'; s.checkin_deadline := '06:10'; s.work_start := '06:00'; s.work_end := '11:00'; s.checkout_deadline := '11:30'; s.checkout_last := '15:00';
    s.day_end_deadline := '14:00'; s.owner_alert_time := '15:00'; s.photos_per_check := 2; s.photo_keep_days := 45;
  end if;
  return s;
end $$;

create or replace function public.fn_attendance_settings(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  s := public._att_settings(p_outlet);
  return jsonb_build_object('checkin_earliest', to_char(s.checkin_earliest, 'HH24:MI'), 'checkin_deadline', to_char(s.checkin_deadline, 'HH24:MI'), 'work_start', to_char(s.work_start, 'HH24:MI'),
    'work_end', to_char(s.work_end, 'HH24:MI'), 'checkout_deadline', to_char(s.checkout_deadline, 'HH24:MI'), 'checkout_last', to_char(s.checkout_last, 'HH24:MI'),
    'day_end_deadline', to_char(s.day_end_deadline, 'HH24:MI'), 'owner_alert_time', to_char(s.owner_alert_time, 'HH24:MI'),
    'photos_per_check', s.photos_per_check, 'photo_keep_days', s.photo_keep_days,
    'server_now', to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'));
end $$;

create or replace function public.fn_org_settings(p_outlet uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_org uuid; k org_kitchen_settings; a org_attendance_settings; c org_cash_settings;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = p_outlet;
  insert into org_kitchen_settings (org_id) values (v_org) on conflict do nothing;
  select * into k from org_kitchen_settings where org_id = v_org;
  select * into a from org_attendance_settings where org_id = v_org;
  select * into c from org_cash_settings where org_id = v_org;
  return jsonb_build_object(
    'can_edit', public._can_edit_org_settings(v_org), 'is_admin', public.is_org_admin(),
    'kitchen', jsonb_build_object('cooked_sell_days', k.cooked_sell_days, 'low_cups', k.low_cups, 'diff_pct', k.diff_pct, 'diff_min_g', k.diff_min_g,
                                  'plan_cups_per_day', k.plan_cups_per_day, 'plan_days', k.plan_days),
    'attendance', jsonb_build_object('checkin_earliest', to_char(a.checkin_earliest, 'HH24:MI'), 'checkin_deadline', to_char(a.checkin_deadline, 'HH24:MI'), 'work_start', to_char(a.work_start, 'HH24:MI'),
                                     'work_end', to_char(a.work_end, 'HH24:MI'), 'checkout_deadline', to_char(a.checkout_deadline, 'HH24:MI'),
                                     'checkout_last', to_char(a.checkout_last, 'HH24:MI'), 'day_end_deadline', to_char(a.day_end_deadline, 'HH24:MI'),
                                     'owner_alert_time', to_char(a.owner_alert_time, 'HH24:MI'), 'photos_per_check', a.photos_per_check, 'photo_keep_days', a.photo_keep_days),
    'cash', jsonb_build_object('keep_vnd', c.keep_vnd),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'model', o.model, 'sells_cooked', o.sells_cooked) order by (o.model = 'KITCHEN') desc, o.name)
                from outlets o where o.org_id = v_org), '[]'::jsonb),
    'boxes', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'tare_g', b.tare_g) order by b.sort_order, b.tare_g desc, b.name)
                from org_boxes b where b.org_id = v_org and b.status = 'active'), '[]'::jsonb),
    -- Tỷ lệ nấu thật từ các mẻ đã cân trước, cân sau (chỉ để xem; giá vốn vẫn tạm 1:1)
    'ratios', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'batches', r.n, 'ratio', r.ratio) order by i.sort_order, i.name)
                from (select b.raw_ingredient_id, count(*) as n, round(sum(b.cooked_qty) / sum(b.raw_qty), 3) as ratio
                        from cook_batches b join outlets o on o.id = b.outlet_id
                       where o.org_id = v_org and b.status = 'active' and b.cooked_qty is not null group by b.raw_ingredient_id) r
                join ingredients i on i.id = r.raw_ingredient_id), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(jsonb_build_object('key', l.key, 'old', l.old_value, 'new', l.new_value, 'by', public._person_label(l.changed_by), 'at', l.changed_at) order by l.changed_at desc)
                from (select * from org_settings_log where org_id = v_org order by changed_at desc limit 30) l), '[]'::jsonb));
end $$;

create or replace function public.fn_set_org_setting(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid; v_key text := p->>'key'; v_val text := btrim(coalesce(p->>'value', ''));
  v_org uuid; v_tbl text; v_col text; v_type text; v_min numeric; v_max numeric; v_old text; v_target uuid;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = v_outlet;
  if not public._can_edit_org_settings(v_org) then raise exception 'Chỉ admin và chủ cơ sở sửa được thiết lập' using errcode = '42501'; end if;

  -- Bật, tắt chi nhánh dùng bếp: chỉ admin
  if v_key like 'sells_cooked:%' then
    if not public.is_org_admin() then raise exception 'Chỉ admin bật, tắt được chi nhánh dùng bếp, vì việc này đổi cách trừ kho lúc bán' using errcode = '42501'; end if;
    v_target := substr(v_key, 14)::uuid;
    if not exists (select 1 from outlets where id = v_target and org_id = v_org and model <> 'KITCHEN') then raise exception 'Chọn một chi nhánh trong chuỗi'; end if;
    if v_val not in ('true', 'false') then raise exception 'Giá trị phải là bật hoặc tắt'; end if;
    select sells_cooked::text into v_old from outlets where id = v_target;
    update outlets set sells_cooked = v_val::boolean where id = v_target;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, v_key, v_old, v_val, auth.uid());
    return jsonb_build_object('key', v_key, 'value', v_val);
  end if;

  select t.tbl, t.col, t.typ, t.mn, t.mx into v_tbl, v_col, v_type, v_min, v_max from (values
    ('kitchen.cooked_sell_days', 'org_kitchen_settings', 'cooked_sell_days', 'int', 0, 14),
    ('kitchen.low_cups', 'org_kitchen_settings', 'low_cups', 'int', 0, 20),
    ('kitchen.diff_pct', 'org_kitchen_settings', 'diff_pct', 'num', 0, 100),
    ('kitchen.diff_min_g', 'org_kitchen_settings', 'diff_min_g', 'num', 0, 1000),
    ('kitchen.plan_cups_per_day', 'org_kitchen_settings', 'plan_cups_per_day', 'int', 1, 50),
    ('kitchen.plan_days', 'org_kitchen_settings', 'plan_days', 'int', 1, 14),
    ('attendance.checkin_earliest', 'org_attendance_settings', 'checkin_earliest', 'time', null, null),
    ('attendance.checkin_deadline', 'org_attendance_settings', 'checkin_deadline', 'time', null, null),
    ('attendance.work_start', 'org_attendance_settings', 'work_start', 'time', null, null),
    ('attendance.work_end', 'org_attendance_settings', 'work_end', 'time', null, null),
    ('attendance.checkout_deadline', 'org_attendance_settings', 'checkout_deadline', 'time', null, null),
    ('attendance.checkout_last', 'org_attendance_settings', 'checkout_last', 'time', null, null),
    ('attendance.day_end_deadline', 'org_attendance_settings', 'day_end_deadline', 'time', null, null),
    ('attendance.owner_alert_time', 'org_attendance_settings', 'owner_alert_time', 'time', null, null),
    ('attendance.photos_per_check', 'org_attendance_settings', 'photos_per_check', 'int', 0, 6),
    ('cash.keep_vnd', 'org_cash_settings', 'keep_vnd', 'int', 0, 10000000)
  ) as t(k, tbl, col, typ, mn, mx) where t.k = v_key;
  if v_tbl is null then raise exception 'Không có mục thiết lập này'; end if;

  if v_type = 'time' then
    if v_val !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Giờ phải viết dạng HH:MM, ví dụ 06:10'; end if;
  else
    if v_val !~ '^[0-9]+([.,][0-9]+)?$' then raise exception 'Chỉ nhập số không âm'; end if;
    v_val := replace(v_val, ',', '.');
    if v_type = 'int' and v_val ~ '[.]' then raise exception 'Mục này chỉ nhận số nguyên'; end if;
    if v_val::numeric < v_min or v_val::numeric > v_max then raise exception 'Số phải từ % đến %', v_min, v_max; end if;
  end if;

  execute format('insert into %I (org_id) values ($1) on conflict do nothing', v_tbl) using v_org;
  execute format('select %I::text from %I where org_id = $1', v_col, v_tbl) into v_old using v_org;
  if v_type = 'time' then v_old := left(v_old, 5); end if;
  if v_old is not distinct from v_val then return jsonb_build_object('key', v_key, 'value', v_val, 'unchanged', true); end if;
  execute format('update %I set %I = $1::%s, updated_by = $2, updated_at = now() where org_id = $3', v_tbl, v_col,
                 case v_type when 'time' then 'time' when 'int' then 'integer' else 'numeric' end) using v_val, auth.uid(), v_org;
  insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, v_key, v_old, v_val, auth.uid());
  return jsonb_build_object('key', v_key, 'value', v_val);
end $$;

create or replace function public.fn_attendance(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings; v_all boolean; r jsonb;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  s := public._att_settings(p_outlet);
  v_all := public.can_manage_outlet(p_outlet);
  select coalesce(jsonb_agg(x order by (x->>'business_date') desc, x->>'name'), '[]'::jsonb) into r from (
    select jsonb_build_object(
      'user_id', d.user_id, 'name', coalesce(nullif(btrim(pr.full_name), ''), split_part(pr.email, '@', 1)), 'business_date', d.business_date, 'manual', i.id is null,
      'in_id', i.id, 'in_at', i.at, 'in_time', to_char(ti.t, 'HH24:MI'), 'in_note', i.note, 'in_late', coalesce(ti.t > s.checkin_deadline, false),
      'work_from', to_char(coalesce(aj.work_from, public.att_work_from(ti.t, s.checkin_deadline, s.work_start)), 'HH24:MI'),
      'work_minutes', coalesce(aj.minutes, og.m),
      'orig_minutes', og.m,
      'no_credit', aj.id is null and o.id is null and cl.closed,
      -- Chờ chủ duyệt (Tùng 09/12 14:47): chấm vào trước giờ sớm nhất, chấm ra sau hạn, hoặc quá hạn chưa chấm ra
      'pending', case when aj.id is null then pd.reason end,
      'approve_from', case when pd.reason is not null then to_char(case when pd.reason = 'in_early' then s.work_start else public.att_work_from(ti.t, s.checkin_deadline, s.work_start) end, 'HH24:MI') end,
      'approve_to', case when pd.reason is not null then to_char(case when o.id is null or pd.reason = 'out_late' then s.work_end else least(s.work_end, (o.at at time zone 'Asia/Ho_Chi_Minh')::time) end, 'HH24:MI') end,
      'in_early', coalesce(ti.t < s.checkin_earliest, false),
      'adjusted', aj.id is not null,
      'adjustments', coalesce((select jsonb_agg(jsonb_build_object('work_from', to_char(h.work_from, 'HH24:MI'), 'work_to', to_char(h.work_to, 'HH24:MI'),
          'minutes', h.minutes, 'reason', h.reason, 'by', public._person_label(h.created_by), 'at', h.created_at) order by h.seq desc)
        from attendance_adjustments h where h.outlet_id = p_outlet and h.user_id = d.user_id and h.business_date = d.business_date), '[]'::jsonb),
      'out_id', o.id, 'out_at', o.at, 'out_time', to_char((o.at at time zone 'Asia/Ho_Chi_Minh')::time, 'HH24:MI'),
      'out_late', o.id is not null and (o.at at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_deadline,
      'out_missing', i.id is not null and o.id is null and (i.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_deadline),
      'out_early', o.id is not null and (o.at at time zone 'Asia/Ho_Chi_Minh')::time < s.work_end,
      'day_end_at', de.created_at,
      'day_end_late', de.id is not null and ((de.created_at at time zone 'Asia/Ho_Chi_Minh')::date > d.business_date or (de.created_at at time zone 'Asia/Ho_Chi_Minh')::time > s.day_end_deadline),
      'day_end_missing', de.id is null and (d.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.day_end_deadline),
      'in_photos', coalesce((select jsonb_agg(ph.path order by ph.created_at) from attendance_photos ph where ph.event_id = i.id and ph.removed_at is null), '[]'::jsonb),
      'out_photos', coalesce((select jsonb_agg(ph.path order by ph.created_at) from attendance_photos ph where ph.event_id = o.id and ph.removed_at is null), '[]'::jsonb)) as x
    from (select a.user_id, a.business_date from attendance_events a where a.outlet_id = p_outlet and a.kind = 'in' and a.business_date between p_from and p_to
          union
          select h.user_id, h.business_date from attendance_adjustments h where h.outlet_id = p_outlet and h.business_date between p_from and p_to) d
    left join attendance_events i on i.outlet_id = p_outlet and i.user_id = d.user_id and i.business_date = d.business_date and i.kind = 'in'
    cross join lateral (select (i.at at time zone 'Asia/Ho_Chi_Minh')::time as t) ti
    -- Quá hạn chấm ra (11:30) mà chưa chấm ra thì ngày đó chờ chủ duyệt
    cross join lateral (select (d.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_deadline) as closed) cl
    join profiles pr on pr.id = d.user_id
    left join attendance_events o on o.outlet_id = p_outlet and o.user_id = d.user_id and o.business_date = d.business_date and o.kind = 'out'
    left join day_ends de on de.outlet_id = p_outlet and de.business_date = d.business_date and de.status = 'active'
    cross join lateral (select public.att_pending(ti.t, (o.at at time zone 'Asia/Ho_Chi_Minh')::time, cl.closed, s.checkin_earliest, s.checkout_deadline) as reason) pd
    cross join lateral (select case when i.id is null or pd.reason is not null then 0
                                    else public.att_work_minutes(ti.t, (o.at at time zone 'Asia/Ho_Chi_Minh')::time, s.checkin_deadline, s.work_start, s.work_end) end as m) og
    left join lateral (select h.* from attendance_adjustments h where h.outlet_id = p_outlet and h.user_id = d.user_id and h.business_date = d.business_date
                       order by h.seq desc limit 1) aj on true
    where (v_all or d.user_id = auth.uid())) q;
  return r;
end $$;

-- Báo chủ khi có lần chấm cần duyệt
create or replace function public.trg_attendance_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare s org_attendance_settings; v_t time;
begin
  s := public._att_settings(new.outlet_id);
  v_t := (new.at at time zone 'Asia/Ho_Chi_Minh')::time;
  if new.kind = 'in' and v_t > s.checkin_deadline then
    perform public._notify(new.outlet_id, 'attendance_late', 'warn',
      public._person_label(new.user_id) || ' chấm vào trễ ' || to_char(v_t, 'HH24:MI'),
      'Hạn ' || to_char(s.checkin_deadline, 'HH24:MI') || '. Công tính từ giờ chấm.' || coalesce(' "' || new.note || '"', ''),
      '/bang-cong', 'att-late-' || new.id, 'managers');
  elsif new.kind = 'in' and v_t < s.checkin_earliest then
    perform public._notify(new.outlet_id, 'attendance_pending', 'warn',
      public._person_label(new.user_id) || ' chấm vào sớm ' || to_char(v_t, 'HH24:MI'),
      'Trước ' || to_char(s.checkin_earliest, 'HH24:MI') || ' nên ngày này chờ chủ duyệt mới tính công. Duyệt ở Bảng công.' || coalesce(' "' || new.note || '"', ''),
      '/bang-cong', 'att-early-' || new.id, 'managers');
  elsif new.kind = 'out' and v_t > s.checkout_deadline then
    perform public._notify(new.outlet_id, 'attendance_pending', 'warn',
      public._person_label(new.user_id) || ' chấm ra muộn ' || to_char(v_t, 'HH24:MI'),
      'Sau ' || to_char(s.checkout_deadline, 'HH24:MI') || ' nên ngày này chờ chủ duyệt mới tính công. Duyệt ở Bảng công.' || coalesce(' "' || new.note || '"', ''),
      '/bang-cong', 'att-outlate-' || new.id, 'managers');
  end if;
  return new;
end $$;

create or replace function public.fn_job_ops_reminders(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_date date := (p_now at time zone 'Asia/Ho_Chi_Minh')::date;
  v_t time := (p_now at time zone 'Asia/Ho_Chi_Minh')::time;
  o record; s org_attendance_settings; u record; v_n int := 0; v_before int;
begin
  select count(*) into v_before from notifications;
  for o in select ot.id from outlets ot where ot.model <> 'KITCHEN'
             and exists (select 1 from attendance_events a where a.outlet_id = ot.id and a.business_date >= v_date - 14) loop
    s := public._att_settings(o.id);
    if exists (select 1 from attendance_events where outlet_id = o.id and business_date = v_date and kind = 'in') then
      -- Có người chấm công hôm nay: nhắc chấm ra, nhắc ghi cuối ngày
      if v_t > s.checkout_deadline then
        for u in select i.user_id from attendance_events i where i.outlet_id = o.id and i.business_date = v_date and i.kind = 'in'
                   and not exists (select 1 from attendance_events x where x.outlet_id = o.id and x.user_id = i.user_id and x.business_date = v_date and x.kind = 'out') loop
          perform public._notify(o.id, 'checkout_missing', 'warn', 'Chưa chấm công cuối ngày',
            'Đã quá ' || to_char(s.checkout_deadline, 'HH24:MI') || '. Hôm nay chưa được tính công, chờ chủ cơ sở duyệt. Chấm ra ngay để chủ biết giờ về.',
            '/cham-ra', 'out-missing-' || o.id || '-' || u.user_id || '-' || v_date, 'user', u.user_id);
        end loop;
      end if;
      if not exists (select 1 from day_ends where outlet_id = o.id and business_date = v_date and status = 'active') then
        if v_t > s.day_end_deadline then
          for u in select i.user_id from attendance_events i where i.outlet_id = o.id and i.business_date = v_date and i.kind = 'in' loop
            perform public._notify(o.id, 'day_end_missing', 'warn', 'Chưa ghi cuối ngày ' || to_char(v_date, 'DD/MM'),
              'Đã quá ' || to_char(s.day_end_deadline, 'HH24:MI') || '. Chưa ghi thì ngày mai chưa chấm công được.',
              '/cuoi-ngay', 'end-missing-' || o.id || '-' || u.user_id || '-' || v_date, 'user', u.user_id);
          end loop;
        end if;
        if v_t > s.owner_alert_time then
          perform public._notify(o.id, 'day_end_missing', 'danger', 'Chưa ghi cuối ngày ' || to_char(v_date, 'DD/MM'),
            'Đã quá ' || to_char(s.owner_alert_time, 'HH24:MI') || ' · app đã nhắc nhân viên lúc ' || to_char(s.day_end_deadline, 'HH24:MI'),
            '/bao-cao-ngay', 'end-missing-owner-' || o.id || '-' || v_date, 'managers');
        end if;
      end if;
    elsif v_t > s.checkin_deadline then
      -- Không ai chấm công: chỉ báo chưa chấm công (ngày nghỉ bán thì không có nhắc nào sau đó)
      perform public._notify(o.id, 'attendance_missing', 'warn', 'Chưa ai chấm công đầu ngày ' || to_char(v_date, 'DD/MM'),
        'Đã quá ' || to_char(s.checkin_deadline, 'HH24:MI') || '. Hôm nay nghỉ bán thì bỏ qua.', '/dau-ngay', 'att-missing-' || o.id || '-' || v_date, 'all');
    end if;
  end loop;
  select count(*) - v_before into v_n from notifications;
  return v_n;
end $$;
