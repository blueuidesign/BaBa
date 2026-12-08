-- Màn Bán ở chi nhánh dùng bếp (0098): số ly còn làm được theo sổ đồ đã nấu, chỉ tính hàng đã từng nhận; ghi lại lần bán khi sổ hết, khi chưa nhận hàng
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; st uuid := (f->>'staff')::uuid;
  prod uuid; raw uuid; need numeric; cooked uuid; r jsonb; x jsonb; tid uuid; n int;
begin
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  insert into memberships (user_id, outlet_id, role, status) values (st, b, 'staff', 'active');

  perform t.login(st);
  perform t.ok(not (fn_sale_availability(a)->>'enabled')::boolean, 'chi nhánh chưa dùng bếp: không có nhãn');
  perform t.logout();
  update outlets set sells_cooked = true where id = a;

  -- Bếp chưa giao lần nào: bán vẫn trừ đồ đã nấu (âm) nhưng màn Bán không gắn nhãn, không hỏi
  perform t.login(st);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  select id into cooked from ingredients where cooked_of = raw;
  r := fn_sale_availability(a);
  perform t.ok((r->>'enabled')::boolean, 'chi nhánh dùng bếp: bật');
  perform t.eq((r->>'low_cups')::int, 1, 'còn 1 ly mới gọi là sắp hết (Tùng 08/12 19:41)');
  perform t.eq(jsonb_array_length(r->'products'), 0, 'chưa từng nhận hàng đã nấu thì chưa gắn nhãn món nào');

  -- Cơ sở B giao đủ 2 ly rưỡi (trừ phần đã âm 1 ly) → còn làm được 2 ly
  r := fn_send_transfer(jsonb_build_object('from_outlet', b, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', need * 3.5, 'cooked_on', vn_today()))));
  tid := (r->>'id')::uuid;
  r := fn_sale_availability(a);
  perform t.eq(jsonb_array_length(r->'pending'), 1, 'có một phiếu giao chưa nhận');
  perform t.ok(not (r->>'pending_acked')::boolean, 'chưa ai bấm Bán trước hôm nay');
  perform fn_log_stock_out_sale(jsonb_build_object('outlet_id', a, 'kind', 'not_received', 'transfer_id', tid, 'reason', 'Bán trước'));
  perform t.ok((fn_sale_availability(a)->>'pending_acked')::boolean, 'đã ghi nhận bán trước khi nhận hàng');
  perform fn_receive_transfer(jsonb_build_object('transfer_id', tid));
  r := fn_sale_availability(a);
  perform t.eq(jsonb_array_length(r->'pending'), 0, 'nhận xong thì hết phiếu chờ');
  select e into x from jsonb_array_elements(r->'products') e where (e->>'product_id')::uuid = prod;
  perform t.eq((x->>'cups')::int, 2, 'còn làm được 2 ly theo sổ');
  perform t.eq((x->>'ingredient_id')::uuid, cooked, 'nguyên liệu quyết định là mặt hàng đã nấu');

  -- Bán 2 ly nữa: hết; ghi lại lần bán khi sổ hết, cùng nguyên liệu chỉ cần hỏi một lần trong ngày
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))));
  select e into x from jsonb_array_elements(fn_sale_availability(a)->'products') e where (e->>'product_id')::uuid = prod;
  perform t.eq((x->>'cups')::int, 0, 'bán hết 2 ly thì sổ báo hết');
  perform t.throws(format($q$select fn_log_stock_out_sale('{"outlet_id":"%s","kind":"out_of_stock","ingredient_id":"%s","reason":" "}')$q$, a, cooked), 'phải chọn lý do', 'lý do');
  perform fn_log_stock_out_sale(jsonb_build_object('outlet_id', a, 'kind', 'out_of_stock', 'ingredient_id', cooked, 'product_id', prod, 'on_hand', x->>'on_hand', 'reason', 'Trong hộp vẫn còn đủ'));
  perform t.ok((fn_sale_availability(a)->'asked') @> to_jsonb(array[cooked]), 'nguyên liệu này hôm nay đã hỏi rồi');
  select count(*) into n from notifications where outlet_id = a and audience = 'managers' and dedupe_key like 'stock-out-%';
  perform t.eq(n, 1, 'chủ được báo khi bán lúc sổ hết');

  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_sale_availability('%s')$q$, a), 'người lạ không xem được', 'không có quyền');
  perform t.logout();
end $$;
rollback;
