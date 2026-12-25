-- 0222 (Tùng 25/12 10:12, 10:25; thiết kế SB01–SB06): sửa báo cáo cuối ngày thì giữ giờ đếm, giờ đong cũ; đếm lại tiền thì tính theo lúc này;
-- phiếu nhập có trước lần cân mà sửa sau thì kho giữ số đã cân. Kiểm thử chạy trong một giao dịch nên now() đứng yên, giờ của từng việc được lùi bằng tay.
begin;
do $$
declare
  f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  k uuid; prod uuid; raw uuid; cooked uuid; d0 date := vn_today(); de uuid; d2 uuid; d3 uuid; d4 uuid; h uuid; w jsonb; x jsonb; pu uuid; c0 timestamptz := now() - interval '3 hours'; v day_ends; i int; g int;
begin
  perform t.login((f->>'admin')::uuid); k := fn_create_outlet('Bếp thử 0222', 'KITCHEN'); perform t.logout();
  select om.product_id, ri.ingredient_id into prod, raw
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, d0) join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = org;
  update ingredients set cook_ratio = 1, weigh_states = array['goc', 'san', 'dong'] where id = raw;
  update ingredients set day_end_weigh = (id = raw) where org_id = org;
  update outlets set sells_cooked = true, kitchen_id = k where id = a;
  update org_attendance_settings set day_end_open = '00:00', day_end_target = '00:00';
  cooked := _cooked_item(raw);
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at) values (a, cooked, 2000, 'transfer_in', 'thu', gen_random_uuid(), d0 - 1, now() - interval '1 day');
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'reason', 'Khác', 'note', 'thử', 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'tare', 0, 'n', 1, 'gross', 1950))));

  -- Nhân viên đếm 200.000, cân 1.950 g (thiếu 50 g) lúc c0
  perform t.login(st);
  perform fn_confirm_cash_open(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 200000));
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', 200000, 'weighs', w))->>'id')::uuid;
  perform t.logout();
  update cash_opens set created_at = c0 - interval '1 hour' where outlet_id = a;
  update stock_movements set created_at = c0 where outlet_id = a and ref_table = 'day_ends';
  update day_ends set created_at = c0, weighed_at = c0 where id = de;
  perform t.eq((select diff_qty from day_end_weighs where day_end_id = de and ingredient_id = raw), -50::numeric, 'cân thiếu 50 g');

  -- Sau đó bán tiền mặt và nhập thêm 500 g
  perform t.login(ow);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  perform fn_post_purchase(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', d0, 'cash_source', 'outside', 'total_vnd', 0, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', 500))));

  -- (1) Sửa số đã ghi: giờ đếm, người ghi, lẽ ra trong hộp giữ nguyên dù két đã có thêm tiền bán
  d2 := (fn_edit_day_end(de, jsonb_build_object('client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', 200000, 'weighs', w))->>'id')::uuid;
  select * into v from day_ends where id = d2;
  perform t.ok(v.created_at = c0 and v.created_by = st and v.edited_by = ow and v.edited_at = now(), 'giữ giờ đếm, người ghi; ghi thêm ai sửa, lúc nào');
  perform t.eq(_cash_diff_count(a, d0, 200000), 0, 'vẫn khớp, đơn bán sau lúc đếm không làm ra thiếu');
  perform t.eq((select diff_qty from day_end_weighs where day_end_id = d2 and ingredient_id = raw), -50::numeric, 'lệch cân như cũ, hàng nhập sau không tính vào');

  -- (2) Sửa lần nữa khi đã lệch thật: dòng sổ của bản cũ không cộng dồn, xem trước bằng số lưu
  x := (select e from jsonb_array_elements(fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'business_date', d0, 'edit_id', d2, 'weighed_at', c0, 'lines', '[]'::jsonb, 'weighs', w))) e where (e->>'ingredient_id')::uuid = raw);
  perform t.eq((x->>'diff_qty')::numeric, -50::numeric, 'xem trước lần sửa thứ hai');
  d3 := (fn_edit_day_end(d2, jsonb_build_object('client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', 190000, 'cash_diff_reason', 'Không rõ', 'weighs', w))->>'id')::uuid;
  perform t.eq((select diff_qty from day_end_weighs where day_end_id = d3 and ingredient_id = raw), -50::numeric, 'lần sửa thứ hai lệch vẫn 50 g');
  perform t.eq(_cash_diff_count(a, d0, 190000), -10000, 'sửa số đếm thì so với lẽ ra của lúc đếm');

  -- (3) Đếm lại tiền: giờ mới, lẽ ra gồm cả tiền bán sau; ngày đã qua thì không đếm lại được
  g := (fn_cash_expected(a, d0))::int;
  d4 := (fn_edit_day_end(d3, jsonb_build_object('client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', g, 'recount', true, 'weighs', w))->>'id')::uuid;
  perform t.ok((select created_at = now() and stock_at = c0 from day_ends where id = d4) and g > 200000, 'đếm lại lấy giờ mới, kho vẫn theo lúc đong');
  perform t.eq(_cash_diff_count(a, d0, g), 0, 'đếm lại khớp với két bây giờ');
  update day_ends set business_date = d0 - 1 where id = d4;
  perform t.throws(format('select fn_edit_day_end(%L, %L)', d4, jsonb_build_object('client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', g, 'recount', true)), 'ngày đã qua không đếm lại', 'không đếm lại két được');
  update day_ends set business_date = d0 where id = d4;
end $$;
rollback;

-- Phiếu nhập có trước lần kiểm kho mà sửa sau
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ow uuid := (f->>'owner')::uuid; ing uuid; d0 date := vn_today(); pu uuid; r jsonb; b0 numeric; c uuid;
begin
  select i.id into ing from ingredients i where i.org_id = (f->>'org')::uuid and i.grp = 'main' and i.unit = 'g' and i.kind = 'purchased' and i.cooked_of is null order by i.code limit 1;
  perform t.login(ow);
  pu := (fn_post_purchase(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', d0, 'cash_source', 'outside', 'total_vnd', 0, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 1000))))->>'id')::uuid;
  perform t.eq(jsonb_array_length(fn_purchase_checked(pu)), 0, 'chưa kiểm lần nào sau phiếu');
  perform t.logout();
  update purchases set created_at = now() - interval '2 hours', doc_at = null where id = pu;
  update stock_movements set created_at = now() - interval '2 hours' where ref_id = pu;
  b0 := _item_bal(a, ing);
  perform t.login(ow);
  perform fn_post_count(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'mode', 'count', 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty_actual', b0 - 50))));
  r := fn_purchase_checked(pu)->0;
  perform t.ok(r->>'kind' = 'count' and (r->>'diff')::numeric = -50 and (r->>'qty')::numeric = 1000, 'nói đúng lần kiểm và số lệch');
  r := fn_edit_purchase(p_id => pu, p_reason => 'gõ nhầm', p => jsonb_build_object('client_id', gen_random_uuid(), 'business_date', d0, 'cash_source', 'outside', 'total_vnd', 0, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 1200))));
  perform t.eq(_item_bal(a, ing), b0 - 50, 'kho giữ số đã đếm');
  perform t.eq((select l.qty_actual - l.qty_book from stock_count_lines l join stock_counts s on s.id = l.stock_count_id where s.outlet_id = a and l.ingredient_id = ing), -250::numeric, 'phiếu nhiều hơn 200 g thì lần kiểm thiếu 250 g');
end $$;
rollback;
