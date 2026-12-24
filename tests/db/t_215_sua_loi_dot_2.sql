-- 0215 Lỗi tìm được ở đợt test thứ hai: hàng tươi trong kế hoạch theo gam gốc, thẻ kho ngày đã kiểm.
begin;
do $$
declare f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; a uuid := (f->>'a')::uuid; ow uuid := (f->>'owner')::uuid; k uuid; prod uuid; raw uuid; ckd uuid; tl uuid;
        g numeric; y numeric; pl uuid; c jsonb; de uuid; u uuid;
begin
  perform t.login((f->>'admin')::uuid); k := fn_create_outlet('Bếp nháp 0215', 'KITCHEN'); perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (ow, k, 'owner', 'active');
  select id into tl from ingredients where code = 'thanh_long' and org_id = org;
  select r.product_id into prod from recipe_items ri join recipes r on r.id = ri.recipe_id where ri.ingredient_id = tl and r.id = current_recipe(r.product_id, vn_today()) limit 1;
  select ri.ingredient_id into raw from recipe_items ri join ingredients i on i.id = ri.ingredient_id where ri.recipe_id = current_recipe(prod, vn_today()) and i.grp = 'main' and i.id <> tl order by i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = org and grp = 'main';
  update ingredients set cook_ratio = 0.5 where id = tl;
  update outlets set sells_cooked = true, kitchen_id = k where id = a;
  insert into outlet_menu (outlet_id, product_id, enabled) values (a, prod, true) on conflict (outlet_id, product_id) do update set enabled = true;
  ckd := _cooked_item(raw);

  -- 1. Hàng tươi: cần 10 ly thì giao gam gốc = gam đã gọt ÷ tỷ lệ, trừ phần gốc chi nhánh còn; hàng bếp nấu giữ gam sẵn dùng
  select ri.qty into g from recipe_items ri where ri.recipe_id = current_recipe(prod, vn_today()) and ri.ingredient_id = tl;
  y := _yield(tl); perform t.eq(y, 0.5::numeric, 'tỷ lệ gọt còn một nửa');
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (a, tl, 30, 'purchase', 'purchases', gen_random_uuid(), vn_today() - 1);
  perform t.login(ow);
  pl := (fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'client_id', gen_random_uuid(), 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 10)))) ->> 'id')::uuid;
  perform t.eq((select qty from delivery_plan_lines where plan_id = pl and ingredient_id = tl), round(g * 2 * 10 - 30), 'hàng tươi: gam gốc');
  perform t.eq((select qty from delivery_plan_lines where plan_id = pl and ingredient_id = ckd),
    (select round(ri.qty * 10) from recipe_items ri where ri.recipe_id = current_recipe(prod, vn_today()) and ri.ingredient_id = raw), 'hàng bếp nấu: gam sẵn dùng như trước');

  -- 2. Thẻ kho: ngày kiểm theo nguyên liệu
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at) values (a, ckd, 500, 'transfer_in', 'stock_transfers', gen_random_uuid(), vn_today(), now() - interval '2 hours');
  c := fn_stock_card(a, ckd, vn_today());
  perform t.ok(c->'group' = 'null'::jsonb and c->'weigh' = 'null'::jsonb, 'chưa kiểm: không có số cân');
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', jsonb_build_array(
          jsonb_build_object('ingredient_id', raw, 'reason', 'Không rõ', 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', 480))),
          jsonb_build_object('ingredient_id', tl, 'reason', 'Không rõ', 'lines', jsonb_build_array(jsonb_build_object('state', 'goc', 'gross', 30))))))->>'id')::uuid;
  foreach u in array array[ckd, tl] loop
    c := fn_stock_card(a, u, vn_today());
    perform t.ok(c->'weigh' = 'null'::jsonb, 'không lấy số cộng chung làm số cân của một dạng');
    perform t.eq((c->'group'->>'id')::uuid, case when u = ckd then raw else tl end, 'mở được đối chiếu của nguyên liệu gốc');
  end loop;
  c := fn_stock_card(a, ckd, vn_today());
  perform t.eq((c->>'end')::numeric, 480::numeric, 'sổ cuối ngày là số vừa cân');
  perform t.eq((c->>'start')::numeric + (select sum((x->>'qty')::numeric) from jsonb_array_elements(c->'day') x), (c->>'end')::numeric, 'đầu ngày + phát sinh = cuối ngày');
  perform t.logout();
end $$;
rollback;
