-- 0120 · Nước đường (syrup): ghi mẻ theo số ml nấu ra, và đưa vào kế hoạch giao (Tùng 09/12/2026 15:57, 15:58)
-- "Khi vắng khách thì nhân viên sẽ nấu nước đường nên mình sẽ cấp nguyên liệu thô cho họ. Việc của họ báo thành phẩm đã nấu.
--  Nguyên liệu nước đường: nước đường thốt nốt, hoa nhài. Khi giao mình cũng sẽ cấp đầy đủ." "bếp cũng có thể nấu nước đường và cung cấp cho chi nhánh."
-- Hỏi lại: nhân viên gõ số ml syrup nấu ra; kế hoạch giao giao syrup đã nấu hoặc nguyên liệu, app gợi ý số ml, sửa được.
-- Công thức mẻ syrup đang dùng (0050, Hà 16/11): 800 g đường thốt nốt + 5 g hoa nhài + 700 ml nước → 1.250 ml.
-- Ghi mẻ: fn_post_syrup (chi nhánh và bếp) trừ nguyên liệu theo tỷ lệ số ml / 1.250, cộng syrup (batch_use, batch_in trên production_batches).
-- Hoàn tác: fn_reverse_syrup, có lý do, dòng đảo (reversal).

alter table public.production_batches add column if not exists output_qty numeric;
alter table public.production_batches add column if not exists status text not null default 'active' check (status in ('active', 'reversed'));
alter table public.production_batches add column if not exists reversal_reason text;

create or replace function public.fn_post_syrup(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; v_ml numeric := (p->>'ml')::numeric;
  v_org uuid; br batch_recipes; v_id uuid; v_date date := public.vn_today(); v_shelf int; v_exp date;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from production_batches where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_ml is null or v_ml <= 0 then raise exception 'Số ml nấu ra phải lớn hơn 0' using errcode = 'P0001'; end if;
  if v_ml > 20000 then raise exception 'Số ml quá lớn, kiểm tra lại (tối đa 20.000 ml một lần)' using errcode = 'P0001'; end if;
  select org_id into v_org from outlets where id = v_outlet;
  select b.* into br from batch_recipes b join ingredients s on s.id = b.output_ingredient_id
   where s.org_id = v_org and s.code = 'syrup' and b.status = 'approved' order by b.version desc limit 1;
  if br.id is null then raise exception 'Chưa có công thức nước đường. Báo admin thêm công thức rồi ghi lại.' using errcode = 'P0001'; end if;
  select shelf_days into v_shelf from ingredients where id = br.output_ingredient_id;
  v_exp := case when v_shelf is null then null else v_date + v_shelf end;
  insert into production_batches (outlet_id, client_id, batch_recipe_id, batch_count, business_date, expires_at, output_qty)
  values (v_outlet, v_client, br.id, greatest(0.01, round(v_ml / br.output_qty, 2)), v_date, v_exp, v_ml) returning id into v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select v_outlet, public._stock_item(v_outlet, bi.ingredient_id), -round(bi.qty * v_ml / br.output_qty, 2), 'batch_use', 'production_batches', v_id, v_date
    from batch_recipe_items bi where bi.batch_recipe_id = br.id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, lot_id, expires_at)
  values (v_outlet, br.output_ingredient_id, v_ml, 'batch_in', 'production_batches', v_id, v_date, v_id, v_exp);
  return jsonb_build_object('id', v_id, 'expires_at', v_exp,
    'used', (select jsonb_agg(jsonb_build_object('name', i.name, 'qty', round(bi.qty * v_ml / br.output_qty, 2), 'unit', i.unit)) from batch_recipe_items bi join ingredients i on i.id = bi.ingredient_id where bi.batch_recipe_id = br.id));
end $$;
revoke all on function public.fn_post_syrup(jsonb) from public, anon;
grant execute on function public.fn_post_syrup(jsonb) to authenticated;

create or replace function public.fn_reverse_syrup(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p->>'id')::uuid; v_reason text := btrim(coalesce(p->>'reason', '')); b production_batches;
begin
  select * into b from production_batches where id = v_id;
  if not found or auth.uid() is null or not public.can_access_outlet(b.outlet_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if b.status = 'reversed' then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  if v_reason = '' then raise exception 'Cần ghi lý do hoàn tác' using errcode = 'P0001'; end if;
  if b.created_by <> auth.uid() and not public.can_manage_outlet(b.outlet_id) then raise exception 'Chỉ người ghi hoặc chủ cơ sở hoàn tác được' using errcode = '42501'; end if;
  update production_batches set status = 'reversed', reversal_reason = v_reason where id = v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select outlet_id, ingredient_id, -qty_delta, 'reversal', 'production_batches', v_id, public.vn_today()
    from stock_movements where ref_table = 'production_batches' and ref_id = v_id and reason in ('batch_use', 'batch_in');
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.fn_reverse_syrup(jsonb) from public, anon;
grant execute on function public.fn_reverse_syrup(jsonb) to authenticated;

-- Các mẻ nước đường gần đây của một cơ sở
create or replace function public.fn_syrup_batches(p_outlet uuid, p_days int default 7) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return jsonb_build_object(
    'recipe', (select jsonb_build_object('output_qty', br.output_qty, 'note', br.note,
                 'items', (select jsonb_agg(jsonb_build_object('ingredient_id', i.id, 'name', i.name, 'unit', i.unit, 'qty', bi.qty,
                             'on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = public._stock_item(p_outlet, i.id)), 0)) order by bi.qty desc)
                           from batch_recipe_items bi join ingredients i on i.id = bi.ingredient_id where bi.batch_recipe_id = br.id),
                 'on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = s.id), 0))
                from ingredients s join outlets o on o.org_id = s.org_id and o.id = p_outlet
                join batch_recipes br on br.output_ingredient_id = s.id and br.status = 'approved'
               where s.code = 'syrup' order by br.version desc limit 1),
    'batches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'ml', coalesce(b.output_qty, b.batch_count * br.output_qty), 'date', b.business_date, 'at', b.created_at,
                 'by', public._person_label(b.created_by), 'status', b.status, 'reason', b.reversal_reason, 'mine', b.created_by = auth.uid()) order by b.created_at desc)
               from production_batches b join batch_recipes br on br.id = b.batch_recipe_id join ingredients s on s.id = br.output_ingredient_id and s.code = 'syrup'
              where b.outlet_id = p_outlet and b.business_date >= public.vn_today() - p_days), '[]'::jsonb));
end $$;
revoke all on function public.fn_syrup_batches(uuid, int) from public, anon;
grant execute on function public.fn_syrup_batches(uuid, int) to authenticated;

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
    'ingredients', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', c.id, 'raw_id', raw.id, 'name', raw.name, 'unit', c.unit,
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

create or replace function public.fn_lock_delivery_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_kitchen uuid := (p->>'kitchen_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; k outlets; v_id uuid; v_today date := public.vn_today(); v_n int;
begin
  if auth.uid() is null or not public.can_access_outlet(v_kitchen) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from delivery_plans where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  select * into k from outlets where id = v_kitchen;
  if k.model <> 'KITCHEN' then raise exception 'Kế hoạch giao chỉ chốt ở bếp chính. Chọn cơ sở bếp rồi làm lại.'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'cups', '[]'::jsonb)) x where coalesce((x->>'cups')::int, 0) < 0) then raise exception 'Số ly không được âm'; end if;

  update delivery_plans set status = 'replaced' where kitchen_id = v_kitchen and status = 'active';
  insert into delivery_plans (kitchen_id, client_id, created_by) values (v_kitchen, v_client, auth.uid()) returning id into v_id;
  insert into delivery_plan_cups (plan_id, outlet_id, product_id, cups)
  select v_id, o.id, om.product_id, sum((x->>'cups')::int)
    from jsonb_array_elements(coalesce(p->'cups', '[]'::jsonb)) x
    join outlets o on o.id = (x->>'outlet_id')::uuid and o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id
    join outlet_menu om on om.outlet_id = o.id and om.product_id = (x->>'product_id')::uuid and om.enabled
   where coalesce((x->>'cups')::int, 0) > 0
   group by o.id, om.product_id;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Kế hoạch chưa có món nào. Nhập số ly cho ít nhất một món rồi chốt.'; end if;

  -- Cần giao cho từng chi nhánh: số ly × công thức, trừ phần chi nhánh còn trên sổ (sổ âm coi như không còn)
  insert into delivery_plan_lines (plan_id, outlet_id, ingredient_id, qty)
  select v_id, n.outlet_id, n.ing, greatest(0, round(n.need - greatest(0, st.q)))
    from (select c.outlet_id, case when raw.cooked_at_kitchen then public._cooked_item(raw.id) else raw.id end as ing, sum(c.cups * ri.qty) as need
            from delivery_plan_cups c
            join recipe_items ri on ri.recipe_id = public.current_recipe(c.product_id, v_today)
            -- hàng bếp nấu, và bột (nhóm additive) chuyển kho không nấu (thiết kế BC03). Nguyên liệu chính không qua bếp (thanh long đỏ) chi nhánh tự lo.
            join ingredients raw on raw.id = ri.ingredient_id and (raw.cooked_at_kitchen or raw.grp = 'additive')
           where c.plan_id = v_id group by c.outlet_id, case when raw.cooked_at_kitchen then public._cooked_item(raw.id) else raw.id end) n
    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = n.outlet_id and m.ingredient_id = n.ing) st
   where round(n.need - greatest(0, st.q)) > 0;

  -- Nước đường (0120): p.syrup = [{outlet_id, ml, mode}]; mode 'syrup' giao syrup đã nấu, 'raw' giao nguyên liệu theo công thức mẻ đang dùng
  if exists (select 1 from jsonb_array_elements(coalesce(p->'syrup', '[]'::jsonb)) x where coalesce((x->>'ml')::numeric, 0) < 0) then raise exception 'Số ml nước đường không được âm'; end if;
  insert into delivery_plan_lines (plan_id, outlet_id, ingredient_id, qty)
  select v_id, z.outlet_id, z.ing, sum(z.q)
    from (select o.id as outlet_id, s.id as ing, (x->>'ml')::numeric as q
            from jsonb_array_elements(coalesce(p->'syrup', '[]'::jsonb)) x
            join outlets o on o.id = (x->>'outlet_id')::uuid and o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id
            join ingredients s on s.org_id = k.org_id and s.code = 'syrup'
           where coalesce(x->>'mode', 'raw') = 'syrup' and coalesce((x->>'ml')::numeric, 0) > 0
          union all
          select o.id, bi.ingredient_id, round(bi.qty * (x->>'ml')::numeric / br.output_qty)
            from jsonb_array_elements(coalesce(p->'syrup', '[]'::jsonb)) x
            join outlets o on o.id = (x->>'outlet_id')::uuid and o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id
            join ingredients s on s.org_id = k.org_id and s.code = 'syrup'
            join lateral (select * from batch_recipes b where b.output_ingredient_id = s.id and b.status = 'approved' order by b.version desc limit 1) br on true
            join batch_recipe_items bi on bi.batch_recipe_id = br.id
           where coalesce(x->>'mode', 'raw') = 'raw' and coalesce((x->>'ml')::numeric, 0) > 0) z
   where z.q > 0
   group by z.outlet_id, z.ing
  on conflict (plan_id, outlet_id, ingredient_id) do update set qty = delivery_plan_lines.qty + excluded.qty;

  -- Cần nấu: tổng cần giao trừ đồ đã nấu bếp đang có lúc chốt
  insert into delivery_plan_cook (plan_id, raw_ingredient_id, cooked_ingredient_id, deliver_qty, need_qty)
  select v_id, c.cooked_of, c.id, t.q, greatest(0, round(t.q - greatest(0, st.q)))
    from (select ingredient_id, sum(qty) as q from delivery_plan_lines where plan_id = v_id group by ingredient_id) t
    join ingredients c on c.id = t.ingredient_id and c.cooked_of is not null
    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = v_kitchen and m.ingredient_id = c.id) st;
  return jsonb_build_object('id', v_id);
end $$;
