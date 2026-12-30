-- Túi 1 ly, 2 ly, giữ nhiệt theo đơn (0235): tự tính, tự chọn, chặn, sửa, đổi ngày, tặng, hủy, giá vốn, đơn cũ, quyền xem tiền
begin;
create function t.lines(p_n int) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('product_id', t.product('md'), 'qty', p_n)) $$;
create function t.bags(p_o uuid) returns text language sql as $$ select t.stock(p_o, 'tui')::int || ':' || t.stock(p_o, 'tui_2')::int || ':' || t.stock(p_o, 'tui_giu_nhiet')::int $$;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb; x jsonb; o uuid; n uuid; old uuid; d date := public.vn_today();
  s jsonb := jsonb_build_object('outlet_id', a); cool uuid; b0 numeric; c0 numeric;
begin
  select i.id into cool from ingredients i join outlets t on t.org_id = i.org_id where t.id = a and i.code = 'tui_giu_nhiet';
  perform t.eq(public._std_unit_cost(cool, date '2026-12-30'), 10000::numeric, 'giá chuẩn 10.000 đ');
  -- giá thử, không phụ thuộc ngày chạy
  delete from ingredient_std_costs where ingredient_id = cool;
  insert into ingredient_std_costs (org_id, ingredient_id, cost_per_unit, valid_from, note) select org_id, cool, 10000, d - 10, 'thử' from ingredients where id = cool;
  perform t.login((f->>'staff')::uuid);

  -- App không gửi: tự tính như trước, túi giữ nhiệt 0
  r := fn_post_order(s || jsonb_build_object('lines', t.lines(3))); o := (r->>'id')::uuid;
  perform t.eq((select bag_1 || ':' || bag_2 || ':' || bag_cool from orders where id = o), '1:1:0', '3 ly: 1 túi 2 ly, 1 túi 1 ly');
  perform t.eq(t.bags(a), '-1:-1:0', 'kho trừ theo đó');
  r := fn_post_order(s || jsonb_build_object('lines', t.lines(1)));
  perform t.eq(t.bags(a), '-2:-1:0', '1 ly: túi 1 ly');

  -- Tự chọn; 0 túi cũng được; tiền khách trả không đổi
  r := fn_post_order(s || jsonb_build_object('lines', t.lines(2), 'bag_1', 0, 'bag_2', 0, 'bag_cool', 2)); n := (r->>'id')::uuid;
  perform t.eq(t.bags(a), '-2:-1:-2', 'chỉ 2 túi giữ nhiệt');
  perform t.eq((r->>'total_vnd')::int, 30000, 'không cộng vào tiền khách trả');
  perform t.eq(public._order_bag_cost(n), 20000, 'tiền túi 2 × 10.000');
  perform t.throws(format('select fn_post_order(%L::jsonb)', s || jsonb_build_object('lines', t.lines(1), 'bag_2', 1)), 'đơn 1 ly không có túi 2 ly', 'Đơn 1 ly');
  perform t.throws(format('select fn_post_order(%L::jsonb)', s || jsonb_build_object('lines', t.lines(2), 'bag_cool', 100)), 'quá 99', 'từ 0 tới 99');
  perform t.throws(format('select fn_post_order(%L::jsonb)', s || jsonb_build_object('lines', t.lines(2), 'bag_1', -1)), 'số âm', 'từ 0 tới 99');
  perform t.eq(t.bags(a), '-2:-1:-2', 'đơn bị chặn không trừ kho');

  -- Màn Chi tiết đơn: nhân viên thấy số túi, không thấy tiền
  x := fn_order_bags(o);
  perform t.eq(jsonb_array_length(x), 2, 'hai loại túi');
  perform t.ok(x->0->>'code' = 'tui_2' and x->0->>'vnd' is null, 'nhân viên không thấy tiền túi');
  perform t.login((f->>'owner')::uuid);
  perform t.eq((fn_order_bags(n)->0->>'vnd')::int, 20000, 'chủ thấy tiền túi');
  perform t.login((f->>'other')::uuid);
  perform t.ok(fn_order_bags(n) is null, 'người ngoài không đọc được');
  perform t.login((f->>'owner')::uuid);

  -- Báo cáo ngày, tháng, Chi tiết giá vốn cùng số
  x := fn_profit_report(a, d, d);
  perform t.eq((x->>'cool_bag_qty') || ':' || (x->>'cool_bag_cost'), '2:20000', 'báo cáo ngày');
  b0 := (x->>'bag_cost')::numeric; c0 := (x->>'cogs')::numeric;
  perform t.eq(b0, 20000 + 3 * 350::numeric, 'tiền túi gồm cả ba loại');
  perform t.eq((select (y->>'cool_bag_qty') || ':' || (y->>'cool_bag_cost') || ':' || (y->>'bag_cost') from (select fn_net_report(a, d, d)->'months'->0 y) q), '2:20000:' || b0, 'báo cáo tháng');
  perform t.eq((fn_cogs_detail(a, d, d)->>'bag')::numeric, b0, 'Chi tiết giá vốn');
  perform t.eq((select (y->>'qty')::numeric::int from jsonb_array_elements(fn_cogs_detail(a, d, d)->'bags') y where y->>'code' = 'tui_giu_nhiet'), 2, 'có dòng túi giữ nhiệt');

  -- Đánh dấu Tặng: tiền túi sang Hao hụt; bỏ Tặng thì về lại
  perform fn_set_order_gift(n, true);
  x := fn_profit_report(a, d, d);
  perform t.eq((x->>'cool_bag_qty')::int, 0, 'đơn Tặng không nằm trong giá vốn');
  perform t.ok((x->>'gift_cost')::numeric >= 20000, 'nằm ở Hao hụt');
  perform fn_set_order_gift(n, false);
  perform t.eq((fn_profit_report(a, d, d)->>'cogs')::numeric, c0, 'bỏ Tặng: như cũ');

  -- Sửa đơn: không gửi thì giữ; đổi số ly thì túi 1, 2 ly tính lại, giữ nhiệt giữ nguyên; gửi thì theo số gửi
  r := fn_edit_order(n, jsonb_build_object('lines', t.lines(2)), null); n := (r->>'id')::uuid;
  perform t.eq((select bag_1 || ':' || bag_2 || ':' || bag_cool from orders where id = n), '0:0:2', 'cùng số ly: giữ nguyên');
  r := fn_edit_order(n, jsonb_build_object('lines', t.lines(5)), null); n := (r->>'id')::uuid;
  perform t.eq((select bag_1 || ':' || bag_2 || ':' || bag_cool from orders where id = n), '1:2:2', '5 ly: tính lại, giữ nhiệt giữ nguyên');
  perform t.eq(t.bags(a), '-3:-3:-2', 'kho theo đơn mới');
  r := fn_edit_order(n, jsonb_build_object('lines', t.lines(5), 'bag_1', 5, 'bag_2', 0, 'bag_cool', 1), null); n := (r->>'id')::uuid;
  perform t.eq(t.bags(a), '-7:-1:-1', 'kho theo số tự chọn');
  perform t.eq((select (old_row->>'bag_cool') || ':' || (new_row->>'bag_cool') from audit_log where row_id = n and action = 'edit'), '2:1', 'lịch sử sửa ghi số túi');

  -- Đổi ngày, hủy
  x := fn_move_orders(array[n], d - 1); n := (x->'moved'->0->>'id')::uuid;
  perform t.eq((select bag_1 || ':' || bag_2 || ':' || bag_cool from orders where id = n), '5:0:1', 'đổi ngày giữ số túi');
  perform t.eq(t.bags(a), '-7:-1:-1', 'đổi ngày không trừ hai lần');
  perform fn_reverse_order(n, 'thử');
  perform t.eq(t.bags(a), '-2:-1:0', 'hủy: cộng lại đủ');

  -- Đơn trước 0235: cột trống, vẫn thấy túi đã trừ, sửa thì có số
  r := fn_post_order(s || jsonb_build_object('lines', t.lines(3))); old := (r->>'id')::uuid;
  update orders set bag_1 = null, bag_2 = null, bag_cool = null where id = old;
  perform t.eq(jsonb_array_length(fn_order_bags(old)), 2, 'đơn cũ: thấy túi đã trừ');
  r := fn_edit_order(old, jsonb_build_object('lines', t.lines(3)), null);
  perform t.eq((select bag_1 || ':' || bag_2 || ':' || bag_cool from orders where id = (r->>'id')::uuid), '1:1:0', 'sửa đơn cũ: tự tính');
  perform t.eq(t.bags(a), '-3:-2:0', 'kho không trừ hai lần');

  -- Đơn bổ sung cuối ngày: như trước, không có túi giữ nhiệt
  r := fn_post_order(s || jsonb_build_object('lines', t.lines(2), 'channel', 'aggregate', 'bag_cool', 3));
  perform t.ok((select bag_cool is null and bag_1 is null from orders where id = (r->>'id')::uuid), 'đơn bổ sung: trống');
  perform t.eq(t.bags(a), '-3:-3:0', 'đơn bổ sung trừ theo cách cũ');
end $$;
rollback;
