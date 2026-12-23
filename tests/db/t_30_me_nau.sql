-- Mẻ nấu (0096): chỉ ghi ở bếp, tự tạo mặt hàng đã nấu, trừ hàng gốc cộng hàng đã nấu kèm hạn bán, hoàn tác bằng dòng đảo
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; k uuid; st uuid := (f->>'staff')::uuid; raw uuid; add_i uuid; r jsonb; bid uuid; cooked uuid; cid uuid := gen_random_uuid();
  bal numeric; n int;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (st, k, 'staff', 'active'), ((f->>'owner')::uuid, k, 'owner', 'active');
  select id into raw from ingredients where org_id = (f->>'org')::uuid and grp = 'main' and unit = 'g' and status = 'active' order by code limit 1;
  select id into add_i from ingredients where org_id = (f->>'org')::uuid and grp <> 'main' and status = 'active' order by code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  -- 0143: bắp luộc trước khi tách hạt; kiểm thử này nấu thẳng từ hàng gốc
  update ingredients set needs_boil = false, needs_soak = false where id = raw;
  select count(*) into n from ingredients where cooked_of is not null and status = 'active';
  perform t.eq(n, 0, 'chưa ai nấu thì chưa có mặt hàng đã nấu nào');

  perform t.login(st);
  perform t.throws(format($q$select fn_post_cook_batch('{"outlet_id":"%s","ingredient_id":"%s","raw_qty":600,"cooked_qty":590}')$q$, a, raw), 'chi nhánh không ghi mẻ nấu', 'bếp chính');
  perform t.throws(format($q$select fn_post_cook_batch('{"outlet_id":"%s","ingredient_id":"%s","raw_qty":600,"cooked_qty":590}')$q$, k, add_i), 'chỉ nguyên liệu do bếp nấu mới ghi mẻ', 'danh sách bếp nấu');
  perform t.throws(format($q$select fn_post_cook_batch('{"outlet_id":"%s","ingredient_id":"%s","raw_qty":-1,"cooked_qty":5}')$q$, k, raw), 'không nhận số âm', 'số dương');

  r := fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', raw, 'raw_qty', 600, 'cooked_qty', 690, 'client_id', cid));
  bid := (r->>'id')::uuid; cooked := (r->>'cooked_ingredient_id')::uuid;
  perform t.eq((r->>'ratio')::numeric, 1.15, 'tỷ lệ nấu thật của mẻ: 690 / 600');
  perform t.ok((fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', raw, 'raw_qty', 600, 'cooked_qty', 690, 'client_id', cid))->>'duplicate')::boolean, 'gửi lại cùng client_id không tạo mẻ mới');
  perform t.ok((select cooked_of = raw and kind = 'made' and name like '% (đã nấu)' from ingredients where id = cooked), 'mặt hàng đã nấu được tạo, nối với hàng gốc');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = k and ingredient_id = raw;
  perform t.eq(bal, -600::numeric, 'kho bếp trừ hàng gốc');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = k and ingredient_id = cooked;
  perform t.eq(bal, 690::numeric, 'kho bếp cộng hàng đã nấu');
  perform t.ok((select expires_at = vn_today() + 2 from stock_movements where outlet_id = k and ingredient_id = cooked and reason = 'batch_in'), 'nấu hôm nay bán được tới hết ngày kia');

  -- Mẻ thứ hai dùng lại mặt hàng đã nấu, không tạo thêm
  r := fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', raw, 'raw_qty', 400, 'cooked_qty', 410));
  perform t.eq((r->>'cooked_ingredient_id')::uuid, cooked, 'mẻ sau dùng lại mặt hàng đã nấu');
  perform t.throws(format($q$select fn_post_cook_batch('{"outlet_id":"%s","ingredient_id":"%s","raw_qty":5,"cooked_qty":5}')$q$, k, cooked), 'không nấu lại hàng đã nấu', 'danh sách bếp nấu');
  r := fn_cook_batches(k);
  perform t.eq(jsonb_array_length(r->'batches'), 2, 'màn Mẻ nấu thấy 2 mẻ');
  perform t.eq((select (x->>'ratio')::numeric from jsonb_array_elements(r->'items') x where (x->>'ingredient_id')::uuid = raw), 1.1, 'tỷ lệ gộp các mẻ: 1100 / 1000');

  -- Hoàn tác: phải có lý do, kho về như trước mẻ đó
  perform t.throws(format($q$select fn_reverse_cook_batch('{"batch_id":"%s","reason":" "}')$q$, bid), 'hoàn tác phải có lý do', 'lý do');
  perform fn_reverse_cook_batch(jsonb_build_object('batch_id', bid, 'reason', 'Ghi nhầm số cân'));
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = k and ingredient_id = raw;
  perform t.eq(bal, -400::numeric, 'hoàn tác: hàng gốc cộng lại');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = k and ingredient_id = cooked;
  perform t.eq(bal, 410::numeric, 'hoàn tác: hàng đã nấu trừ lại');
  perform t.throws(format($q$select fn_reverse_cook_batch('{"batch_id":"%s","reason":"x"}')$q$, bid), 'không hoàn tác hai lần', 'đã hoàn tác');

  -- Mẻ đang nấu (0102): ghi số cân trước thì kho gốc trừ ngay; ghi số cân sau thì kho cộng hàng đã nấu
  perform t.login(st);
  r := fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', raw, 'raw_qty', 200));
  perform t.ok((r->>'cooking')::boolean, 'chưa có số cân sau: mẻ đang nấu');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = k and ingredient_id = raw;
  perform t.eq(bal, -600::numeric, 'đang nấu: kho gốc đã trừ');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = k and ingredient_id = cooked;
  perform t.eq(bal, 410::numeric, 'đang nấu: chưa cộng hàng đã nấu');
  perform t.ok((fn_cook_batches(k)->'batches'->0->>'cooking')::boolean, 'mẻ đang nấu đứng đầu danh sách');
  perform t.eq((select (x->>'ratio')::numeric from jsonb_array_elements(fn_cook_batches(k)->'items') x where (x->>'ingredient_id')::uuid = raw), 1.025, 'tỷ lệ chỉ tính mẻ đã xong: 410 / 400');
  perform t.throws(format($q$select fn_finish_cook_batch('{"batch_id":"%s","cooked_qty":0}')$q$, r->>'id'), 'số cân sau phải dương', 'số dương');
  perform fn_finish_cook_batch(jsonb_build_object('batch_id', r->>'id', 'cooked_qty', 230));
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = k and ingredient_id = cooked;
  perform t.eq(bal, 640::numeric, 'ghi số cân sau: kho cộng hàng đã nấu');
  perform t.throws(format($q$select fn_finish_cook_batch('{"batch_id":"%s","cooked_qty":5}')$q$, r->>'id'), 'không ghi số cân sau hai lần', 'đã có số cân sau');
  -- Hoàn tác mẻ đang nấu chỉ trả lại hàng gốc
  r := fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', raw, 'raw_qty', 50));
  perform fn_reverse_cook_batch(jsonb_build_object('batch_id', r->>'id', 'reason', 'Chưa nấu'));
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = k and ingredient_id = raw;
  perform t.eq(bal, -600::numeric, 'hoàn tác mẻ đang nấu: hàng gốc cộng lại');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = k and ingredient_id = cooked;
  perform t.eq(bal, 640::numeric, 'hoàn tác mẻ đang nấu: hàng đã nấu không đổi');

  -- Người lạ không xem, không ghi
  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_cook_batches('%s')$q$, k), 'người lạ không xem mẻ nấu', 'không có quyền');
  perform t.logout();
end $$;
rollback;
