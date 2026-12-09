-- 0128, 0129: bếp giao đồ cấp đông cho chi nhánh, chi nhánh nhận như đồ đã nấu (hạn bán = ngày nhận); rã đông phần cấp đông có sẵn; hoàn tác
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; k uuid; raw uuid; c uuid; fz uuid; r jsonb; th jsonb;
  q numeric;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử rã đông', 'KITCHEN');
  select id into raw from ingredients where org_id = (f->>'org')::uuid and grp = 'main' and unit = 'g' order by code limit 1;
  c := _cooked_item(raw); fz := _frozen_item(c);
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (k, fz, 500, 'count_adjust', 'stock_counts', gen_random_uuid(), vn_today());

  r := fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'client_id', gen_random_uuid(),
        'lines', jsonb_build_array(jsonb_build_object('ingredient_id', fz, 'qty', 300))));
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = k and ingredient_id = fz), 200::numeric, 'bếp: kho cấp đông trừ khi gửi');
  perform t.login((f->>'owner')::uuid);
  perform fn_receive_transfer(jsonb_build_object('transfer_id', r->>'id'));
  -- 0129: chi nhánh nhận đồ cấp đông thì coi như đồ đã nấu, hạn bán = ngày nhận
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = a and ingredient_id = fz), 0::numeric, 'chi nhánh: không giữ cấp đông');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = c and reason = 'transfer_in'), 300::numeric, 'chi nhánh: nhận vào đồ đã nấu');
  perform t.eq((select expires_at from stock_movements where outlet_id = a and ingredient_id = c and reason = 'transfer_in'), vn_today(), 'hạn bán = ngày nhận');
  -- Rã đông vẫn dùng được cho phần cấp đông đã nằm ở chi nhánh
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (a, fz, 300, 'count_adjust', 'stock_counts', gen_random_uuid(), vn_today());

  th := fn_thaw(jsonb_build_object('outlet_id', a, 'ingredient_id', fz, 'qty', 200, 'client_id', gen_random_uuid()));
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = fz), 100::numeric, 'rã đông: trừ cấp đông');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = c and ref_table = 'thaws'), 200::numeric, 'rã đông: cộng đồ đã nấu');
  perform t.throws(format($q$select fn_thaw('{"outlet_id":"%s","ingredient_id":"%s","qty":1}')$q$, a, c), 'không rã đông đồ không phải cấp đông', 'không phải đồ cấp đông');
  perform t.throws(format($q$select fn_reverse_thaw('{"thaw_id":"%s"}')$q$, th->>'id'), 'hoàn tác cần lý do', 'lý do');
  perform fn_reverse_thaw(jsonb_build_object('thaw_id', th->>'id', 'reason', 'bấm nhầm'));
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = fz), 300::numeric, 'hoàn tác: cấp đông về như cũ');
end $$;
rollback;
