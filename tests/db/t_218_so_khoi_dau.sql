-- 0218: lần cân đầu sau khi đặt kho về 0 là số khởi đầu, phần thừa không vào lệch kho (Tùng 24/12 16:22);
-- ly chia sẵn thiếu có mặt ở báo cáo ngày, Tổng quan chuỗi, báo cáo nhân viên (I2, HB05, Tùng 24/12 16:23)
begin;
do $$
declare
  f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  k uuid; prod uuid; raw uuid; need numeric; cooked uuid; ly uuid; de uuid; w jsonb; w1 jsonb; x jsonb; od uuid; c0 uuid; kind text; cost numeric; d0 date := vn_today();
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử số khởi đầu', 'KITCHEN');
  perform t.logout();
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, d0)
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = org and grp = 'main';
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = org and model <> 'KITCHEN';
  update org_attendance_settings set day_end_open = '00:00', day_end_target = '00:00';
  cooked := _cooked_item(raw); ly := _cup_item(prod, 'fresh');
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (a, cooked, 500, 'transfer_in', 'thu', gen_random_uuid(), d0);
  w1 := jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', 700)));
  w := t.weigh_rest(a, jsonb_build_array(w1));

  -- Chưa đặt về 0: thừa 200 g vẫn là lệch
  perform t.login(ow);
  x := (select e from jsonb_array_elements(fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w))) e where (e->>'ingredient_id')::uuid = raw);
  perform t.ok((x->>'over')::boolean and not (x->>'baseline')::boolean, 'chưa đặt về 0: thừa là vượt mức');

  -- Đặt về 0 khi hộp còn hàng, bán 1 ly, rồi cân được 700 g
  perform fn_post_count(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'mode', 'reset', 'reason', 'Kiểm lại từ đầu', 'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'empty', true))));
  perform t.eq(_item_bal(a, cooked), 0::numeric, 'sổ về 0');
  od := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))))->>'id')::uuid;
  x := (select e from jsonb_array_elements(fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w))) e where (e->>'ingredient_id')::uuid = raw);
  perform t.ok((x->>'baseline')::boolean and not (x->>'over')::boolean and (x->>'diff_qty')::numeric > 0, 'Đối chiếu: số khởi đầu, không vượt mức');
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w))->>'id')::uuid;
  perform t.ok((select baseline and not over and diff_qty > 0 from day_end_weighs where day_end_id = de and ingredient_id = raw), 'lưu là số khởi đầu, giữ số lệch để xem');
  perform t.eq(_item_bal(a, cooked), 700::numeric, 'sổ vẫn chỉnh về số cân');
  perform t.eq((select coalesce(sum(vnd), 0) from _diff_rows(d0, d0) where outlet_id = a), 0::numeric, 'không vào lệch kho, Hao hụt');
  perform t.ok(fn_attention(d0)::text not like '%lệch quá mức%' and fn_attention(d0)::text not like '% thừa %', 'không vào Cần xử lý');
  x := (select e from jsonb_array_elements(fn_stock_check(a, d0, d0)->'rows') e where (e->>'ingredient_id')::uuid = raw);
  perform t.ok((x->>'baseline')::boolean and (x->>'money')::int = 0, 'Đối chiếu kho: số khởi đầu, 0 đồng');
  perform t.ok((fn_weigh_trace(a, raw, d0)->'row'->>'baseline')::boolean, 'Vì sao lệch: số khởi đầu');
  perform t.ok((select (e->>'baseline')::boolean from jsonb_array_elements(fn_day_end_weigh_detail(de)) e where (e->>'ingredient_id')::uuid = raw), 'báo cáo ngày: số khởi đầu');
  -- đơn bán trước giờ đong mà hủy muộn: số khởi đầu vẫn là số khởi đầu
  update day_ends set weighed_at = now() + interval '1 minute' where id = de;
  perform fn_reverse_order(od, 'thử');
  perform t.ok((select baseline and not over from day_end_weighs where day_end_id = de and ingredient_id = raw), 'hủy đơn muộn không biến thành vượt mức');
  perform fn_reverse_day_end(de);

  -- Cân lại thiếu so với sổ thì vẫn là lệch
  perform t.logout();
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (a, cooked, 2000 - _item_bal(a, cooked), 'transfer_in', 'thu', gen_random_uuid(), d0);
  perform t.login(ow);
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w))->>'id')::uuid;
  perform t.ok((select over and not baseline and diff_qty < 0 from day_end_weighs where day_end_id = de and ingredient_id = raw), 'thiếu sau khi đặt về 0 vẫn tính');
  perform fn_reverse_day_end(de);

  -- Đã cân một lần sau khi đặt về 0 thì lần sau so bình thường
  perform t.logout();
  update stock_counts set counted_at = now() - interval '3 days', business_date = d0 - 1 where outlet_id = a;
  perform t.ok(_weigh_start(a, d0, raw, 5, null), 'chưa cân lần nào sau khi đặt về 0');
  insert into day_ends (outlet_id, business_date, status, created_at) values (a, d0 - 1, 'active', now() - interval '1 day') returning id into c0;
  insert into day_end_weighs (day_end_id, ingredient_id, gross_qty, tare_qty, net_qty, expected_qty, diff_qty, used_qty, limit_qty, over, basis) values (c0, raw, 1, 0, 1, 1, 0, 0, 3, false, 'raw');
  perform t.ok(not _weigh_start(a, d0, raw, 5, null), 'đã có số khởi đầu thì lần sau so bình thường');
  delete from day_end_weighs where day_end_id = c0; delete from day_ends where id = c0;
  -- Đặt lại nhưng ghi số thật (khác 0) thì lần cân sau so bình thường
  update stock_count_lines set qty_actual = 100 where stock_count_id in (select id from stock_counts where outlet_id = a) and ingredient_id = cooked;
  perform t.ok(not _weigh_start(a, d0, raw, 5, null), 'phiếu ghi số thật không phải đặt về 0');

  -- Ly chia sẵn thiếu 1: báo cáo ngày, Tổng quan chuỗi, báo cáo nhân viên
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (a, ly, 3, 'transfer_in', 'thu', gen_random_uuid(), d0);
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values (a, st, d0, 'in', now());
  perform t.login(ow);
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb,
          'weighs', t.weigh_rest(a, jsonb_build_array(w1, jsonb_build_object('product_id', prod, 'fresh', 2, 'frozen', 0)))))->>'id')::uuid;
  cost := round(-_cup_unit_cost(prod, d0));
  x := fn_day_end_cup_detail(de)->0;
  perform t.ok((x->>'short')::int = 1 and (x->>'net')::int = 2 and (x->>'expected')::int = 3 and (x->>'money')::numeric = cost, 'báo cáo ngày: thiếu 1 ly kèm tiền');
  perform t.eq((select (e->>'cup_short')::int from jsonb_array_elements(fn_chain_overview(d0, d0)->'outlets') e where (e->>'id')::uuid = a), 1, 'Tổng quan chuỗi: thiếu 1 ly');
  x := fn_staff_month(a, st, d0, d0);
  perform t.ok((x->>'cup_short')::int = 1 and (x->>'cup_vnd')::numeric = cost and x->'events'->0->>'title' is not null and x->>'events' like '%thiếu ly chia sẵn%1 ly%', 'báo cáo nhân viên: thiếu 1 ly');
  perform t.logout(); perform t.login((f->>'other')::uuid);
  perform t.throws(format('select fn_day_end_cup_detail(%L)', de), 'người ngoài không xem được', 'quyền');
  perform t.logout();
end $$;
rollback;
