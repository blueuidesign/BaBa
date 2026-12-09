-- Kho bếp theo lô (0105): số còn thuộc về lô mới nhất, hạn bán theo lô, hàng đang giao, chi nhánh đã ghi cuối ngày, lịch sử kế hoạch
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid;
  k uuid; prod uuid; raw uuid; cooked uuid; r jsonb; ks jsonb; it jsonb; tid uuid;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử kho', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (st, k, 'staff', 'active');
  select om.product_id, ri.ingredient_id into prod, raw
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = (f->>'org')::uuid and model <> 'KITCHEN';

  perform t.login(st);
  -- Hai mẻ: 3 ngày trước 200 g, hôm nay 500 g; giao 600 g → còn 100 g, thuộc lô hôm nay
  perform fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', raw, 'raw_qty', 200, 'cooked_qty', 200, 'cooked_on', vn_today() - 3));
  perform fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', raw, 'raw_qty', 500, 'cooked_qty', 500, 'cooked_on', vn_today()));
  select id into cooked from ingredients where cooked_of = raw;
  ks := fn_kitchen_stock(k);
  select e into it from jsonb_array_elements(ks->'cooked') e where (e->>'ingredient_id')::uuid = cooked;
  perform t.eq(jsonb_array_length(it->'lots'), 2, 'chưa giao: còn đủ hai lô');
  r := fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', 600, 'cooked_on', vn_today()))));
  tid := (r->>'id')::uuid;
  ks := fn_kitchen_stock(k);
  select e into it from jsonb_array_elements(ks->'cooked') e where (e->>'ingredient_id')::uuid = cooked;
  perform t.eq((it->>'qty')::numeric, 100::numeric, 'sổ đồ đã nấu còn 100 g');
  perform t.eq(jsonb_array_length(it->'lots'), 1, 'hàng ra lấy lô cũ trước: chỉ còn một lô');
  perform t.eq(it->'lots'->0->>'date', vn_today()::text, 'phần còn thuộc lô mới nhất');
  perform t.eq((it->'lots'->0->>'qty')::numeric, 100::numeric, 'lô mới nhất còn 100 g');
  perform t.eq(it->'lots'->0->>'expires', (vn_today() + 2)::text, 'lô có hạn bán theo ngày nấu');
  perform t.eq((ks->'in_transit'->0->>'id')::uuid, tid, 'phiếu chưa nhận hiện ở Đang giao');
  perform t.eq((ks->'in_transit'->0->>'grams')::numeric, 600::numeric, 'Đang giao ghi tổng gam');
  perform t.ok(ks->'branches'->0->'ended_at' = 'null'::jsonb, 'chi nhánh chưa ghi cuối ngày');

  perform fn_receive_transfer(jsonb_build_object('transfer_id', tid));
  perform t.eq(jsonb_array_length(fn_kitchen_stock(k)->'in_transit'), 0, 'nhận rồi thì không còn ở Đang giao');

  -- Lịch sử kế hoạch: chốt hai lần thì có hai dòng, bản cũ đã thay
  perform fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 9))));
  perform fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 3))));
  r := fn_delivery_plans(k);
  perform t.eq(jsonb_array_length(r), 2, 'lịch sử có hai kế hoạch');
  perform t.eq((select count(*)::int from jsonb_array_elements(r) e where e->>'status' = 'active'), 1, 'chỉ một kế hoạch đang chạy');

  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_kitchen_stock('%s')$q$, k), 'người lạ không xem kho bếp', 'không có quyền');
  perform t.logout();
end $$;
rollback;
