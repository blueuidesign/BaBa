-- Trả về bếp và cấp đông (0104): loại phiếu, mã PG/TV, nhắc nhận hàng, ghi cuối ngày tự lập phiếu trả đồ hết hạn,
-- hoàn tác bản ghi thì hủy phiếu trả chưa nhận, bếp nhận thì hàng vào mặt hàng cấp đông, phiếu gắn kế hoạch
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  k uuid; prod uuid; raw uuid; cooked uuid; frozen uuid; r jsonb; tid uuid; ret uuid; de uuid; bal numeric; n int; items jsonb;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử trả về', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (st, k, 'staff', 'active');
  select om.product_id, ri.ingredient_id into prod, raw
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = (f->>'org')::uuid and model <> 'KITCHEN';
  cooked := _cooked_item(raw);
  -- 0195: tự trả về bếp mặc định tắt (t_95); bật cờ để giữ kiểm thử phần lập phiếu
  update org_kitchen_settings set auto_return_expired = true where org_id = (f->>'org')::uuid;

  perform t.login(st);
  -- Bếp giao 300 g đồ nấu cách đây 2 ngày: hôm nay là ngày bán cuối (cooked_sell_days mặc định 2)
  r := fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', 300, 'cooked_on', vn_today() - 2))));
  tid := (r->>'id')::uuid;
  perform t.eq((select kind from stock_transfers where id = tid), 'deliver', 'bếp gửi chi nhánh: phiếu giao');
  perform t.ok((r->>'code') like 'PG-%', 'phiếu giao có mã PG-');
  perform fn_remind_transfer(jsonb_build_object('transfer_id', tid));
  perform t.eq((select count(*)::int from stock_transfer_events where transfer_id = tid and kind = 'reminded'), 1, 'nhắc nhận hàng ghi vào lịch sử phiếu');
  perform t.ok(exists (select 1 from notifications where outlet_id = a and dedupe_key like 'transfer-remind-' || tid || '-%'), 'chi nhánh được báo nhắc nhận hàng');
  perform fn_receive_transfer(jsonb_build_object('transfer_id', tid));
  perform t.throws(format($q$select fn_remind_transfer('{"transfer_id":"%s"}')$q$, tid), 'phiếu đã nhận thì không nhắc', 'không cần nhắc');

  items := fn_day_end_weigh_items(a);
  perform t.ok((items->0->>'returns')::boolean, 'lô hết hạn bán hôm nay: màn cân báo sẽ trả về bếp');
  perform t.eq(items->0->>'sell_until', (vn_today())::text, 'ngày bán cuối = ngày nấu + 2');

  -- Ghi cuối ngày, cân còn 100 g: app lập phiếu trả 100 g về bếp
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb,
         'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'gross', 100, 'tare', 0, 'reason', 'Khác'))));
  de := (r->>'id')::uuid;
  select id into ret from stock_transfers where day_end_id = de;
  perform t.ok(ret is not null, 'lưu cuối ngày: có phiếu trả về bếp');
  perform t.eq((select kind || ' ' || to_outlet::text from stock_transfers where id = ret), 'return_expired ' || k::text, 'phiếu trả về vì hết hạn, gửi đúng bếp đã giao');
  perform t.ok((select code like 'TV-%' from stock_transfers where id = ret), 'phiếu trả về có mã TV-');
  perform t.eq((select qty from stock_transfer_lines where transfer_id = ret), 100::numeric, 'trả đúng số vừa cân');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = cooked;
  perform t.eq(bal, 0::numeric, 'kho chi nhánh về 0 sau khi trả');

  -- Chủ hoàn tác bản ghi cuối ngày khi bếp chưa nhận: phiếu trả bị hủy, kho chi nhánh cộng lại
  perform t.login(ow);
  perform fn_reverse_day_end(de);
  perform t.ok(exists (select 1 from stock_transfer_events where transfer_id = ret and kind = 'cancelled'), 'hoàn tác cuối ngày: phiếu trả chưa nhận bị hủy');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = cooked;
  perform t.eq(bal, 300::numeric, 'hoàn tác: kho chi nhánh về như trước khi ghi cuối ngày');

  -- Chủ ghi lại, rồi bếp nhận phiếu trả: hàng vào mặt hàng cấp đông, đồ đã nấu của bếp không đổi
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb,
         'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'gross', 100, 'tare', 0, 'reason', 'Khác'))));
  select id into ret from stock_transfers where day_end_id = (r->>'id')::uuid;
  perform t.login(st);
  perform fn_receive_transfer(jsonb_build_object('transfer_id', ret, 'checks', jsonb_build_array(jsonb_build_object('line_id', (select id from stock_transfer_lines where transfer_id = ret), 'qty', 95))));
  select id into frozen from ingredients where frozen_of = cooked;
  perform t.ok(frozen is not null, 'bếp nhận đồ trả về: app tạo mặt hàng cấp đông');
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = k and ingredient_id = frozen), 100::numeric, 'kho bếp cộng 100 g vào cấp đông');
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = k and ingredient_id = cooked), 0::numeric, 'đồ đã nấu của bếp không được cộng lại');
  -- 0207: bếp không có đồ đã nấu nên lúc giao trừ lùi vào hàng gốc
  perform t.eq((select round(sum(qty_delta) * _yield(raw)) from stock_movements where outlet_id = k and ingredient_id = raw), -300::numeric, 'giao 300 g khi kho đã nấu trống: trừ hàng gốc theo tỷ lệ');
  perform t.login(ow);
  perform fn_resolve_transfer_line(jsonb_build_object('line_id', (select id from stock_transfer_lines where transfer_id = ret), 'chosen', 'receiver'));
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = k and ingredient_id = frozen), 95::numeric, 'chốt số bếp cân: phần chỉnh vào hàng cấp đông');

  -- Chi nhánh tự gửi về bếp (không qua cuối ngày): trả về vì lý do khác
  perform t.login(st);
  r := fn_send_transfer(jsonb_build_object('from_outlet', a, 'to_outlet', k, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'qty', 50))));
  perform t.eq((select kind from stock_transfers where id = (r->>'id')::uuid), 'return_other', 'chi nhánh gửi về bếp: trả về vì lý do khác');
  perform fn_receive_transfer(jsonb_build_object('transfer_id', r->>'id'));
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = k and ingredient_id = raw and ref_id = (r->>'id')::uuid), 50::numeric, 'trả về lý do khác: vào đúng mặt hàng, không cấp đông');

  -- Phiếu lập từ Chia hàng gắn với kế hoạch
  r := fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 9))));
  -- (cùng một giao dịch kiểm thử nên phiếu giao ở trên có cùng giờ tạo với kế hoạch; gọi thẳng fn_send_transfer kèm plan_id như fn_share_plan làm)
  r := fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'kind', 'deliver', 'plan_id', r->>'id',
         'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', 50, 'cooked_on', vn_today()))));
  perform t.ok((select plan_id is not null from stock_transfers where id = (r->>'id')::uuid), 'phiếu giao gắn kế hoạch');
  perform t.ok(fn_stock_transfers(k, null, (r->>'id')::uuid)->0->'plan'->'products' <> '[]'::jsonb, 'màn phiếu thấy số ly theo kế hoạch');
  perform t.logout();
end $$;
rollback;
