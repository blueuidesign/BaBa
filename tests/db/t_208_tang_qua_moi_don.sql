-- Tặng mỗi đơn một phần quà (0208): khoảng ngày, gạt tắt, trừ kho, giá vốn, sửa, đổi ngày, hủy, gửi lại, quyền đặt ngày
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb; x jsonb; o uuid; n uuid; d date := public.vn_today();
  cl uuid := gen_random_uuid(); qua uuid; ln jsonb; c0 numeric; pl jsonb;
begin
  select i.id into qua from ingredients i join outlets t on t.org_id = i.org_id where t.id = a and i.code = 'phan_qua';
  ln := jsonb_build_array(jsonb_build_object('product_id', t.product('md'), 'qty', 2));
  pl := jsonb_build_object('outlet_id', a, 'lines', ln);

  -- Chưa đặt ngày: không có quà, kể cả khi app gửi
  perform t.login((f->>'staff')::uuid);
  r := fn_post_order(pl || jsonb_build_object('gift_packs', 1));
  perform t.ok((select gift_packs is null from orders where id = (r->>'id')::uuid), 'ngoài chương trình: null');
  perform t.eq(t.stock(a, 'phan_qua'), 0::numeric, 'ngoài chương trình: kho không đổi');

  -- Quyền và kiểm giá trị
  perform t.throws(format('select fn_set_org_setting(%L::jsonb)', jsonb_build_object('outlet_id', a, 'key', 'cash.gift_range', 'value', d || '..')), 'nhân viên không đặt được', 'chủ cơ sở');
  perform t.login((f->>'owner')::uuid);
  perform t.throws(format('select fn_set_org_setting(%L::jsonb)', jsonb_build_object('outlet_id', a, 'key', 'cash.gift_range', 'value', d || '..' || (d - 1))), 'kết thúc trước bắt đầu', 'Ngày kết thúc');
  perform t.throws(format('select fn_set_org_setting(%L::jsonb)', jsonb_build_object('outlet_id', a, 'key', 'cash.gift_range', 'value', '')), 'thiếu ngày bắt đầu', 'ngày bắt đầu');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'cash.gift_range', 'value', d || '..'));
  perform t.eq(fn_org_settings(a)->'cash'->>'gift_from', d::text, 'Thiết lập đọc lại ngày bắt đầu');
  -- 0228: giá thật 5.000 đ từ 24/12/2026, trước đó chưa có giá
  perform t.eq(public._std_unit_cost(qua, date '2026-12-24'), 5000::numeric, 'một phần quà 5.000 đ từ 24/12');
  perform t.ok(public._std_unit_cost(qua, date '2026-12-23') is null, 'trước 24/12 chưa có giá');
  -- phần dưới dùng giá thử để không phụ thuộc ngày chạy kiểm thử
  delete from ingredient_std_costs where ingredient_id = qua;
  insert into ingredient_std_costs (org_id, ingredient_id, cost_per_unit, valid_from, note) select org_id, qua, 3000, d - 5, 'thử' from ingredients where id = qua;

  -- Trong khoảng ngày: app cũ không gửi vẫn tính 1; gửi lại cùng client_id không trừ hai lần
  perform t.login((f->>'staff')::uuid);
  perform t.eq(fn_gift_program(a)->>'from', d::text, 'nhân viên đọc được khoảng ngày');
  r := fn_post_order(pl || jsonb_build_object('client_id', cl)); o := (r->>'id')::uuid;
  perform fn_post_order(pl || jsonb_build_object('client_id', cl));
  perform t.eq((select gift_packs::int from orders where id = o), 1, 'mặc định 1 phần');
  perform t.eq(t.stock(a, 'phan_qua'), -1::numeric, 'trừ 1, gửi lại không trừ thêm');
  perform t.eq((select total_vnd from orders where id = o), 30000, 'tiền đơn không đổi');
  c0 := public._order_bag_cost(o);
  r := fn_post_order(pl || jsonb_build_object('gift_packs', 0)); n := (r->>'id')::uuid;
  perform t.eq((select gift_packs::int from orders where id = n), 0, 'gạt tắt: 0');
  perform t.eq(t.stock(a, 'phan_qua'), -1::numeric, 'gạt tắt: kho không đổi');
  perform t.eq(c0 - public._order_bag_cost(n), 3000::numeric, 'giá vốn đơn có quà cao hơn đúng 3.000');
  -- 0228: lãi theo ngày và lãi ròng theo tháng cùng trừ tiền quà (hai đơn có túi giống nhau, chênh đúng một phần quà)
  perform t.login((f->>'owner')::uuid);
  perform t.eq((fn_profit_report(a, d, d)->>'bag_cost')::numeric, 3 * public._order_bag_cost(n)::numeric + 3000, 'báo cáo ngày: túi của 3 đơn và 1 phần quà');
  perform t.eq((fn_net_report(a, d, d)->'months'->0->>'bag_cost')::numeric, 3 * public._order_bag_cost(n)::numeric + 3000, 'báo cáo tháng cùng số');
  perform t.eq((select (y->>'gift_pack_qty') || ':' || (y->>'gift_pack_cost') from (select fn_profit_report(a, d, d) y) q), '1:3000', 'dòng Gồm quà tặng, báo cáo ngày');
  perform t.eq((select (y->>'gift_pack_qty') || ':' || (y->>'gift_pack_cost') from (select fn_net_report(a, d, d)->'months'->0 y) q), '1:3000', 'dòng Gồm quà tặng, báo cáo tháng');
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format('select fn_post_order(%L::jsonb)', pl || jsonb_build_object('gift_packs', 2)), 'quá một phần', '0 hoặc 1');

  -- Đơn Tặng có quà, đánh dấu Tặng sau khi lưu giữ quà; đơn bổ sung cuối ngày không có
  r := fn_post_order(pl || jsonb_build_object('is_gift', true));
  perform t.eq((select gift_packs::int from orders where id = (r->>'id')::uuid), 1, 'đơn Tặng vẫn một phần quà');
  perform fn_set_order_gift(o, true);
  perform t.eq((select gift_packs::int from orders where id = o), 1, 'đánh dấu Tặng: quà giữ nguyên');
  perform t.login((f->>'owner')::uuid);
  perform t.eq((select (y->>'gift_pack_qty') || ':' || (y->>'gift_pack_cost') from (select fn_profit_report(a, d, d) y) q), '0:0', 'quà của đơn Tặng nằm ở Hao hụt, không nằm trong giá vốn');
  perform t.login((f->>'staff')::uuid);
  r := fn_post_order(pl || jsonb_build_object('channel', 'aggregate', 'gift_packs', 1));
  perform t.ok((select gift_packs is null from orders where id = (r->>'id')::uuid), 'đơn bổ sung cuối ngày không có quà');
  perform t.eq(t.stock(a, 'phan_qua'), -2::numeric, 'kho −2');

  -- Ngày trước khi bắt đầu: không có
  r := fn_post_order(pl || jsonb_build_object('business_date', d - 1, 'gift_packs', 1));
  perform t.ok((select gift_packs is null from orders where id = (r->>'id')::uuid), 'đơn hôm qua không có quà');

  -- Sửa đơn: app cũ không gửi thì giữ; gửi thì theo số mới
  r := fn_edit_order(n, jsonb_build_object('lines', ln), null); n := (r->>'id')::uuid;
  perform t.eq((select gift_packs::int from orders where id = n), 0, 'sửa không gửi: giữ 0');
  r := fn_edit_order(n, jsonb_build_object('lines', ln, 'gift_packs', 1), null); n := (r->>'id')::uuid;
  perform t.eq(t.stock(a, 'phan_qua'), -3::numeric, 'bật quà lúc sửa: trừ thêm 1');
  perform t.eq((select (old_row->>'gift_packs') || ':' || (new_row->>'gift_packs') from audit_log where row_id = n and action = 'edit'), '0:1', 'lịch sử sửa ghi số quà');

  -- Chương trình đổi ngày: đơn cũ giữ quà khi sửa, đơn mới không có
  perform t.login((f->>'owner')::uuid);
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'cash.gift_range', 'value', (d - 3) || '..' || (d - 2)));
  r := fn_edit_order(n, jsonb_build_object('lines', ln), null); n := (r->>'id')::uuid;
  perform t.eq((select gift_packs::int from orders where id = n), 1, 'hết chương trình: sửa đơn cũ vẫn giữ quà');
  r := fn_post_order(pl);
  perform t.ok((select gift_packs is null from orders where id = (r->>'id')::uuid), 'sau ngày kết thúc: không có quà');
  r := fn_post_order(pl || jsonb_build_object('business_date', d - 2));
  perform t.eq((select gift_packs::int from orders where id = (r->>'id')::uuid), 1, 'ngày kết thúc vẫn tính');
  perform t.eq(t.stock(a, 'phan_qua'), -4::numeric, 'kho −4');

  -- Đổi ngày bán: quà theo đơn, kho theo ngày; hủy: cộng lại
  x := fn_move_orders(array[n], d - 1); n := (x->'moved'->0->>'id')::uuid;
  perform t.eq((select gift_packs::int from orders where id = n), 1, 'đổi ngày giữ quà');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = qua and business_date = d - 1), -1::numeric, 'kho trừ ở ngày mới');
  perform t.eq(t.stock(a, 'phan_qua'), -4::numeric, 'đổi ngày không trừ hai lần');
  perform fn_reverse_order(n, 'thử');
  perform t.eq(t.stock(a, 'phan_qua'), -3::numeric, 'hủy đơn: cộng lại 1');
  perform t.eq((select sum(gift_packs)::int from orders where outlet_id = a and status = 'active'), 3, 'số quà báo cáo khớp kho');

  perform t.login((f->>'other')::uuid);
  perform t.ok(fn_gift_program(a) is null, 'người ngoài không đọc được');
end $$;
rollback;
