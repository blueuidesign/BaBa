-- 0122 · Tỷ lệ nấu từng loại hạt (Tùng 09/12/2026 16:11): "trong màn hình mẻ nấu, ở bước chuẩn bị lưu mẻ nấu, mặc định hạt gốc lấy ra đã điền sẵn
-- lượng cần lấy. Nấu xong cân được mặc định lấy theo tỷ lệ đã lưu. Tỷ lệ này hiện nay là 1:1 nhưng sau này có thể sửa được tỷ lệ cho từng loại hạt."
-- ingredients.cook_ratio: gam đã nấu ra từ 1 g gốc, mặc định 1 (tức 1:1 như đang dùng). Sửa ở Thiết lập (khóa cook_ratio:<mã hạt>, admin và chủ cơ sở).
-- Kế hoạch giao và Mẻ nấu dùng tỷ lệ này để tính hạt gốc cần lấy = gam đã nấu cần / tỷ lệ. Giá vốn không đổi (vẫn tính từ công thức, hàng gốc).

alter table public.ingredients add column if not exists cook_ratio numeric not null default 1 check (cook_ratio > 0);

create or replace function public._active_plan_json(p_kitchen uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'created_at', p.created_at, 'by', public._person_label(p.created_by),
    'date', (p.created_at at time zone 'Asia/Ho_Chi_Minh')::date,
    'days', coalesce((select s.plan_days from org_kitchen_settings s join outlets k on k.org_id = s.org_id where k.id = p_kitchen), 3),
    'cups', (select coalesce(sum(cups), 0) from delivery_plan_cups where plan_id = p.id),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('raw_id', c.raw_ingredient_id, 'cooked_id', c.cooked_ingredient_id, 'name', raw.name, 'unit', raw.unit,
        'deliver_qty', c.deliver_qty, 'need_qty', c.need_qty, 'cook_ratio', raw.cook_ratio,
        'raw_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = raw.id), 0),
        'cooked_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = c.cooked_ingredient_id), 0),
        'cooked_on', (select max(b.cooked_on) from cook_batches b where b.plan_id = p.id and b.raw_ingredient_id = raw.id and b.status = 'active'),
        'raw_done', coalesce((select sum(b.raw_qty) from cook_batches b where b.plan_id = p.id and b.raw_ingredient_id = raw.id and b.status = 'active'), 0),
        'cooked_done', coalesce((select sum(b.cooked_qty) from cook_batches b where b.plan_id = p.id and b.raw_ingredient_id = raw.id and b.status = 'active'), 0),
        'cooking', (select jsonb_build_object('id', b.id, 'raw_qty', b.raw_qty, 'at', b.created_at) from cook_batches b
                     where b.plan_id = p.id and b.raw_ingredient_id = raw.id and b.status = 'active' and b.cooked_qty is null order by b.created_at limit 1),
        'done_at', (select max(b.finished_at) from cook_batches b where b.plan_id = p.id and b.raw_ingredient_id = raw.id and b.status = 'active' and b.cooked_qty is not null))
        order by raw.sort_order, raw.name)
      from delivery_plan_cook c join ingredients raw on raw.id = c.raw_ingredient_id where c.plan_id = p.id), '[]'::jsonb),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
        'cups', (select coalesce(sum(cups), 0) from delivery_plan_cups where plan_id = p.id and outlet_id = o.id),
        'lines', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', l.ingredient_id, 'name', coalesce(raw.name, i.name), 'unit', i.unit, 'qty', l.qty, 'cooked', i.cooked_of is not null,
                      'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = l.ingredient_id), 0))
                      order by (i.cooked_of is null), coalesce(raw.sort_order, i.sort_order), coalesce(raw.name, i.name))
                    from delivery_plan_lines l join ingredients i on i.id = l.ingredient_id left join ingredients raw on raw.id = i.cooked_of
                   where l.plan_id = p.id and l.outlet_id = o.id), '[]'::jsonb),
        'products', coalesce((select jsonb_agg(jsonb_build_object('name', pr.short_name, 'cups', c.cups) order by pr.short_name)
                    from delivery_plan_cups c join products pr on pr.id = c.product_id where c.plan_id = p.id and c.outlet_id = o.id), '[]'::jsonb),
        -- phiếu giao bếp đã lập cho chi nhánh này từ lúc chốt kế hoạch (không tính phiếu đã hủy)
        'transfer', (select jsonb_build_object('id', t.id, 'code', t.code, 'state', public._transfer_state(t.id)) from stock_transfers t
                      where t.from_outlet = p_kitchen and t.to_outlet = o.id and t.created_at >= p.created_at and public._transfer_state(t.id) <> 'cancelled'
                      order by t.created_at limit 1)) order by o.name)
      from outlets o where exists (select 1 from delivery_plan_cups c where c.plan_id = p.id and c.outlet_id = o.id)), '[]'::jsonb))
    from delivery_plans p where p.kitchen_id = p_kitchen and p.status = 'active' order by p.created_at desc limit 1
$$;

create or replace function public.fn_delivery_plan(p_kitchen uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k outlets; v_today date := public.vn_today(); v_cups int; v_days int;
begin
  if auth.uid() is null or not public.can_access_outlet(p_kitchen) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into k from outlets where id = p_kitchen;
  if k.model <> 'KITCHEN' then raise exception 'Kế hoạch giao chỉ lập ở bếp chính. Chọn cơ sở bếp rồi mở lại.'; end if;
  select coalesce(max(plan_cups_per_day), 3), coalesce(max(plan_days), 3) into v_cups, v_days from org_kitchen_settings where org_id = k.org_id;
  perform public._cooked_item(raw.id)
     from ingredients raw
    where raw.org_id = k.org_id and raw.cooked_at_kitchen and raw.cooked_of is null and raw.status = 'active'
      and exists (select 1 from outlets o join outlet_menu om on om.outlet_id = o.id and om.enabled
                    join recipe_items ri on ri.recipe_id = public.current_recipe(om.product_id, v_today)
                   where o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id and ri.ingredient_id = raw.id);
  return jsonb_build_object(
    'cups_per_day', v_cups, 'days', v_days,
    -- Nước đường (0120): công thức mẻ syrup đang dùng; bếp chọn giao syrup đã nấu hay nguyên liệu cho từng chi nhánh
    'syrup', (select jsonb_build_object('ingredient_id', s.id, 'name', s.name, 'output_qty', br.output_qty,
                'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = s.id), 0),
                'items', (select jsonb_agg(jsonb_build_object('ingredient_id', i.id, 'name', i.name, 'unit', i.unit, 'qty', bi.qty,
                            'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = i.id), 0)) order by bi.qty desc)
                          from batch_recipe_items bi join ingredients i on i.id = bi.ingredient_id where bi.batch_recipe_id = br.id))
                from ingredients s join batch_recipes br on br.output_ingredient_id = s.id and br.status = 'approved'
               where s.org_id = k.org_id and s.code = 'syrup' order by br.version desc limit 1),
    'extras', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', a.id, 'name', a.name, 'unit', a.unit,
        'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = a.id), 0)) order by a.sort_order, a.name)
      from ingredients a where a.org_id = k.org_id and a.grp = 'additive' and a.status = 'active'
       and exists (select 1 from outlets o join outlet_menu om on om.outlet_id = o.id and om.enabled
                     join recipe_items ri on ri.recipe_id = public.current_recipe(om.product_id, v_today)
                    where o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id and ri.ingredient_id = a.id)), '[]'::jsonb),
    'active_plan', (select jsonb_build_object('id', dp.id, 'created_at', dp.created_at, 'by', public._person_label(dp.created_by)) from delivery_plans dp
                     where dp.kitchen_id = p_kitchen and dp.status = 'active' order by dp.created_at desc limit 1),
    'ingredients', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', c.id, 'raw_id', raw.id, 'name', raw.name, 'unit', c.unit, 'cook_ratio', raw.cook_ratio,
        'kitchen_cooked', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = c.id), 0),
        'kitchen_raw', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = raw.id), 0)) order by raw.sort_order, raw.name)
      from ingredients c join ingredients raw on raw.id = c.cooked_of where c.org_id = k.org_id and raw.cooked_at_kitchen), '[]'::jsonb),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
        'stock', coalesce((select jsonb_object_agg(c.id, s.q) from ingredients c
                    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = o.id and m.ingredient_id = c.id) s
                   where c.org_id = k.org_id and (c.cooked_of is not null or c.grp = 'additive' or c.code = 'syrup')), '{}'::jsonb),
        'products', coalesce((select jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.short_name, 'syrup_ml', p.cost_syrup_ml,
              'sold_recent', coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
                                        where od.outlet_id = o.id and od.status = 'active' and od.business_date >= v_today - v_days and ol.product_id = p.id), 0),
              'items', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', c.id, 'qty', ri.qty))
                          from recipe_items ri join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
                          join ingredients c on c.cooked_of = raw.id
                         where ri.recipe_id = public.current_recipe(p.id, v_today)), '[]'::jsonb),
              -- bột chuyển kho không nấu (thiết kế BC03)
              'extras', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', a.id, 'qty', ri.qty))
                          from recipe_items ri join ingredients a on a.id = ri.ingredient_id and a.grp = 'additive'
                         where ri.recipe_id = public.current_recipe(p.id, v_today)), '[]'::jsonb)) order by om.sort_order, p.short_name)
            from outlet_menu om join products p on p.id = om.product_id
           where om.outlet_id = o.id and om.enabled
             and exists (select 1 from recipe_items ri join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
                          where ri.recipe_id = public.current_recipe(p.id, v_today))), '[]'::jsonb)) order by o.name)
      from outlets o where o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id), '[]'::jsonb));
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
    -- Tỷ lệ nấu dùng để tính (0122): gam đã nấu ra từ 1 g gốc, mỗi loại hạt bếp nấu
    'cook_items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'cook_ratio', i.cook_ratio) order by i.sort_order, i.name)
                from ingredients i where i.org_id = v_org and i.cooked_at_kitchen and i.status = 'active'), '[]'::jsonb),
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
  -- Tỷ lệ nấu một loại hạt (0122, Tùng 09/12 16:11): gam đã nấu ra từ 1 g gốc, 0,1 tới 5
  if v_key like 'cook_ratio:%' then
    v_target := substr(v_key, 12)::uuid;
    if not exists (select 1 from ingredients where id = v_target and org_id = v_org and cooked_at_kitchen) then raise exception 'Chọn một loại hạt bếp nấu'; end if;
    v_val := replace(v_val, ',', '.');
    if v_val !~ '^[0-9]+([.][0-9]+)?$' or v_val::numeric < 0.1 or v_val::numeric > 5 then raise exception 'Tỷ lệ phải là số từ 0,1 đến 5 (gam đã nấu ra từ 1 g gốc)'; end if;
    select cook_ratio::text into v_old from ingredients where id = v_target;
    update ingredients set cook_ratio = v_val::numeric where id = v_target;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, v_key, v_old, v_val, auth.uid());
    return jsonb_build_object('key', v_key, 'value', v_val);
  end if;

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
