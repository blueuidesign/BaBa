-- 0143: chế biến 4 bước. Bước cuối từng loại, bắp luộc ra sơ chế rồi tách hạt, mẻ ngâm gắn kế hoạch,
-- sửa một mẻ trong một lần, chốt thì khóa, mở lại được khi chưa có phiếu giao, màn fn_prep đủ số để rà soát
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ow uuid := (f->>'owner')::uuid; k uuid; org uuid := (f->>'org')::uuid;
  dd uuid; bap uuid; me uuid; prod uuid; pid uuid; r jsonb; s1 jsonb; s2 jsonb; c1 jsonb; it jsonb; luoc uuid; n int;
begin
  perform t.ok((select prep_final = 'rang' from ingredients where code = 'me' and org_id = org), 'mè: bước cuối là rang (Tùng 13:57)');
  perform t.ok((select prep_final = 'rang' and needs_soak from ingredients where code = 'gao_lut' and org_id = org), 'gạo lứt: ngâm rồi rang');
  perform t.ok((select prep_final = 'tach' and needs_boil from ingredients where code = 'bap' and org_id = org), 'bắp: luộc rồi tách hạt');
  perform t.ok((select prep_final = 'nau' from ingredients where code = 'dau_do' and org_id = org), 'đậu đỏ: bước cuối là nấu');

  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử chế biến', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (ow, k, 'owner', 'active');
  select id into dd from ingredients where code = 'dau_do' and org_id = org;
  select id into bap from ingredients where code = 'bap' and org_id = org;
  select id into me from ingredients where code = 'me' and org_id = org;
  update ingredients set cooked_at_kitchen = true where id in (dd, bap, me);
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = org and model <> 'KITCHEN';
  select r2.product_id into prod from recipe_items ri join recipes r2 on r2.id = ri.recipe_id
   where ri.ingredient_id = dd and ri.recipe_id = current_recipe(r2.product_id, vn_today()) limit 1;
  insert into outlet_menu (outlet_id, product_id, enabled) values (a, prod, true) on conflict (outlet_id, product_id) do update set enabled = true;

  perform t.login(ow);
  perform fn_post_purchase(jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(),
    'lines', jsonb_build_array(jsonb_build_object('ingredient_id', dd, 'qty', 2000), jsonb_build_object('ingredient_id', bap, 'qty', 1000), jsonb_build_object('ingredient_id', me, 'qty', 500))));
  r := fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'client_id', gen_random_uuid(),
        'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 9))));
  pid := (r->>'id')::uuid;

  -- Ngâm: mẻ tự gắn kế hoạch; số sau tính theo tỷ lệ ngâm khi app gửi sẵn
  s1 := fn_post_soak_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'raw_qty', 300, 'soaked_qty', 300, 'client_id', gen_random_uuid()));
  perform t.eq((select plan_id from soak_batches where id = (s1->>'id')::uuid), pid, 'mẻ ngâm gắn kế hoạch đang chạy');
  perform t.eq((select method from soak_batches where id = (s1->>'id')::uuid), 'ngam', 'mẻ ngâm có method ngam');

  -- Sửa mẻ ngâm: một lần gọi, mẻ cũ hoàn tác kèm lý do, kho khô đúng số mới
  s2 := fn_prep_redo(jsonb_build_object('kind', 'soak', 'batch_id', s1->>'id', 'raw_qty', 350, 'out_qty', 350, 'client_id', gen_random_uuid()));
  perform t.ok((select status = 'reversed' and reverse_reason = 'Sửa ở màn Chế biến' from soak_batches where id = (s1->>'id')::uuid), 'sửa: mẻ cũ hoàn tác có lý do');
  perform t.eq(t.stock(k, 'dau_do'), 1650::numeric, 'sửa: kho khô trừ theo số mới');

  -- Nấu hết đậu đã ngâm
  c1 := fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'raw_qty', 350, 'cooked_qty', 420));
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = k and ingredient_id = _soaked_item(dd)), 0::numeric, 'nấu hết đậu đã ngâm');

  -- Bắp: luộc (mẻ ngâm method luoc, mặt hàng đã luộc) rồi tách hạt từ bắp luộc
  r := fn_post_soak_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', bap, 'raw_qty', 600, 'soaked_qty', 700));
  luoc := (r->>'soaked_ingredient_id')::uuid;
  perform t.ok((select name like '% (đã luộc)' from ingredients where id = luoc), 'bắp sơ chế tên đã luộc');
  perform t.eq((select method from soak_batches where id = (r->>'id')::uuid), 'luoc', 'mẻ luộc có method luoc');
  perform fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', bap, 'raw_qty', 700, 'cooked_qty', 520));
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = k and ingredient_id = luoc), 0::numeric, 'tách hạt lấy từ bắp luộc');
  perform t.eq(t.stock(k, 'bap'), 400::numeric, 'tách hạt không trừ bắp gốc lần nữa');

  -- Rang mè lấy từ gốc
  perform fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', me, 'raw_qty', 200, 'cooked_qty', 180));
  perform t.eq(t.stock(k, 'me'), 300::numeric, 'rang mè trừ gốc');

  -- Màn Chế biến
  r := fn_prep(k);
  perform t.eq((r->'plan'->>'id')::uuid, pid, 'fn_prep theo kế hoạch đang chạy');
  select x into it from jsonb_array_elements(r->'plan'->'items') x where (x->>'raw_id')::uuid = dd;
  perform t.eq(jsonb_array_length(it->'pre'), 1, 'chỉ còn mẻ ngâm đang hiệu lực');
  perform t.eq((it->'ready'->0->>'out_qty')::numeric, 420::numeric, 'mẻ nấu có số cân sau');
  perform t.eq((it->>'ready_on_hand')::numeric, 420::numeric, 'sẵn dùng bếp có');
  perform t.ok(jsonb_array_length(it->'products') >= 1, 'biết món dùng loại này');
  perform t.ok(r->'plan'->'closed' = 'null'::jsonb, 'chưa chốt');
  perform t.eq((select (x->>'cups')::int from jsonb_array_elements(r->'plan'->'cups') x where (x->>'product_id')::uuid = prod and (x->>'outlet_id')::uuid = a), 9, 'rà soát theo ly: số ly kế hoạch của món');
  perform t.ok((select jsonb_array_length(x->'recipe') > 0 from jsonb_array_elements(r->'plan'->'cups') x where (x->>'product_id')::uuid = prod), 'rà soát theo ly: có công thức để tính');

  -- Chốt thì khóa: không ghi, không sửa, không hoàn tác
  perform fn_prep_close(jsonb_build_object('plan_id', pid));
  perform t.ok((fn_prep(k)->'plan'->'closed') <> 'null'::jsonb, 'đã chốt');
  perform t.throws(format('select fn_post_soak_batch(%L)', jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'raw_qty', 100, 'soaked_qty', 100)), 'đã chốt: không ghi mẻ mới', 'đã chốt');
  perform t.throws(format('select fn_prep_redo(%L)', jsonb_build_object('kind', 'cook', 'batch_id', c1->>'id', 'raw_qty', 350, 'out_qty', 400)), 'đã chốt: không sửa', 'đã chốt');
  perform t.throws(format('select fn_reverse_cook_batch(%L)', jsonb_build_object('batch_id', c1->>'id', 'reason', 'x')), 'đã chốt: không hoàn tác', 'đã chốt');

  -- Mở lại khi chưa có phiếu giao: sửa được
  perform fn_prep_reopen(jsonb_build_object('plan_id', pid));
  perform fn_prep_redo(jsonb_build_object('kind', 'cook', 'batch_id', c1->>'id', 'raw_qty', 350, 'out_qty', 400));
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = k and ingredient_id = _cooked_item(dd)), 400::numeric, 'mở lại rồi sửa: sẵn dùng theo số mới');
  select count(*) into n from prep_events where plan_id = pid;
  perform t.eq(n, 2, 'lịch sử chốt và mở lại còn nguyên');

  -- Có phiếu giao của kế hoạch thì không mở lại được
  perform fn_prep_close(jsonb_build_object('plan_id', pid));
  perform fn_share_plan(jsonb_build_object('plan_id', pid, 'lines', jsonb_build_array(jsonb_build_object('outlet_id', a, 'ingredient_id', _cooked_item(dd), 'qty', 100))));
  perform t.throws(format('select fn_prep_reopen(%L)', jsonb_build_object('plan_id', pid)), 'đã lập phiếu giao: không mở lại', 'phiếu giao');
  perform t.logout();
  perform t.throws(format('select fn_prep(%L)', k), 'người ngoài không xem được', 'quyền');
end $$;
rollback;
