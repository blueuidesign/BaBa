-- 0210 Kiểm tiền lên đầu (Tùng 24/12 09:58, 10:07): két đổi giữa lúc đếm và lúc lưu thì không lưu, bắt đếm lại; đơn chưa thu tiền không chặn.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); seen int; h text; r jsonb; id0 uuid;
begin
  perform t.login((f->>'staff')::uuid);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2))));
  seen := fn_cash_expected(a, vn_today());
  perform t.eq(seen, 30000, 'lẽ ra trong hộp = bán tiền mặt');

  -- Đơn khách chưa trả tiền ghi sau khi đếm: két không đổi, không chặn
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 1))));
  perform t.eq(fn_cash_expected(a, vn_today()), 30000, 'đơn chưa thu tiền không tính vào két');

  -- Máy khác ghi đơn tiền mặt sau khi đếm: từ chối, hint để app bắt đếm lại, chưa có bản ghi nào
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 1))));
  begin
    perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 30000, 'cash_expected_seen', seen, 'lines', '[]'::jsonb));
    h := 'đã lưu';
  exception when others then get stacked diagnostics h = pg_exception_hint; end;
  perform t.eq(h, 'RECOUNT', 'két đổi thì bắt đếm lại');
  perform t.eq((select count(*)::int from day_ends where outlet_id = a), 0, 'chưa lưu gì');

  -- Đếm lại thì lưu được, còn đơn chưa thu tiền vẫn lưu
  seen := fn_cash_expected(a, vn_today());
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', seen, 'cash_expected_seen', seen, 'lines', '[]'::jsonb));
  id0 := (r->>'id')::uuid;
  perform t.eq((select expected_cash_vnd from day_ends where id = id0), seen, 'lưu đúng số mới');

  -- Sửa bản đã lưu: số thấy cũ thì từ chối và bản cũ còn hiệu lực; số đúng thì sửa được
  perform t.login((f->>'owner')::uuid);
  h := null;
  begin
    perform fn_edit_day_end(id0, jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', seen, 'cash_expected_seen', seen - 1000, 'recount', true, 'lines', '[]'::jsonb));
  exception when others then get stacked diagnostics h = pg_exception_hint; end;
  perform t.eq(h, 'RECOUNT', 'đếm lại ở bản đã lưu cũng phải khớp số đã thấy (0222: chỉ sửa số đã ghi thì không so)');
  perform t.eq((select status from day_ends where id = id0), 'active', 'bản cũ còn hiệu lực');
  perform fn_edit_day_end(id0, jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', seen, 'cash_expected_seen', seen, 'lines', '[]'::jsonb));

  -- App cũ không gửi số đã thấy: chạy như trước
  perform fn_edit_day_end((select id from day_ends where outlet_id = a and status = 'active'), jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', seen, 'lines', '[]'::jsonb));

  perform t.login(t.mk_user('ngoai_0210@x.vn'));
  perform t.throws(format('select fn_cash_expected(%L, vn_today())', a), 'người ngoài bị chặn');
end $$;
rollback;
