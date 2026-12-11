-- 0162 Báo cáo không chốt: lệch két tính lại khi có đơn đánh dấu tiền mặt sau lúc ghi cuối ngày (Tùng 11/12 14:28–14:39).
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); o jsonb; d jsonb; it jsonb;
begin
  perform t.login((f->>'staff')::uuid);
  -- Một đơn 30.000 tiền mặt, một đơn 30.000 chưa đánh dấu cách nhận tiền
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2))));
  o := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2))));
  -- Đếm 30.000: khớp lúc đếm
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 30000, 'lines', '[]'::jsonb));
  perform t.eq(public._cash_diff_live(a, vn_today(), 30000), 0, 'lúc đếm: khớp');
  perform t.login((f->>'owner')::uuid);
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%két%'), 'khớp thì không có việc két');

  -- Sau đó đánh dấu đơn thứ hai là tiền mặt: lẽ ra trong hộp tăng 30.000, két thiếu 30.000
  perform fn_set_order_info((o->>'id')::uuid, 'cash', null);
  d := (select live from fn_cash_live_days(array[a], vn_today(), vn_today()));
  perform t.eq((d->>'expected_cash_vnd')::int, 60000, 'bán tiền mặt tính lại');
  perform t.eq((d->>'box_vnd')::int, 60000, 'lẽ ra trong hộp tính lại');
  perform t.eq((select expected_cash_vnd from day_ends where outlet_id = a and status = 'active'), 30000, 'số chụp lúc ghi giữ nguyên');
  select x into it from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%két%';
  perform t.ok(it->>'title' like '%két lệch đổi sau lúc đếm · thiếu 30.000', 'cần xử lý: lệch đổi sau lúc đếm');
  perform t.ok(it->>'sub' like 'Lúc đếm khớp%', 'cần xử lý: ghi lệch lúc đếm');
  perform t.eq((select (x->>'cash_diff')::int from jsonb_array_elements(fn_chain_overview(vn_today(), vn_today())->'outlets') x where x->>'id' = a::text), -30000, 'tổng quan chuỗi dùng lệch tính lại');

  -- Người ngoài không xem được số tính lại
  perform t.login(t.mk_user('ngoai_0162@x.vn'));
  perform t.eq((select count(*)::int from fn_cash_live_days(array[a], vn_today(), vn_today())), 0, 'người ngoài không thấy');
end $$;
rollback;
