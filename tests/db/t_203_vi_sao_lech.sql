-- 0203: Đối chiếu kho, bấm một nguyên liệu xem vì sao lệch. Các dòng cộng lại phải ra đúng Lẽ ra còn; đơn sau giờ cân nằm ở phần mang sang
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; k uuid; ow uuid := (f->>'owner')::uuid; org uuid := (f->>'org')::uuid;
  prod uuid; raw uuid; need numeric; cooked uuid; x jsonb; r jsonb; ts timestamptz := now() - interval '20 minutes'; o1 uuid;
begin
  if ((ts - interval '30 minutes') at time zone 'Asia/Ho_Chi_Minh')::date <> vn_today() then raise notice 'bỏ qua t_203: quá gần nửa đêm'; return; end if;
  perform t.login((f->>'admin')::uuid); k := fn_create_outlet('Bếp thử 0203', 'KITCHEN'); perform t.logout();
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw), day_end_weigh = (id = raw) where org_id = org;
  update ingredients set cook_ratio = 2, weigh_states = array['goc', 'san', 'dong'] where id = raw;
  update outlets set sells_cooked = true, kitchen_id = k where id = a;
  cooked := _cooked_item(raw);
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at)
  values (a, cooked, need * 20, 'transfer_in', 'stock_transfers', gen_random_uuid(), vn_today() - 1, now() - interval '1 day');
  perform t.login(ow);
  -- Hôm qua cân 20 ly
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 1, 'lines', '[]'::jsonb,
    'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', need * 20))))));
  -- Hôm nay: 3 ly trước giờ cân, hủy 2 ly, gửi về bếp 1 ly, 1 ly sau giờ cân, cân được 13 ly (thiếu 1)
  o1 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'placed_at', ts - interval '10 minutes', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 3))))->>'id')::uuid;
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'placed_at', ts + interval '5 minutes', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  perform fn_send_transfer(jsonb_build_object('from_outlet', a, 'to_outlet', k, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', need))));
  perform t.logout();
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (a, cooked, -need * 2, 'waste', 'waste_records', gen_random_uuid(), vn_today());
  perform t.login(ow);
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighed_at', ts,
    'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'reason', 'Đổ, rơi', 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', need * 13))))));
  x := fn_weigh_trace(a, raw, vn_today()); r := x->'row';
  perform t.eq((r->>'prev')::numeric, round(need * 20 / 2, 1), 'lần cân trước, quy gốc');
  perform t.eq((r->>'used')::numeric, round(need * 3 / 2, 1), 'bán tới giờ cân');
  perform t.eq((r->'split'->>'waste')::numeric, round(-need * 2 / 2, 1), 'hủy có ghi tách riêng');
  perform t.eq((r->'split'->>'sent')::numeric, round(-need / 2, 1), 'gửi về bếp tách riêng');
  perform t.ok(abs((r->>'rest')::numeric) <= 0.2, 'không còn khoản chưa giải thích được');
  perform t.eq((r->>'prev')::numeric + (r->>'got')::numeric - (r->>'used')::numeric + (r->'split'->>'waste')::numeric + (r->'split'->>'sent')::numeric + (r->>'rest')::numeric,
    (r->>'expected')::numeric, 'cộng các dòng ra đúng Lẽ ra còn');
  perform t.eq((r->>'diff')::numeric, (r->>'net')::numeric - (r->>'expected')::numeric, 'lệch khớp Đối chiếu kho');
  perform t.eq(jsonb_array_length(x->'orders'), 1, 'chỉ liệt kê đơn trước giờ cân');
  perform t.eq(x->'orders'->0->>'id', o1::text, 'đúng đơn');
  perform t.eq((x->'after'->>'sold')::numeric, round(need / 2, 1), 'đơn sau giờ cân ở phần mang sang');
  perform t.eq(((r->>'net')::numeric - (x->'after'->>'sold')::numeric + (x->'after'->>'other')::numeric), round(need * 12 / 2, 1), 'mang sang = cân được − bán sau');
  perform t.eq(jsonb_array_length(x->'history'), 1, 'có ngày hôm qua ở Các ngày trước');
  perform t.ok(jsonb_typeof(fn_weigh_trace(a, raw, vn_today() - 5)->'row') = 'null', 'ngày không cân: không có dòng');
  perform t.logout();
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format('select fn_weigh_trace(%L, %L, %L)', a, raw, vn_today()), 'nhân viên không xem', 'Chỉ chủ');
  perform t.logout();
end $$;
rollback;
