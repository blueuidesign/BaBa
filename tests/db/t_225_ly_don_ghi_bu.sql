-- 0225: đơn ghi bù ngày cũ không lấy ly nhận sau ngày bán; sửa phiếu nhập có trước lần cân thì dòng Nhận thêm theo số mới, phần đã dùng giữ nguyên
begin;
do $$
declare
  f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; a uuid := (f->>'a')::uuid; ow uuid := (f->>'owner')::uuid;
  k uuid; prod uuid; raw uuid; cooked uuid; cup uuid; need numeric; c0 timestamptz := now() - interval '1 hour'; h date := vn_today() - 1; d0 date := vn_today();
  o uuid; de uuid; pu uuid; w day_end_weighs; x jsonb; r jsonb;
begin
  if (c0 at time zone 'Asia/Ho_Chi_Minh')::date <> d0 then raise notice 'bỏ qua t_225: quá gần nửa đêm'; return; end if;
  update org_cash_settings set backdate_on = true;
  perform t.login((f->>'admin')::uuid); k := fn_create_outlet('Bếp thử 0225', 'KITCHEN'); perform t.logout();
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, d0)
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g' where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw), day_end_weigh = (id = raw) where org_id = org;
  update ingredients set cook_ratio = 1, weigh_states = array['goc', 'san', 'dong'] where id = raw;
  update outlets set sells_cooked = true, kitchen_id = k where id = a;
  cooked := _cooked_item(raw); cup := _cup_item(prod, 'fresh');

  -- (1) Hôm nay nhận 3 ly; đơn ghi bù hôm qua trừ nguyên liệu, đơn hôm nay trừ ly
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at) values
    (a, cooked, need * 20, 'transfer_in', 'stock_transfers', gen_random_uuid(), h - 1, now() - interval '2 days'), (a, cup, 3, 'transfer_in', 'stock_transfers', gen_random_uuid(), d0, c0);
  perform t.login(ow);
  o := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', h, 'payment_method', 'transfer', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))))->>'id')::uuid;
  perform t.eq(_item_bal(a, cup), 3::numeric, 'đơn hôm qua không lấy ly hôm nay mới nhận');
  perform t.eq(_item_bal(a, cooked), need * 18, 'đơn hôm qua trừ nguyên liệu');
  perform fn_reverse_order(o, 'thử');
  perform t.ok(_item_bal(a, cup) = 3 and _item_bal(a, cooked) = need * 20, 'hủy đơn ghi bù: trả đúng nguyên liệu');
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  perform t.eq(_item_bal(a, cup), 2::numeric, 'đơn hôm nay vẫn lấy ly trước');
  -- Ly đã có từ hôm kia thì đơn hôm qua lấy ly như cũ
  update stock_movements set business_date = h - 1 where ingredient_id = cup and qty_delta = 3;
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', h, 'payment_method', 'transfer', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  perform t.eq(_item_bal(a, cup), 1::numeric, 'ly có từ trước ngày bán thì vẫn lấy ly');
  delete from stock_movements where ingredient_id = cup;

  -- (2) Hôm qua cân, hôm nay nhập 1.000 g, bán 2 ly, cân lại; sửa phiếu nhập thành 1.100 g
  delete from stock_movements where outlet_id = a; 
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at) values (a, cooked, 500, 'transfer_in', 'stock_transfers', gen_random_uuid(), h - 1, now() - interval '2 days');
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', h, 'lines', '[]'::jsonb,
    'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', 500))))))->>'id')::uuid;
  perform t.logout();
  update day_ends set created_at = now() - interval '1 day', weighed_at = null where id = de; update stock_movements set created_at = now() - interval '1 day' where outlet_id = a and ref_table = 'day_ends';
  perform t.login(ow);
  pu := (fn_post_purchase(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', d0, 'cash_source', 'outside', 'total_vnd', 0, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'qty', 1000))))->>'id')::uuid;
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'placed_at', c0 - interval '5 minutes', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))));
  perform t.logout();
  update purchases set created_at = c0 - interval '10 minutes' where id = pu; update stock_movements set created_at = c0 - interval '5 minutes' where outlet_id = a and business_date = d0;
  perform t.login(ow);
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighed_at', c0,
    'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'reason', 'Khác', 'note', 'thử', 'lines', jsonb_build_array(jsonb_build_object('state', 'goc', 'gross', 990), jsonb_build_object('state', 'san', 'gross', 500 - need * 2))))))->>'id')::uuid;
  perform t.logout();
  update day_ends set created_at = c0 where id = de; update stock_movements set created_at = c0 where ref_id = de;
  perform t.login(ow);
  select * into w from day_end_weighs where day_end_id = de and ingredient_id = raw;
  perform t.ok(w.in_qty = 1000 and w.used_qty = need * 2 and w.diff_qty = -10, format('trước khi sửa: nhận 1.000, dùng 2 ly, thiếu 10: %s %s %s', w.in_qty, w.used_qty, w.diff_qty));
  perform fn_edit_purchase(pu, 'thử', jsonb_build_object('client_id', gen_random_uuid(), 'business_date', d0, 'cash_source', 'outside', 'total_vnd', 0, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'qty', 1100))));
  select * into w from day_end_weighs where day_end_id = de and ingredient_id = raw;
  perform t.eq(w.in_qty, 1100::numeric, 'Nhận thêm theo số đã sửa');
  perform t.eq(w.used_qty, need * 2, 'phần đã dùng không đổi');
  perform t.ok(w.diff_qty = -110 and w.expected_qty = w.prev_qty + w.in_qty - w.used_qty + w.other_qty, 'thiếu 110, các dòng cộng đúng Lẽ ra còn');
  perform t.eq(_item_bal(a, raw), 990::numeric, 'kho giữ số cân');
  x := fn_weigh_trace(a, raw, d0); r := x->'row';
  perform t.ok((r->>'got')::numeric = 1100 and abs((r->>'rest')::numeric) <= 0.2, 'Vì sao lệch: nhận 1.100, không còn khoản khác');
  perform t.eq((x->'after'->>'other')::numeric, 0::numeric, 'phần sửa không cộng lần nữa ở Còn lại cuối ngày');
  perform t.logout();
end $$;
rollback;
