-- 0118 · Bước Chụp ảnh cơ sở, tách khỏi Ghi đầu ngày (Tùng 09/12/2026 15:25)
-- "Chụp ảnh bảng hiệu sẽ chụp thường lúc 7h-7h15. Nếu không chụp hoặc chụp muộn sau 7h15 cần có thông báo đến chủ, hiển thị ở việc cần xử lý.
--  Việc này là thêm một step nữa, không chung với Ghi đầu ngày. Ghi đầu ngày chỉ còn chấm công và đếm tiền két. Chụp ảnh bao gồm 3 thứ:
--  Quầy, bảng hiệu. Card xanh (chai) và card trắng (ly)."
-- Mỗi cơ sở mỗi ngày một lần chụp (outlet_photo_checks), 3 ảnh: quay, bang_hieu, card (card xanh và card trắng chung một ảnh).
-- Đủ 3 ảnh thì done_at là giờ máy chủ lúc gắn ảnh cuối. Ảnh nằm ở kho ảnh "attendance" (đường dẫn bắt đầu bằng mã cơ sở), giữ như ảnh chấm công.
-- Mốc giờ ở org_attendance_settings (photo_from 07:00, photo_until 07:15). Ghi đầu ngày không còn bắt ảnh: app bỏ bước ảnh khi chấm vào.

alter table public.org_attendance_settings add column if not exists photo_from time not null default '07:00';
alter table public.org_attendance_settings add column if not exists photo_until time not null default '07:15';

create table if not exists public.outlet_photo_checks (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  business_date date not null,
  created_by uuid not null references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  done_at timestamptz,
  unique (outlet_id, business_date)
);
create table if not exists public.outlet_photos (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  check_id uuid not null references public.outlet_photo_checks(id),
  kind text not null check (kind in ('quay', 'bang_hieu', 'card')),
  path text not null,
  created_by uuid not null references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  client_id uuid unique
);
create index if not exists outlet_photos_check on public.outlet_photos (check_id, kind, seq desc);
alter table public.outlet_photo_checks enable row level security;
alter table public.outlet_photos enable row level security;
create policy outlet_photo_checks_read on public.outlet_photo_checks for select to authenticated using (public.can_access_outlet(outlet_id));
create policy outlet_photos_read on public.outlet_photos for select to authenticated
  using (exists (select 1 from public.outlet_photo_checks c where c.id = check_id and public.can_access_outlet(c.outlet_id)));

-- Gắn một ảnh. Chụp lại cùng loại thì ảnh mới nhất được dùng (ảnh cũ vẫn giữ). Đủ 3 loại lần đầu thì ghi done_at; chụp sau 07:15 báo chủ.
create or replace function public.fn_add_outlet_photo(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid; v_kind text := p->>'kind'; v_path text := nullif(btrim(coalesce(p->>'path', '')), '');
  v_client uuid := nullif(p->>'client_id', '')::uuid; v_date date := public.vn_today(); c outlet_photo_checks; v_id uuid; s org_attendance_settings; v_t time;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if (select model from outlets where id = v_outlet) = 'KITCHEN' then raise exception 'Bếp không chụp ảnh cơ sở' using errcode = 'P0001'; end if;
  if v_kind not in ('quay', 'bang_hieu', 'card') then raise exception 'Loại ảnh không hợp lệ' using errcode = 'P0001'; end if;
  if v_client is not null then
    select id into v_id from outlet_photos where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_path is null or v_path not like v_outlet::text || '/%' then raise exception 'Đường dẫn ảnh không đúng cơ sở' using errcode = 'P0001'; end if;
  insert into outlet_photo_checks (outlet_id, business_date) values (v_outlet, v_date) on conflict (outlet_id, business_date) do nothing;
  select * into c from outlet_photo_checks where outlet_id = v_outlet and business_date = v_date;
  insert into outlet_photos (check_id, kind, path, client_id) values (c.id, v_kind, v_path, v_client) returning id into v_id;
  if c.done_at is null and (select count(distinct kind) from outlet_photos where check_id = c.id) = 3 then
    update outlet_photo_checks set done_at = now() where id = c.id;
    s := public._att_settings(v_outlet);
    v_t := (now() at time zone 'Asia/Ho_Chi_Minh')::time;
    if v_t > s.photo_until then
      perform public._notify(v_outlet, 'attendance_pending', 'warn', public._person_label(auth.uid()) || ' chụp ảnh cơ sở trễ ' || to_char(v_t, 'HH24:MI'),
        'Hạn ' || to_char(s.photo_until, 'HH24:MI') || '.', '/chup-anh', 'photo-late-' || c.id, 'managers');
    end if;
  end if;
  return jsonb_build_object('id', v_id, 'done', (select done_at is not null from outlet_photo_checks where id = c.id));
end $$;
revoke all on function public.fn_add_outlet_photo(jsonb) from public, anon;
grant execute on function public.fn_add_outlet_photo(jsonb) to authenticated;

-- Ảnh cơ sở một ngày: ảnh mới nhất của mỗi loại
create or replace function public.fn_outlet_photos(p_outlet uuid, p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.vn_today()); c outlet_photo_checks;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into c from outlet_photo_checks where outlet_id = p_outlet and business_date = v_date;
  return jsonb_build_object('date', v_date, 'done_at', c.done_at, 'by', case when c.id is not null then public._person_label(c.created_by) end,
    'photos', coalesce((select jsonb_object_agg(x.kind, jsonb_build_object('path', x.path, 'at', x.created_at, 'by', public._person_label(x.created_by)))
       from (select distinct on (kind) kind, path, created_at, created_by from outlet_photos where check_id = c.id order by kind, seq desc) x), '{}'::jsonb));
end $$;
revoke all on function public.fn_outlet_photos(uuid, date) from public, anon;
grant execute on function public.fn_outlet_photos(uuid, date) to authenticated;

create or replace function public._att_settings(p_outlet uuid) returns public.org_attendance_settings
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings;
begin
  select a.* into s from org_attendance_settings a join outlets o on o.org_id = a.org_id where o.id = p_outlet;
  if not found then
    s.checkin_earliest := '05:45'; s.checkin_deadline := '06:10'; s.late_cutoff := '07:00'; s.late_penalty_vnd := 30000; s.work_start := '06:00'; s.work_end := '11:00'; s.checkout_deadline := '11:30'; s.checkout_last := '15:00';
    s.day_end_deadline := '14:00'; s.owner_alert_time := '15:00'; s.photos_per_check := 2; s.photo_from := '07:00'; s.photo_until := '07:15'; s.photo_keep_days := 45;
  end if;
  return s;
end $$;

create or replace function public.fn_attendance_settings(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  s := public._att_settings(p_outlet);
  return jsonb_build_object('checkin_earliest', to_char(s.checkin_earliest, 'HH24:MI'), 'late_cutoff', to_char(s.late_cutoff, 'HH24:MI'), 'late_penalty_vnd', s.late_penalty_vnd, 'checkin_deadline', to_char(s.checkin_deadline, 'HH24:MI'), 'work_start', to_char(s.work_start, 'HH24:MI'),
    'work_end', to_char(s.work_end, 'HH24:MI'), 'checkout_deadline', to_char(s.checkout_deadline, 'HH24:MI'), 'checkout_last', to_char(s.checkout_last, 'HH24:MI'),
    'day_end_deadline', to_char(s.day_end_deadline, 'HH24:MI'), 'owner_alert_time', to_char(s.owner_alert_time, 'HH24:MI'),
    'photos_per_check', s.photos_per_check, 'photo_from', to_char(s.photo_from, 'HH24:MI'), 'photo_until', to_char(s.photo_until, 'HH24:MI'), 'photo_keep_days', s.photo_keep_days,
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
    'attendance', jsonb_build_object('checkin_earliest', to_char(a.checkin_earliest, 'HH24:MI'), 'late_cutoff', to_char(a.late_cutoff, 'HH24:MI'), 'late_penalty_vnd', a.late_penalty_vnd, 'checkin_deadline', to_char(a.checkin_deadline, 'HH24:MI'), 'work_start', to_char(a.work_start, 'HH24:MI'),
                                     'work_end', to_char(a.work_end, 'HH24:MI'), 'checkout_deadline', to_char(a.checkout_deadline, 'HH24:MI'),
                                     'checkout_last', to_char(a.checkout_last, 'HH24:MI'), 'day_end_deadline', to_char(a.day_end_deadline, 'HH24:MI'),
                                     'owner_alert_time', to_char(a.owner_alert_time, 'HH24:MI'), 'photos_per_check', a.photos_per_check, 'photo_from', to_char(a.photo_from, 'HH24:MI'), 'photo_until', to_char(a.photo_until, 'HH24:MI'), 'photo_keep_days', a.photo_keep_days),
    'cash', jsonb_build_object('keep_vnd', c.keep_vnd),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'model', o.model, 'sells_cooked', o.sells_cooked, 'kitchen_id', o.kitchen_id) order by (o.model = 'KITCHEN') desc, o.name)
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

  -- Gắn chi nhánh với bếp (0117): chỉ admin. value là mã bếp, rỗng thì bỏ gắn
  if v_key like 'kitchen_of:%' then
    if not public.is_org_admin() then raise exception 'Chỉ admin gắn được chi nhánh với bếp' using errcode = '42501'; end if;
    v_target := substr(v_key, 12)::uuid;
    if not exists (select 1 from outlets where id = v_target and org_id = v_org and model <> 'KITCHEN') then raise exception 'Chọn một chi nhánh trong chuỗi'; end if;
    if v_val <> '' and not exists (select 1 from outlets where id = v_val::uuid and org_id = v_org and model = 'KITCHEN') then raise exception 'Chọn một bếp trong chuỗi'; end if;
    select kitchen_id::text into v_old from outlets where id = v_target;
    update outlets set kitchen_id = nullif(v_val, '')::uuid where id = v_target;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, v_key, v_old, nullif(v_val, ''), auth.uid());
    return jsonb_build_object('key', v_key, 'value', v_val);
  end if;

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
    ('attendance.late_cutoff', 'org_attendance_settings', 'late_cutoff', 'time', null, null),
    ('attendance.late_penalty_vnd', 'org_attendance_settings', 'late_penalty_vnd', 'int', 0, 10000000),
    ('attendance.checkin_deadline', 'org_attendance_settings', 'checkin_deadline', 'time', null, null),
    ('attendance.work_start', 'org_attendance_settings', 'work_start', 'time', null, null),
    ('attendance.work_end', 'org_attendance_settings', 'work_end', 'time', null, null),
    ('attendance.checkout_deadline', 'org_attendance_settings', 'checkout_deadline', 'time', null, null),
    ('attendance.checkout_last', 'org_attendance_settings', 'checkout_last', 'time', null, null),
    ('attendance.day_end_deadline', 'org_attendance_settings', 'day_end_deadline', 'time', null, null),
    ('attendance.owner_alert_time', 'org_attendance_settings', 'owner_alert_time', 'time', null, null),
    ('attendance.photo_from', 'org_attendance_settings', 'photo_from', 'time', null, null),
    ('attendance.photo_until', 'org_attendance_settings', 'photo_until', 'time', null, null),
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

create or replace function public.fn_attention(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.vn_today()); v_out jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  with mine as (select o.id, o.name, o.org_id from outlets o where public.can_manage_outlet(o.id)),
  items as (
    -- Két lệch (cùng cách tính với màn Ghi cuối ngày)
    select 'tien' as kind, 3 as level, m.id as outlet_id, m.name as outlet,
           m.name || ': két ' || case when x.diff < 0 then 'thiếu ' else 'thừa ' end || public._vnd(abs(x.diff)::int) as title,
           coalesce('"' || d.money_note || '"', public._person_label(d.created_by) || ' ghi cuối ngày') as sub,
           '/bao-cao-ngay?o=' || m.id || '&d=' || d.business_date as link, d.created_at as at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      cross join lateral (select coalesce(d.cash_counted_vnd, 0) + coalesce(d.transfer_counted_vnd, 0)
                                 - case when d.cash_counted_vnd is not null then coalesce(d.cash_open_vnd, 0) else 0 end
                                 - coalesce(d.expected_cash_vnd, 0) - coalesce(d.expected_transfer_vnd, 0) as diff) x
     where (d.cash_counted_vnd is not null or d.transfer_counted_vnd is not null) and x.diff <> 0
    union all
    -- Nguyên liệu lệch vượt mức khi cân cuối ngày
    select 'kho', 3, m.id, m.name,
           m.name || ': ' || coalesce(raw.name, i.name) || case when w.diff_qty < 0 then ' thiếu ' else ' thừa ' end || round(abs(w.diff_qty)) || ' g',
           case when w.used_qty > 0 then round(abs(w.diff_qty) / w.used_qty * 100) || '% lượng dùng · ' else '' end
             || public._vnd(round(abs(w.diff_qty) * coalesce(public._std_unit_cost(w.ingredient_id, v_date), 0))::int) || ' đ'
             || coalesce(' · ' || public._person_label(d.created_by) || ': ' || w.reason, ''),
           '/bao-cao/doi-chieu-kho?o=' || m.id || '&d=' || v_date, d.created_at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      join day_end_weighs w on w.day_end_id = d.id and w.over
      join ingredients i on i.id = w.ingredient_id left join ingredients raw on raw.id = i.cooked_of
    union all
    -- Bán khi sổ báo hết, hoặc bán khi còn phiếu giao chưa nhận
    select 'kho', 2, m.id, m.name,
           m.name || ': ' || case when s.kind = 'not_received' then 'bán khi chưa nhận hàng' else 'bán ' || coalesce(p.short_name, 'món') || ' khi sổ báo hết' end,
           to_char(s.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || ' · ' || public._person_label(s.created_by) || ': "' || s.reason || '"',
           '/bao-cao-ngay?o=' || m.id || '&d=' || v_date, s.created_at
      from mine m join stock_out_sales s on s.outlet_id = m.id and s.business_date = v_date left join products p on p.id = s.product_id
    union all
    -- Phiếu chờ nhận hoặc chờ chốt khối lượng (tính cả phiếu cũ còn treo)
    select 'kho', case when public._transfer_state(t.id) = 'disputed' then 3 else 2 end, m.id, m.name,
           tt.name || ': ' || case when public._transfer_state(t.id) = 'disputed' then 'chờ chốt khối lượng ' || t.code
                                  when t.kind = 'deliver' then 'phiếu giao ' || t.code || ' chờ nhận'
                                  else 'phiếu trả về ' || t.code || ' chờ nhận' end,
           f.name || ' → ' || tt.name || ' · lập ' || to_char(t.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'),
           '/giao-hang/' || t.id, t.created_at
      from stock_transfers t join outlets f on f.id = t.from_outlet join outlets tt on tt.id = t.to_outlet
      -- Người quản lý nơi nhận thấy; nếu không quản lý nơi nhận thì người quản lý nơi gửi thấy (một dòng cho mỗi phiếu)
      join mine m on m.id = t.to_outlet or (m.id = t.from_outlet and not exists (select 1 from mine m2 where m2.id = t.to_outlet))
     where public._transfer_state(t.id) in ('sent', 'disputed') and t.business_date <= v_date
       and (public._transfer_state(t.id) = 'disputed' or t.business_date < v_date or t.kind <> 'deliver')
    union all
    -- Chấm vào trễ
    select 'cong', 1, m.id, m.name,
           m.name || ': ' || public._person_label(e.user_id) || ' chấm vào trễ ' || to_char(e.at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'),
           coalesce('"' || e.note || '"', 'Hạn chấm vào ' || to_char(s.checkin_deadline, 'HH24:MI')),
           '/bang-cong', e.at
      from mine m join attendance_events e on e.outlet_id = m.id and e.business_date = v_date and e.kind = 'in'
      join org_attendance_settings s on s.org_id = m.org_id
     where (e.at at time zone 'Asia/Ho_Chi_Minh')::time > s.checkin_deadline
    union all
    -- Chụp ảnh cơ sở trễ (sau 07:15) hoặc tới giờ mà chưa chụp (0118, Tùng 09/12 15:25)
    select 'anh', 2, m.id, m.name,
           m.name || ': ' || case when pc.id is null then 'chưa chụp ảnh cơ sở' else 'chụp ảnh cơ sở trễ ' || to_char(pc.done_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') end,
           'Chụp từ ' || to_char(s.photo_from, 'HH24:MI') || ' đến ' || to_char(s.photo_until, 'HH24:MI') || coalesce(' · ' || public._person_label(pc.created_by), ''),
           '/chup-anh?d=' || v_date, coalesce(pc.done_at, (v_date + s.photo_until) at time zone 'Asia/Ho_Chi_Minh')
      from mine m join outlets o on o.id = m.id and o.model <> 'KITCHEN'
      join org_attendance_settings s on s.org_id = m.org_id
      left join outlet_photo_checks pc on pc.outlet_id = m.id and pc.business_date = v_date
     where v_date >= date '2026-12-10'  -- bước Chụp ảnh có từ 10/12; trước đó không báo
       and exists (select 1 from attendance_events e where e.outlet_id = m.id and e.business_date = v_date and e.kind = 'in')
       and ((pc.done_at is null and (v_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.photo_until))
            or (pc.done_at at time zone 'Asia/Ho_Chi_Minh')::time > s.photo_until)
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'level', level, 'outlet_id', outlet_id, 'outlet', outlet, 'title', title, 'sub', sub, 'link', link, 'at', at)
           order by level desc, at), '[]'::jsonb) into v_out from items;
  return jsonb_build_object('date', v_date, 'items', v_out);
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
      -- Tới giờ mà chưa chụp ảnh cơ sở: báo chủ một lần (0118)
      if v_date >= date '2026-12-10' and v_t > s.photo_until and not exists (select 1 from outlet_photo_checks where outlet_id = o.id and business_date = v_date and done_at is not null) then
        perform public._notify(o.id, 'attendance_pending', 'warn', 'Chưa chụp ảnh cơ sở ' || to_char(v_date, 'DD/MM'),
          'Đã quá ' || to_char(s.photo_until, 'HH24:MI') || '. Ảnh quầy, bảng hiệu, card xanh và card trắng.', '/chup-anh', 'photo-missing-' || o.id || '-' || v_date, 'managers');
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
