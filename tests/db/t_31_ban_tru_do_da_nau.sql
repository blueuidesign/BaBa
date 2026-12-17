-- Chi nhánh dùng bếp (0097): bán và hủy chai trừ mặt hàng đã nấu, kể cả khi bếp chưa nấu (sổ âm); chi nhánh khác giữ như cũ; hủy đơn trả đúng mặt hàng
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; prod uuid; raw uuid; other_ing uuid; cooked uuid; need numeric; bal numeric; r jsonb; oid uuid; n int;
begin
  -- Chọn một món đang bán có công thức, lấy một nguyên liệu chính trong công thức làm nguyên liệu do bếp nấu
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipes rc on rc.product_id = om.product_id and rc.valid_to is null
    join recipe_items ri on ri.recipe_id = rc.id join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  perform t.ok(prod is not null, 'có món có công thức để thử');
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  update outlets set sells_cooked = true where id = a;
  -- 0138: nước đường cũng là dòng phải đếm; bài này chỉ kiểm đồ đã nấu nên tạm ngừng syrup (t_60 kiểm syrup)
  update ingredients set status = 'retired' where code = 'syrup';
  -- 0181: bài này không kiểm bước cân (t_33, t_85 kiểm) nên ẩn bước cân ở cơ sở A
  update outlets set weigh_enabled = false where id = a;

  perform t.login((f->>'staff')::uuid);
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))));
  oid := (r->>'id')::uuid;
  select id into cooked from ingredients where cooked_of = raw;
  perform t.ok(cooked is not null, 'bếp chưa nấu lần nào: bán vẫn tạo mặt hàng đã nấu');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = cooked and ref_id = oid;
  perform t.ok(bal < 0, 'bán trừ mặt hàng đã nấu, sổ âm cũng được');
  select count(*) into n from stock_movements where outlet_id = a and ingredient_id = raw and ref_id = oid;
  perform t.eq(n, 0, 'không trừ hàng gốc nữa');
  -- Nguyên liệu không do bếp nấu vẫn trừ đúng mặt hàng cũ
  select count(*) into n from stock_movements m join ingredients i on i.id = m.ingredient_id where m.outlet_id = a and m.ref_id = oid and i.cooked_of is not null and i.id <> cooked;
  perform t.eq(n, 0, 'nguyên liệu khác không bị đổi sang hàng đã nấu');

  -- Hủy đơn: trả lại đúng mặt hàng đã nấu
  perform t.logout();
  perform t.login((f->>'owner')::uuid);
  perform fn_reverse_order(oid, 'thử hủy');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = cooked;
  perform t.eq(bal, 0::numeric, 'hủy đơn: mặt hàng đã nấu về lại 0');

  -- Chi nhánh chưa dùng bếp: vẫn trừ hàng gốc như cũ
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values ((f->>'staff')::uuid, b, 'staff', 'active');
  perform t.login((f->>'staff')::uuid);
  r := fn_post_order(jsonb_build_object('outlet_id', b, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = b and ingredient_id = raw and ref_id = (r->>'id')::uuid;
  perform t.ok(bal < 0, 'chi nhánh chưa dùng bếp vẫn trừ hàng gốc');
  select count(*) into n from stock_movements where outlet_id = b and ingredient_id = cooked;
  perform t.eq(n, 0, 'chi nhánh chưa dùng bếp không đụng hàng đã nấu');

  -- Ghi cuối ngày ở chi nhánh dùng bếp: chai hủy trừ mặt hàng đã nấu
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'left_qty', 0, 'waste_qty', 1))));
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = cooked and reason = 'waste';
  perform t.ok(bal < 0, 'chai hủy cuối ngày trừ mặt hàng đã nấu');
  select count(*) into n from stock_movements where outlet_id = a and ingredient_id = raw and reason = 'waste';
  perform t.eq(n, 0, 'chai hủy không trừ hàng gốc');
  perform t.logout();
end $$;
rollback;
