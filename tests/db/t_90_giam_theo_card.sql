-- Trừ tiền theo card (0189): số card × tiền mỗi card, cộng với giảm giá khác, chia đúng vào lãi theo món; thiết lập; sửa, chuyển ngày, tặng
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb; x jsonb; o uuid; n uuid; g jsonb; rep jsonb; d date := public.vn_today();
  md uuid := t.product('md'); tmc uuid := t.product('tmc'); ln jsonb; before int; after int;
begin
  ln := jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2), jsonb_build_object('product_id', tmc, 'qty', 1)); -- 60.000
  perform t.login((f->>'staff')::uuid);
  g := fn_card_off(a);
  perform t.eq((g->>'vnd')::int, 2000, 'mặc định trừ 2.000 mỗi card');
  perform t.ok((g->>'enabled')::boolean, 'mặc định đang bật');

  -- Chỉ card
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'card_count', 2, 'payment_method', 'cash', 'lines', ln));
  o := (r->>'id')::uuid;
  perform t.eq((r->>'total_vnd')::int, 56000, '2 card: thu 56.000');
  perform t.eq((r->>'discount_vnd')::int, 4000, '2 card: tổng giảm 4.000');
  perform t.eq((select card_count || 'x' || card_unit_vnd from orders where id = o), '2x2000', 'lưu số card và tiền mỗi card');
  perform t.eq((select discount_kind from orders where id = o), null::text, 'chỉ card: không ghi kiểu giảm khác');
  perform t.eq((select sum(discount_qty)::int from order_lines where order_id = o), 0, 'không ghi giảm từng phần');
  perform t.eq((select sum(card_vnd)::int from order_lines where order_id = o), 4000, 'phần chia cộng lại đúng tiền card');

  -- Card và giảm 10%: phần trăm tính trên giá gốc
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'card_count', 3, 'discount_kind', 'pct', 'discount_pct', 10, 'lines', ln));
  perform t.eq((r->>'total_vnd')::int, 48000, '10% và 3 card: 60.000 − 6.000 − 6.000');
  perform t.eq((select discount_kind || ':' || discount_value from orders where id = (r->>'id')::uuid), 'pct:10', 'vẫn ghi kiểu giảm 10%');
  n := (r->>'id')::uuid;

  -- Card và giảm tổng đơn; phần lẻ vẫn khớp
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'card_count', 1, 'discount_kind', 'order', 'discount_amount', 7000, 'lines', ln));
  perform t.eq((r->>'total_vnd')::int, 51000, 'giảm tổng đơn 7.000 và 1 card');
  perform t.eq((select sum(card_vnd)::int from order_lines where order_id = (r->>'id')::uuid), 2000, 'phần lẻ dồn đủ');

  -- Không giới hạn theo số chai, chỉ chặn khi quá tiền đơn
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'card_count', 7, 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 1))));
  perform t.eq((r->>'total_vnd')::int, 1000, '1 chai 15.000 đưa 7 card: thu 1.000');
  perform t.throws(format($q$select fn_post_order('{"outlet_id":"%s","client_id":"%s","card_count":8,"lines":[{"product_id":"%s","qty":1}]}')$q$, a, gen_random_uuid(), md),
                   'giảm quá tiền đơn bị chặn', 'lớn hơn tiền đơn');
  perform t.throws(format($q$select fn_post_order('{"outlet_id":"%s","client_id":"%s","card_count":-1,"lines":[{"product_id":"%s","qty":1}]}')$q$, a, gen_random_uuid(), md),
                   'số card âm bị chặn', 'không hợp lệ');

  -- Đơn tặng: bỏ qua card
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'is_gift', true, 'card_count', 2, 'lines', ln));
  perform t.eq((select card_count from orders where id = (r->>'id')::uuid), 0, 'đơn tặng: không ghi card');

  -- Nhân viên không sửa được thiết lập
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"cash.card_off_vnd","value":"3000"}')$q$, a), 'nhân viên không đổi được số tiền', 'Chỉ admin');

  -- Chủ đổi số tiền: đơn cũ giữ số cũ kể cả khi sửa; đơn mới theo số mới
  perform t.login((f->>'owner')::uuid);
  rep := fn_profit_report(a, d, d);
  perform t.eq((select sum((e->>'revenue')::numeric)::int from jsonb_array_elements(rep->'by_product') e), (rep->>'revenue')::int, 'tiền theo món cộng lại bằng doanh thu');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'cash.card_off_vnd', 'value', '3000'));
  perform t.eq((fn_org_settings(a)->'cash'->>'card_off_vnd')::int, 3000, 'thiết lập hiện số mới');
  perform t.eq((select total_vnd from orders where id = o), 56000, 'đơn đã ghi giữ số cũ');
  x := fn_edit_order(o, jsonb_build_object('lines', ln, 'card_count', 3), 'thêm card');
  perform t.eq((x->>'total_vnd')::int, 54000, 'sửa đơn cũ: vẫn 2.000 mỗi card');
  perform t.eq((select new_row->>'card_count' from audit_log where row_id = (x->>'id')::uuid and action = 'edit'), '3', 'lịch sử sửa đơn ghi số card');
  perform t.eq((select old_row->>'card_count' from audit_log where row_id = (x->>'id')::uuid and action = 'edit'), '2', 'lịch sử giữ số card trước khi sửa');
  x := fn_edit_order((x->>'id')::uuid, jsonb_build_object('lines', ln), 'app cũ');
  perform t.eq((select card_count from orders where id = (x->>'id')::uuid), 3, 'app cũ không gửi số card: giữ nguyên');
  o := (x->>'id')::uuid;
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'card_count', 1, 'lines', ln));
  perform t.eq((r->>'total_vnd')::int, 57000, 'đơn mới theo số tiền mới');

  -- Tắt chương trình: đơn mới bị chặn, đơn cũ vẫn sửa được
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'cash.card_off_enabled', 'value', 'false'));
  perform t.ok(not (fn_card_off(a)->>'enabled')::boolean, 'đã tắt');
  perform t.throws(format($q$select fn_post_order('{"outlet_id":"%s","client_id":"%s","card_count":1,"lines":[{"product_id":"%s","qty":1}]}')$q$, a, gen_random_uuid(), md),
                   'tắt thì không nhận card', 'đang tắt');
  x := fn_edit_order(o, jsonb_build_object('lines', ln, 'card_count', 1), 'bớt card');
  perform t.eq((x->>'total_vnd')::int, 58000, 'đang tắt vẫn sửa được đơn cũ');
  o := (x->>'id')::uuid;

  -- Chuyển ngày: giữ số card, tiền, phần chia
  x := fn_move_orders(array[n], d - 1);
  select (x->'moved'->0->>'id')::uuid into n;
  perform t.eq((select card_count || ':' || card_unit_vnd || ':' || total_vnd from orders where id = n), '3:2000:48000', 'chuyển ngày giữ card và tiền');
  perform t.eq((select sum(card_vnd)::int from order_lines where order_id = n), 6000, 'chuyển ngày giữ phần chia');

  -- Đánh dấu tặng: bỏ card
  perform fn_set_order_gift(o, true);
  perform t.eq((select card_count || ':' || discount_vnd from orders where id = o), '0:0', 'đánh dấu tặng thì bỏ card');
  perform t.eq((select sum(card_vnd)::int from order_lines where order_id = o), 0, 'đánh dấu tặng thì bỏ phần chia');

  -- Kho: có card vẫn trừ kho như đơn không card
  select -sum(qty_delta)::int into before from stock_movements where ref_table = 'orders' and ref_id = n and qty_delta < 0;
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln));
  select -sum(qty_delta)::int into after from stock_movements where ref_table = 'orders' and ref_id = (r->>'id')::uuid and qty_delta < 0;
  perform t.eq(before, after, 'trừ kho không đổi khi có card');
end $$;
rollback;
