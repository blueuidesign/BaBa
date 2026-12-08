-- 0106 · Thiết lập: mọi con số đã chốt sửa được ở một chỗ, danh sách hộp để trừ bì (thiết kế BK12, CN10)
-- Nguồn: thiết kế BK12 "Các số anh chốt 08/12 nằm ở đây, không viết cứng trong code … Đổi một số thì áp dụng từ ngày đổi, số cũ giữ nguyên".
--   CN10: "Danh sách hộp do chủ đặt trong Thiết lập. App nhớ hộp của từng nguyên liệu cho lần sau." Biên bản 08/12 mục 7: tổng cân trừ khối lượng hộp,
--   danh sách hộp sẽ cung cấp sau. Tùng 08/12 22:22: tự làm tới sáng, câu hỏi gom để duyệt sau.
-- Cách làm:
--   · Một hàm đọc (fn_org_settings) và một hàm sửa (fn_set_org_setting) cho các bảng org_kitchen_settings, org_attendance_settings, org_cash_settings.
--     Chỉ sửa được những khóa có trong danh sách, kiểm khoảng giá trị. Mỗi lần sửa ghi một dòng vào org_settings_log (số cũ, số mới, ai, lúc nào).
--     "Áp dụng từ ngày đổi": các số đã dùng để tính (hạn bán trên phiếu, giờ công đã tính, bản ghi cuối ngày) đã lưu trong bản ghi đó, nên đổi số không làm đổi bản ghi cũ.
--   · Ai sửa được: admin và chủ cơ sở (có ít nhất một cơ sở là chủ trong tổ chức). Bật, tắt "chi nhánh dùng bếp" chỉ admin, vì đổi cách trừ kho lúc bán.
--   · Danh sách hộp: org_boxes (tên, khối lượng hộp rỗng). Thêm, sửa bằng dòng mới; bỏ hộp thì đánh dấu ngừng dùng, không xóa.

create table if not exists public.org_settings_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  key text not null,
  old_value text,
  new_value text,
  changed_by uuid not null references public.profiles(id),
  changed_at timestamptz not null default now()
);
create index if not exists org_settings_log_org on public.org_settings_log (org_id, changed_at desc);
alter table public.org_settings_log enable row level security;
create policy org_settings_log_read on public.org_settings_log for select to authenticated
  using (exists (select 1 from public.outlets o where o.org_id = org_settings_log.org_id and public.can_access_outlet(o.id)));

create table if not exists public.org_boxes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  name text not null check (length(btrim(name)) between 1 and 60),
  tare_g numeric not null check (tare_g >= 0 and tare_g <= 5000),
  status text not null default 'active' check (status in ('active', 'retired')),
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
alter table public.org_boxes enable row level security;
create policy org_boxes_read on public.org_boxes for select to authenticated
  using (exists (select 1 from public.outlets o where o.org_id = org_boxes.org_id and public.can_access_outlet(o.id)));

-- Người đang dùng có được sửa thiết lập của tổ chức không: admin, hoặc chủ của ít nhất một cơ sở trong tổ chức
create or replace function public._can_edit_org_settings(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_org_admin() or exists (select 1 from memberships m join outlets o on o.id = m.outlet_id
    where m.user_id = auth.uid() and m.role = 'owner' and m.status = 'active' and o.org_id = p_org)
$$;
revoke all on function public._can_edit_org_settings(uuid) from public, anon, authenticated;

-- Đọc toàn bộ thiết lập (BK12)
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
    'attendance', jsonb_build_object('checkin_deadline', to_char(a.checkin_deadline, 'HH24:MI'), 'work_start', to_char(a.work_start, 'HH24:MI'),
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
revoke all on function public.fn_org_settings(uuid) from public, anon;
grant execute on function public.fn_org_settings(uuid) to authenticated;

-- Sửa một con số. p: outlet_id (cơ sở đang dùng, để biết tổ chức), key, value. Khóa dạng "bảng.cột".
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
revoke all on function public.fn_set_org_setting(jsonb) from public, anon;
grant execute on function public.fn_set_org_setting(jsonb) to authenticated;

-- Thêm hộp, sửa hộp (bỏ hộp cũ, thêm dòng mới), bỏ hộp. p: outlet_id, id (khi sửa hoặc bỏ), name, tare_g, retire (true khi bỏ)
create or replace function public.fn_save_box(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_org uuid; v_id uuid := nullif(p->>'id', '')::uuid; v_new uuid; b org_boxes;
  v_name text := btrim(coalesce(p->>'name', '')); v_tare numeric := nullif(replace(coalesce(p->>'tare_g', ''), ',', '.'), '')::numeric;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = v_outlet;
  if not public._can_edit_org_settings(v_org) then raise exception 'Chỉ admin và chủ cơ sở sửa được danh sách hộp' using errcode = '42501'; end if;
  if v_id is not null then
    select * into b from org_boxes where id = v_id and org_id = v_org and status = 'active';
    if b.id is null then raise exception 'Không thấy hộp này, có thể đã bỏ'; end if;
    update org_boxes set status = 'retired' where id = v_id;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by)
    values (v_org, 'box', b.name || ' ' || b.tare_g || ' g', case when coalesce((p->>'retire')::boolean, false) then null else v_name || ' ' || v_tare || ' g' end, auth.uid());
    if coalesce((p->>'retire')::boolean, false) then return jsonb_build_object('id', v_id, 'retired', true); end if;
  end if;
  if v_name = '' then raise exception 'Cần tên hộp, ví dụ Hộp vuông lớn'; end if;
  if v_tare is null or v_tare < 0 then raise exception 'Khối lượng hộp phải là số không âm'; end if;
  insert into org_boxes (org_id, name, tare_g, sort_order, created_by) values (v_org, left(v_name, 60), v_tare, coalesce(b.sort_order, 0), auth.uid()) returning id into v_new;
  if v_id is null then insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, 'box', null, v_name || ' ' || v_tare || ' g', auth.uid()); end if;
  return jsonb_build_object('id', v_new);
end $$;
revoke all on function public.fn_save_box(jsonb) from public, anon;
grant execute on function public.fn_save_box(jsonb) to authenticated;
