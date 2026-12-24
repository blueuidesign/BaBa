-- 0217 Khách hàng: gắn khách vào đơn, khách chung, quyền, số điện thoại, gộp và tách không đổi số liệu đơn.
begin;
do $$
declare f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; ad uuid := (f->>'admin')::uuid; ow uuid := (f->>'owner')::uuid; st uuid := (f->>'staff')::uuid;
        sb uuid; ob uuid; p1 uuid; ln jsonb; o1 uuid; o2 uuid; o3 uuid; o4 uuid; o5 uuid; k uuid; d uuid; c uuid; x uuid; r jsonb; j jsonb; v_before jsonb; v_cid uuid; n int;
begin
  select pr.id into p1 from products pr where pr.org_id = org and pr.status = 'active' and not coalesce(pr.is_custom, false) and current_price(a, pr.id, vn_today()) is not null and current_price(b, pr.id, vn_today() - 1) is not null order by pr.code limit 1;
  ln := jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 1));
  sb := t.mk_user('nvb@test.local'); insert into memberships (user_id, outlet_id, role, status) values (sb, b, 'staff', 'active');

  -- 1. Gõ tên rồi lưu luôn (K5): tên mới tạo hồ sơ, tên cũ gắn vào khách đó, khách lẻ thì không
  perform t.login(st);
  o1 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'payment_method', 'cash', 'customer_name', 'Thầy'))->>'id')::uuid;
  o2 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', ' thầy '))->>'id')::uuid;
  o3 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'Khách lẻ'))->>'id')::uuid;
  select customer_id into k from orders where id = o1;
  perform t.ok(k is not null, 'tên mới: tự tạo hồ sơ');
  perform t.eq((select customer_id from orders where id = o2), k, 'khác hoa thường, khoảng trắng: cùng khách');
  perform t.eq((select customer_name from orders where id = o2), 'thầy', 'đơn giữ tên người bán gõ');
  perform t.ok((select customer_id is null from orders where id = o3), 'khách lẻ không có hồ sơ');

  -- 2. Tạo khách: đồng ý, số điện thoại, ngày sinh, gửi lại không trùng
  perform t.throws(format('select fn_save_customer(%L::jsonb)', jsonb_build_object('outlet_id', a, 'name', 'Lan', 'phone', '0901234567')), 'chưa đồng ý thì không lưu số', 'đồng ý');
  perform t.throws(format('select fn_save_customer(%L::jsonb)', jsonb_build_object('outlet_id', a, 'name', 'Lan', 'phone', '12345', 'consent', true)), 'số sai', '10 số');
  perform t.throws(format('select fn_save_customer(%L::jsonb)', jsonb_build_object('outlet_id', a, 'name', 'Lan', 'birth_day', 31, 'birth_month', 4, 'consent', true)), 'ngày không có', 'Không có ngày');
  perform t.throws(format('select fn_save_customer(%L::jsonb)', jsonb_build_object('outlet_id', a, 'name', 'Lan', 'birth_day', 3, 'consent', true)), 'thiếu tháng', 'cả ngày và tháng');
  perform t.throws(format('select fn_save_customer(%L::jsonb)', jsonb_build_object('outlet_id', a, 'name', ' ')), 'thiếu tên', 'tên khách');
  v_cid := gen_random_uuid();
  j := jsonb_build_object('outlet_id', a, 'client_id', v_cid, 'name', 'Lan', 'phone', '+84 901 234 567', 'birth_day', 29, 'birth_month', 2, 'consent', true);
  c := (fn_save_customer(j)->>'id')::uuid;
  perform t.eq((fn_save_customer(j)->>'id')::uuid, c, 'gửi lại: vẫn một hồ sơ');
  perform t.eq((select phone from customers where id = c), '0901234567', 'số chuẩn hóa');
  perform t.ok((select consent_at is not null and consent_by = st from customers where id = c), 'lưu ai đánh dấu đồng ý');
  perform t.throws(format('select fn_save_customer(%L::jsonb)', jsonb_build_object('outlet_id', a, 'name', 'Khác', 'phone', '0901234567', 'consent', true)), 'một số một khách', 'đã có ở khách');
  -- Hai khách cùng tên: phải chọn, chọn rồi thì đúng khách
  x := (fn_save_customer(jsonb_build_object('outlet_id', a, 'name', 'lan'))->>'id')::uuid;
  perform t.throws(format('select fn_post_order(%L::jsonb)', jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'Lan')), 'trùng nhiều khách thì hỏi', 'Chọn đúng khách');
  o4 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'payment_method', 'cash', 'customer_name', 'Lan', 'customer_id', x))->>'id')::uuid;
  perform t.eq((select customer_id from orders where id = o4), x, 'chọn khách nào gắn khách đó');

  -- 3. Quyền: nhân viên chi nhánh khác chỉ biết khách qua số điện thoại đủ số
  perform t.login(sb);
  perform t.throws(format('select fn_customers(%L)', a), 'không xem danh sách chi nhánh khác');
  perform t.throws(format('select fn_customer(%L, %L)', c, b), 'không mở được khách chi nhánh khác', 'Không tìm thấy');
  perform t.throws(format('select fn_save_customer(%L::jsonb)', jsonb_build_object('outlet_id', b, 'id', c, 'name', 'Lan sửa')), 'không sửa được khách chi nhánh khác', 'Không tìm thấy');
  r := fn_customer_by_phone(b, '0901 234 567');
  perform t.eq(r->>'name', 'Lan', 'gõ đủ số thì thấy tên');
  perform t.ok(not (r->>'here')::boolean and not r ? 'phone' and not r ? 'birth_day', 'chỉ trả tên và chi nhánh');
  perform t.ok(fn_customer_by_phone(b, '0999999999') is null, 'số lạ');
  perform t.eq(jsonb_array_length(fn_customers(b, true)->'rows'), 0, 'p_all không mở rộng quyền của nhân viên');
  -- Bán cho Lan ở B: thành khách chung (K2)
  o5 := (fn_post_order(jsonb_build_object('outlet_id', b, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'Lan', 'customer_id', c))->>'id')::uuid;
  perform t.ok(not (fn_customer(c, b)->>'shared')::boolean, 'mới có đơn ở một chi nhánh: chưa phải khách chung');
  perform t.login(st);
  o4 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'payment_method', 'cash', 'customer_name', 'Lan', 'customer_id', c))->>'id')::uuid;
  r := fn_customer(c, a);
  perform t.ok((r->>'shared')::boolean, 'có đơn ở hai chi nhánh: khách chung');
  perform t.eq(jsonb_array_length(r->'outlets'), 1, 'nhân viên chỉ thấy số đơn chi nhánh mình');
  perform t.eq(jsonb_array_length(r->'recent'), 1, 'nhân viên chỉ thấy đơn chi nhánh mình');
  perform t.ok(not (r->>'can_merge')::boolean, 'nhân viên không gộp được');
  perform t.login(ad);
  perform t.eq(jsonb_array_length(fn_customer(c, a, true)->'outlets'), 2, 'admin thấy cả hai');
  perform t.login(sb); perform fn_reverse_order(o5, 'ghi nhầm'); perform t.login(ad);
  perform t.ok(not (fn_customer(c, a, true)->>'shared')::boolean, 'hủy đơn ở B: về khách riêng');

  -- 4. Sửa đơn, đổi ngày, đổi tên: khách đi theo
  perform t.login(ow);
  o4 := (fn_edit_order(o4, jsonb_build_object('lines', ln, 'customer_name', 'Lan', 'payment_method', 'transfer'), 'thử')->>'id')::uuid;
  perform t.eq((select customer_id from orders where id = o4), c, 'sửa đơn không gửi khách, tên giữ nguyên: giữ khách');
  o4 := (fn_move_orders(array[o4], vn_today() - 1)->'moved'->0->>'id')::uuid;
  perform t.eq((select customer_id from orders where id = o4), c, 'đổi ngày: giữ khách');
  perform fn_set_order_info(o4, 'transfer', null);
  perform t.eq((select customer_id from orders where id = o4), c, 'đánh dấu nhận tiền: giữ khách');
  o4 := (fn_edit_order(o4, jsonb_build_object('lines', ln, 'customer_name', ''), null)->>'id')::uuid;
  perform t.ok((select customer_id is null and customer_name is null from orders where id = o4), 'bỏ tên: thành khách lẻ');
  perform fn_set_order_info(o4, null, 'thầy');
  perform t.eq((select customer_id from orders where id = o4), k, 'ghi tên sau khi lưu: gắn khách');

  -- 5. Gộp (K4): 'thầy' 3 đơn và 'Thầy Hai' 2 đơn thành 5 đơn, đơn và tiền không đổi
  perform t.login(st);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'Thầy Hai'));
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'Thầy Hai'));
  select customer_id into d from orders where customer_name = 'Thầy Hai' and outlet_id = a limit 1;
  perform fn_save_customer(jsonb_build_object('outlet_id', a, 'id', d, 'name', 'Thầy Hai', 'phone', '0907777777', 'birth_day', 1, 'birth_month', 2, 'consent', true));
  perform fn_save_customer(jsonb_build_object('outlet_id', a, 'id', k, 'name', 'Thầy', 'phone', '0908888888', 'consent', true));
  perform t.throws(format('select fn_save_customer_merge(%L::jsonb)', jsonb_build_object('keep', k, 'drop', d)), 'nhân viên không gộp', 'Chỉ admin');
  select jsonb_agg(to_jsonb(o) order by o.id) into v_before from orders o where outlet_id in (a, b);
  perform t.login(ow);
  perform t.throws(format('select fn_save_customer_merge(%L::jsonb)', jsonb_build_object('keep', k, 'drop', d)), 'hai số khác nhau thì phải chọn', 'Chọn số');
  perform fn_save_customer_merge(jsonb_build_object('keep', k, 'drop', d, 'phone_from', 'drop'));
  perform fn_save_customer_merge(jsonb_build_object('keep', k, 'drop', d, 'phone_from', 'drop'));
  perform t.eq((select jsonb_agg(to_jsonb(o) order by o.id) from orders o where outlet_id in (a, b)), v_before, 'gộp không đổi đơn nào');
  r := (select e from jsonb_array_elements(fn_customers(a, true)->'rows') e where e->>'id' = k::text);
  perform t.eq((r->>'orders')::int, 5, '3 đơn + 2 đơn = 5 đơn');
  perform t.eq(r->>'phone', '0907777777', 'số đã chọn'); perform t.eq((r->>'birth_month')::int, 2, 'khách giữ lại chưa có ngày sinh thì lấy của bên kia');
  perform t.eq(r->'merged'->0->>'name', 'Thầy Hai', 'thấy gộp từ ai');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_customers(a, true)->'rows') e where e->>'id' = d::text), 'khách đã gộp không còn dòng riêng');
  perform t.eq((fn_customer(d, a, true)->>'id')::uuid, k, 'mở khách cũ thì tới khách giữ lại');
  -- Đơn sau khi gộp, gõ tên cũ: vào khách giữ lại
  perform t.login(st);
  o1 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'thầy hai'))->>'id')::uuid;
  perform t.eq((select customer_id from orders where id = o1), k, 'tên đã gộp: gắn khách giữ lại');
  perform t.throws(format('select fn_save_customer_split(%L::jsonb)', jsonb_build_object('id', d)), 'nhân viên không tách', 'Chỉ admin');
  -- Tách
  perform t.login(ow);
  perform fn_save_customer_split(jsonb_build_object('id', d));
  j := fn_customers(a, true)->'rows';
  perform t.eq((select (e->>'orders')::int from jsonb_array_elements(j) e where e->>'id' = k::text), 4, 'tách: đơn ghi sau lúc gộp ở lại');
  perform t.eq((select (e->>'orders')::int from jsonb_array_elements(j) e where e->>'id' = d::text), 2, 'tách: 2 đơn cũ về lại');
  perform t.eq((select phone from customers where id = k), '0908888888', 'tách: số cũ của khách giữ lại');
  perform t.ok((select birth_day is null and consent_at is not null from customers where id = k), 'tách: trả ngày sinh');
  perform t.eq((select phone from customers where id = d), '0907777777', 'tách: số của khách được tách');
  -- Gộp hai tầng rồi tách ở giữa
  perform fn_save_customer_merge(jsonb_build_object('keep', d, 'drop', x));
  perform fn_save_customer_merge(jsonb_build_object('keep', k, 'drop', d, 'phone_from', 'keep'));
  perform t.eq((fn_customer(x, a, true)->>'id')::uuid, k, 'gộp hai tầng');
  perform t.eq((select sum((e->>'orders')::int)::int from jsonb_array_elements(fn_customers(a, true)->'rows') e),
    (select count(*)::int from orders where outlet_id = a and status = 'active' and not is_gift and customer_id is not null), 'cộng các dòng đúng bằng số đơn có khách');
  perform fn_save_customer_split(jsonb_build_object('id', d));
  perform t.eq((fn_customer(x, a, true)->>'id')::uuid, d, 'tách ở giữa: phần gộp trước vẫn đi cùng');

  -- 6. Chủ chỉ quản lý A không gộp được khách có đơn ở B; bỏ qua gợi ý
  perform t.login(sb);
  perform fn_post_order(jsonb_build_object('outlet_id', b, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'Lan', 'customer_id', c));
  perform t.login(ow);
  perform t.throws(format('select fn_save_customer_merge(%L::jsonb)', jsonb_build_object('keep', k, 'drop', c)), 'thiếu quyền ở B', 'Chỉ admin');
  perform fn_mark_customers_not_same(jsonb_build_object('a', k, 'b', d));
  perform t.eq(jsonb_array_length(fn_customers(a, true)->'not_same'), 1, 'nhớ cặp không phải');

  -- 7. Cơ sở test không trộn với khách thật
  update outlets set is_test = true where id = b;
  perform t.login(sb);
  perform t.throws(format('select fn_post_order(%L::jsonb)', jsonb_build_object('outlet_id', b, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_id', c)), 'khách thật không dùng ở cơ sở test', 'Không tìm thấy khách');
  perform t.ok(fn_customer_by_phone(b, '0901234567') is null, 'cơ sở test không tra ra khách thật');
  -- 8. Không đọc thẳng bảng
  perform t.ok(not has_table_privilege('authenticated', 'customers', 'select') and not has_table_privilege('authenticated', 'customer_events', 'select'), 'không đọc thẳng bảng khách');
end $$;
rollback;
