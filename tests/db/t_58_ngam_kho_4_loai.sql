-- 0136: kho 4 loại (khô, đã ngâm, đã nấu, cấp đông), mẻ ngâm, mẻ nấu lấy từ đã ngâm, nhập thẳng từng loại, kho theo loại,
-- tiền hủy mặt hàng đã ngâm theo giá hàng khô, kế hoạch có gợi ý bán và vật tư gửi kèm
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ow uuid := (f->>'owner')::uuid; k uuid; org uuid := (f->>'org')::uuid;
  dd uuid; bap uuid; soaked uuid; cooked uuid; frozen uuid; b1 jsonb; c1 jsonb; st jsonb; prod uuid; chai uuid; r jsonb; pid uuid;
  s0 numeric; d0 numeric;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử ngâm', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (ow, k, 'owner', 'active');
  select id into dd from ingredients where code = 'dau_do' and org_id = org;
  select id into bap from ingredients where code = 'bap' and org_id = org;
  update ingredients set cooked_at_kitchen = true where id in (dd, bap);
  -- 0143: bắp luộc trước khi tách hạt; kiểm thử này giữ bắp nấu thẳng từ khô như 0136
  update ingredients set needs_boil = false where id = bap;
  perform t.ok((select needs_soak from ingredients where id = dd), 'đậu đỏ là loại cần ngâm (Tùng 09:46)');
  perform t.ok(not (select needs_soak from ingredients where id = bap), 'bắp không ngâm');

  perform t.login(ow);
  -- Mặt hàng theo loại
  soaked := fn_state_item(dd, 'soaked');
  cooked := fn_state_item(dd, 'cooked');
  frozen := fn_state_item(dd, 'frozen');
  perform t.eq((select soaked_of from ingredients where id = soaked), dd, 'đã ngâm trỏ về khô');
  perform t.eq((select frozen_of from ingredients where id = frozen), cooked, 'cấp đông trỏ về đã nấu');
  perform t.eq(fn_state_item(dd, 'soaked'), soaked, 'gọi lại không tạo trùng');
  perform t.throws(format('select fn_state_item(%L, %L)', soaked, 'cooked'), 'chỉ chọn loại khô', 'khô');

  -- Nhập khô, ngâm hai lần
  perform fn_post_purchase(jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(),
    'lines', jsonb_build_array(jsonb_build_object('ingredient_id', dd, 'qty', 1000, 'unit_cost_vnd', 100), jsonb_build_object('ingredient_id', bap, 'qty', 500))));
  b1 := fn_post_soak_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'raw_qty', 400, 'client_id', gen_random_uuid()));
  perform t.eq(t.stock(k, 'dau_do'), 600::numeric, 'ngâm: kho khô trừ ngay');
  perform t.ok(jsonb_array_length((select x->'soaking' from jsonb_array_elements(fn_soak_batches(k)->'items') x where (x->>'ingredient_id')::uuid = dd)) = 1, 'mẻ đang ngâm');
  perform fn_finish_soak_batch(jsonb_build_object('batch_id', b1->>'id', 'soaked_qty', 800));
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = k and ingredient_id = soaked), 800::numeric, 'ngâm xong: kho đã ngâm cộng số cân sau');
  perform t.throws(format('select fn_post_soak_batch(%L)', jsonb_build_object('outlet_id', k, 'ingredient_id', bap, 'raw_qty', 100)), 'loại không ngâm thì không ghi mẻ ngâm', 'cần ngâm');
  perform t.throws(format('select fn_post_soak_batch(%L)', jsonb_build_object('outlet_id', a, 'ingredient_id', dd, 'raw_qty', 100)), 'mẻ ngâm chỉ ở bếp', 'bếp');

  -- Mẻ nấu: đậu đỏ lấy từ đã ngâm (lấy dư được), bắp lấy từ khô
  c1 := fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'raw_qty', 500, 'cooked_qty', 600));
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = k and ingredient_id = soaked), 300::numeric, 'nấu đậu đỏ trừ kho đã ngâm');
  perform t.eq(t.stock(k, 'dau_do'), 600::numeric, 'nấu đậu đỏ không trừ kho khô');
  perform t.eq((select source_ingredient_id from cook_batches where id = (c1->>'id')::uuid), soaked, 'mẻ nấu ghi lấy từ đã ngâm');
  perform fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', bap, 'raw_qty', 200, 'cooked_qty', 200));
  perform t.eq(t.stock(k, 'bap'), 300::numeric, 'bắp không ngâm: lấy từ khô');
  perform fn_reverse_cook_batch(jsonb_build_object('batch_id', c1->>'id', 'reason', 'ghi nhầm'));
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = k and ingredient_id = soaked), 800::numeric, 'hoàn tác mẻ nấu trả lại kho đã ngâm');
  perform t.throws(format('select fn_reverse_soak_batch(%L)', jsonb_build_object('batch_id', b1->>'id', 'reason', ' ')), 'hoàn tác mẻ ngâm phải có lý do', 'lý do');
  perform fn_reverse_soak_batch(jsonb_build_object('batch_id', b1->>'id', 'reason', 'ghi nhầm'));
  perform t.eq(t.stock(k, 'dau_do'), 1000::numeric, 'hoàn tác mẻ ngâm trả lại kho khô');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = k and ingredient_id = soaked), 0::numeric, 'hoàn tác mẻ ngâm trừ lại đã ngâm');

  -- Nhập thẳng đã ngâm; kho theo loại hiện 4 cột và phần nhập thẳng
  perform fn_post_purchase(jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(),
    'lines', jsonb_build_array(jsonb_build_object('ingredient_id', soaked, 'qty', 150))));
  st := fn_kitchen_states(k);
  perform t.eq((select (x->>'soaked')::numeric from jsonb_array_elements(st->'items') x where (x->>'ingredient_id')::uuid = dd), 150::numeric, 'kho theo loại: cột đã ngâm');
  perform t.eq((select (x->>'dry')::numeric from jsonb_array_elements(st->'items') x where (x->>'ingredient_id')::uuid = dd), 1000::numeric, 'kho theo loại: cột khô');
  perform t.eq((select (x->>'qty')::numeric from jsonb_array_elements(st->'direct') x where x->>'state' = 'soaked'), 150::numeric, 'nhập thẳng đã ngâm hiện riêng');

  -- Hủy đã ngâm ở bếp: tiền theo giá hàng khô khi đã ngâm chưa có giá riêng
  perform t.eq(_waste_unit_cost(org, soaked, vn_today()), _waste_unit_cost(org, dd, vn_today()), 'giá hủy đã ngâm = giá hàng khô');
  perform fn_post_ingredient_waste(jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(),
    'lines', jsonb_build_array(jsonb_build_object('ingredient_id', soaked, 'qty', 50, 'reason_code', 'hong'))));
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = k and ingredient_id = soaked), 100::numeric, 'hủy trừ kho đã ngâm');
  perform t.logout();

  -- Kế hoạch: gợi ý bán, vật tư từng chi nhánh, chốt có vật tư
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = org and model <> 'KITCHEN';
  select r2.product_id into prod from recipe_items ri join recipes r2 on r2.id = ri.recipe_id
   where ri.ingredient_id = dd and ri.recipe_id = current_recipe(r2.product_id, vn_today()) limit 1;
  insert into outlet_menu (outlet_id, product_id, enabled) values (a, prod, true) on conflict (outlet_id, product_id) do update set enabled = true;
  select id into chai from ingredients where code = 'chai_330' and org_id = org;
  perform t.login(ow);
  r := fn_delivery_plan(k);
  perform t.ok((r->'outlets'->0) ? 'pack', 'kế hoạch có danh sách vật tư từng chi nhánh');
  perform t.ok((r->'outlets'->0->'products'->0) ? 'sold_bottles_7' and (r->'outlets'->0->'products'->0) ? 'sold_cups_7', 'mỗi món có bán TB 7 ngày');
  perform t.ok((select (x->>'needs_soak')::boolean from jsonb_array_elements(r->'ingredients') x where x->>'raw_id' = dd::text), 'kế hoạch biết loại cần ngâm');
  r := fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'client_id', gen_random_uuid(),
        'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 9)),
        'pack', jsonb_build_array(jsonb_build_object('outlet_id', a, 'ingredient_id', chai, 'qty', 60))));
  pid := (r->>'id')::uuid;
  perform t.eq((select qty from delivery_plan_lines where plan_id = pid and ingredient_id = chai), 60::numeric, 'chốt kế hoạch có vật tư gửi kèm');
  perform t.ok((select (x->>'plan_soaked') is not null from jsonb_array_elements(fn_soak_batches(k)->'items') x where (x->>'ingredient_id')::uuid = dd), 'mẻ ngâm biết kế hoạch cần bao nhiêu');
end $$;
rollback;
