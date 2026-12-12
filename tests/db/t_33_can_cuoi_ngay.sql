-- Cân nguyên liệu đã nấu lúc ghi cuối ngày (0099): bắt buộc cân, lẽ ra còn đã trừ chai tồn, vượt mức phải có lý do, sổ chỉnh theo số cân, hoàn tác thì chỉnh ngược
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  prod uuid; raw uuid; need numeric; cooked uuid; r jsonb; x jsonb; tid uuid; de uuid; bal numeric; n int; lines jsonb;
begin
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  update outlets set sells_cooked = true where id = a;
  -- 0138: nước đường cũng là dòng phải đếm; bài này chỉ kiểm đồ đã nấu nên tạm ngừng syrup (t_60 kiểm syrup)
  update ingredients set status = 'retired' where code = 'syrup';
  insert into memberships (user_id, outlet_id, role, status) values (st, b, 'staff', 'active');
  lines := jsonb_build_array(jsonb_build_object('product_id', prod, 'left_qty', 1, 'waste_qty', 0));

  perform t.login(st);
  perform t.eq(jsonb_array_length(fn_day_end_weigh_items(a)), 0, 'bếp chưa giao lần nào: không phải cân gì');
  -- Nhận 10 ly, bán 2 ly, còn 1 chai tồn → sổ còn 8 ly, lẽ ra còn trong hộp 7 ly
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))));
  select id into cooked from ingredients where cooked_of = raw;
  r := fn_send_transfer(jsonb_build_object('from_outlet', b, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', need * 10))));
  perform fn_receive_transfer(jsonb_build_object('transfer_id', r->>'id'));
  perform t.eq(jsonb_array_length(fn_day_end_weigh_items(a)), 1, 'đã nhận hàng đã nấu: phải cân mặt hàng đó');
  perform t.ok(fn_day_end_weigh_items(a)->0->>'expected_qty' is null, 'danh sách cân không lộ số trên sổ');
  -- 0149: tắt công tắc thì không phải cân gì (Tùng 10/12 20:53 tạm ẩn); bật lại để kiểm tiếp
  update org_kitchen_settings set weigh_enabled = false;
  perform t.eq(jsonb_array_length(fn_day_end_weigh_items(a)), 0, 'tạm ẩn bước cân: danh sách cân rỗng');
  update org_kitchen_settings set weigh_enabled = true;
  -- 0172: tắt riêng một cơ sở thì cơ sở đó không phải cân, cơ sở khác vẫn cân (Tùng 12/12 13:51)
  update outlets set weigh_enabled = false where id = a;
  perform t.eq(jsonb_array_length(fn_day_end_weigh_items(a)), 0, 'ẩn bước cân ở cơ sở này: danh sách cân rỗng');
  update outlets set weigh_enabled = true where id = a;
  perform t.eq(jsonb_array_length(fn_day_end_weigh_items(a)), 1, 'bật lại cơ sở: phải cân như cũ');

  perform t.throws(format($q$select fn_day_end_weigh_check('{"outlet_id":"%s","lines":[],"weighs":[]}')$q$, a), 'chưa cân đủ thì chưa xem đối chiếu', 'chưa cân');
  x := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', lines, 'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'gross', need * 7 + 110, 'tare', 110))))->0;
  perform t.eq((x->>'expected_qty')::numeric, need * 7, 'lẽ ra còn = sổ trừ phần nằm trong chai tồn');
  perform t.eq((x->>'diff_qty')::numeric, 0::numeric, 'cân đúng thì lệch 0');
  perform t.ok(not (x->>'over')::boolean, 'lệch 0 thì trong mức');
  x := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', lines, 'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'gross', need * 7 - 2, 'tare', 0))))->0;
  perform t.ok(not (x->>'over')::boolean, 'lệch 2 g: dưới mức tối thiểu 3 g thì cho qua');

  -- Thiếu số cân thì không lưu được; lệch vượt mức thì phải có lý do
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","lines":[]}')$q$, a, gen_random_uuid()), 'không cân thì không ghi cuối ngày được', 'Chưa cân đủ');
  perform t.throws(format($q$select fn_post_day_end(%L)$q$, jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', lines,
    'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'gross', need * 7 - 40, 'tare', 0)))::text), 'lệch vượt mức phải có lý do', 'vượt mức');
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', lines,
    'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'gross', need * 7 + 70, 'tare', 110, 'reason', 'Múc tay nhiều hơn công thức'))));
  de := (r->>'id')::uuid;
  perform t.ok((select over and diff_qty = -40 and net_qty = need * 7 - 40 and reason is not null from day_end_weighs where day_end_id = de), 'lưu số cân, lệch −40 g, có lý do');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = cooked;
  perform t.eq(bal, need * 8 - 40, 'sổ được chỉnh theo số cân, vẫn giữ phần nằm trong chai tồn');
  select count(*) into n from notifications where outlet_id = a and dedupe_key = 'weigh-over-' || de;
  perform t.eq(n, 1, 'chủ được báo khi có dòng lệch vượt mức');

  -- Chủ hoàn tác bản ghi: sổ về như trước khi cân
  perform t.login(ow);
  perform fn_reverse_day_end(de);
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = cooked;
  perform t.eq(bal, need * 8, 'hoàn tác: phần chỉnh sổ được đảo lại');
  perform t.logout();
end $$;
rollback;
