-- Card khách đưa cộng lại vào kho (0200): cộng đủ, bớt card hỏng, sửa sau khi lưu, hủy, sửa đơn, đổi ngày, tặng
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb; o uuid; n uuid; d date := public.vn_today();
  md uuid := t.product('md'); card uuid; s0 numeric; ln jsonb; x jsonb;
begin
  select i.id into card from ingredients i join outlets t on t.org_id = i.org_id where t.id = a and i.code = 'card_moi';
  ln := jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2)); -- 30.000
  perform t.login((f->>'staff')::uuid);
  select coalesce(sum(qty_delta), 0) into s0 from stock_movements where outlet_id = a and ingredient_id = card;

  -- App cũ không gửi card_returned: cộng đủ
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'card_count', 3, 'lines', ln)); o := (r->>'id')::uuid;
  perform t.eq((select card_returned from orders where id = o), 3, 'không gửi thì cộng đủ 3');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = card) - s0, 1::numeric, 'bán 2 phần trừ 2, khách trả 3: kho +1');
  perform t.eq((select sum(qty_delta) from stock_movements where ref_id = o and reason = 'card_return'), 3::numeric, 'có dòng card_return');

  -- Sửa sau khi lưu: tiền giữ nguyên, thêm dòng chênh lệch
  perform fn_set_card_returned(o, 1);
  perform fn_set_card_returned(o, 1); -- gửi lại không trừ hai lần
  perform t.eq((select count(*)::int || ':' || sum(qty_delta)::int from stock_movements where ref_id = o and reason = 'card_return'), '2:1', 'dòng cũ giữ, thêm dòng −2');
  perform t.eq((select total_vnd || ':' || discount_vnd || ':' || card_count || ':' || card_returned from orders where id = o), '24000:6000:3:1', 'tiền không đổi');
  perform t.throws(format('select fn_set_card_returned(%L, 4)', o), 'bị chặn: từ 0 đến 3', 'từ 0 đến 3');
  perform t.throws(format('select fn_set_card_returned(%L, -1)', o), 'bị chặn: từ 0 đến 3', 'từ 0 đến 3');

  -- App cũ sửa đơn (không gửi card_returned): giữ số cộng kho
  r := fn_edit_order(o, jsonb_build_object('lines', ln, 'card_count', 3), 'thử'); n := (r->>'id')::uuid;
  perform t.eq((select card_returned from orders where id = n), 1, 'sửa đơn không đổi số card: giữ 1');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = card) - s0, -1::numeric, 'kho theo đúng đơn mới');
  perform t.throws(format('select fn_set_card_returned(%L, 2)', o), 'bị chặn: đã hủy hoặc đã sửa', 'đã hủy hoặc đã sửa');
  r := fn_edit_order(n, jsonb_build_object('lines', ln, 'card_count', 2, 'card_returned', 0), null); n := (r->>'id')::uuid;
  perform t.eq((select card_count || ':' || card_returned from orders where id = n), '2:0', 'cả 2 card hỏng: không cộng');
  perform t.eq((select count(*)::int from stock_movements where ref_id = n and reason = 'card_return'), 0, 'không cộng thì không có dòng sổ');
  r := fn_edit_order(n, jsonb_build_object('lines', ln, 'card_count', 1), null); n := (r->>'id')::uuid;
  perform t.eq((select card_returned from orders where id = n), 1, 'đổi số card mà không gửi số cộng: cộng đủ');

  -- Đơn hôm qua: nhân viên không sửa được, chủ sửa được; đổi ngày bán thì kho theo ngày
  perform t.login((f->>'owner')::uuid);
  x := fn_move_orders(array[n], d - 1); o := (x->'moved'->0->>'id')::uuid;
  perform t.eq((select card_count || ':' || card_returned from orders where id = o), '1:1', 'chuyển ngày giữ số card');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = card and business_date = d - 1 and reason = 'card_return'), 1::numeric, 'card cộng vào ngày mới');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = card and business_date = d) - s0, 0::numeric, 'ngày cũ về như chưa bán');
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format('select fn_set_card_returned(%L, 0)', o), 'bị chặn: đơn hôm nay', 'đơn hôm nay');
  perform t.login((f->>'owner')::uuid);
  perform fn_set_card_returned(o, 0);
  perform fn_set_card_returned(o, 1);
  perform t.eq((select count(*)::int from v_order_changes where order_id = o and action = 'card'), 2, 'chủ xem được lần sửa card');
  perform t.eq((select old_row->>'card_returned' || '→' || (new_row->>'card_returned') from v_order_changes where order_id = o and action = 'card' order by id desc limit 1), '0→1', 'lịch sử ghi số trước, sau');

  -- Hủy: trừ lại
  perform fn_reverse_order(o, 'thử');
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = a and ingredient_id = card), s0, 'hủy đơn: kho card về như cũ');

  -- Đổi thành đơn tặng: trừ lại card đã cộng, hàng vẫn trừ
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'card_count', 2, 'card_returned', 1, 'lines', ln)); o := (r->>'id')::uuid;
  x := fn_stock_card(a, card, d);
  perform t.eq((x->'cards'->>'given') || ':' || (x->'cards'->>'returned'), '2:1', 'thẻ kho: khách đưa 2, cộng 1');
  perform fn_set_order_gift(o, true);
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = card) - s0, -2::numeric, 'đơn tặng: chỉ còn trừ 2 card của 2 phần');
  perform t.eq((select card_count || ':' || card_returned from orders where id = o), '0:0', 'đơn tặng không còn card');
  perform t.throws(format('select fn_post_order(%L::jsonb)', jsonb_build_object('outlet_id', a, 'card_count', 1, 'card_returned', 2, 'lines', ln)), 'bị chặn: từ 0 đến 1', 'từ 0 đến 1');

  -- Người ngoài cơ sở
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'card_count', 1, 'lines', ln));
  perform t.login((f->>'other')::uuid);
  perform t.throws(format('select fn_set_card_returned(%L, 0)', r->>'id'), 'bị chặn: Không tìm thấy đơn', 'Không tìm thấy đơn');
end $$;
rollback;
