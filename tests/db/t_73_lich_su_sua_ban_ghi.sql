-- 0162 (Tùng 11/12 11:19, 14:34): chủ sửa bản ghi ở Lịch sử: danh sách đủ loại, sửa dán tem, gỡ ảnh cơ sở
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; owner uuid := (f->>'owner')::uuid;
  staff uuid := (f->>'staff')::uuid; other uuid := (f->>'other')::uuid; admin uuid := (f->>'admin')::uuid;
  l1 uuid; l2 uuid; ck uuid; ph_q uuid; ph_b uuid; ph_c uuid; r jsonb; h jsonb;
begin
  -- Dán tem: nhân viên ghi 23 ly 12 chai
  perform t.login(staff);
  l1 := (fn_post_label(jsonb_build_object('outlet_id', a, 'cups', 23, 'bottles', 12))->>'id')::uuid;
  perform t.throws(format('select fn_edit_label(%L)', jsonb_build_object('id', l1, 'cups', 20, 'bottles', 12, 'reason', 'gõ nhầm')), 'nhân viên không sửa tem qua Lịch sử', 'Chỉ chủ');
  perform t.throws(format('select fn_history(%L, %L, %L)', a, vn_today() - 7, vn_today()), 'nhân viên không xem Lịch sử', 'chỉ chủ');

  perform t.login(other);
  perform t.throws(format('select fn_edit_label(%L)', jsonb_build_object('id', l1, 'cups', 20, 'bottles', 12, 'reason', 'x')), 'người ngoài không sửa', 'Chỉ chủ');

  perform t.login(owner);
  perform t.throws(format('select fn_edit_label(%L)', jsonb_build_object('id', l1, 'cups', 20, 'bottles', 12, 'reason', '')), 'thiếu lý do', 'lý do');
  perform t.throws(format('select fn_edit_label(%L)', jsonb_build_object('id', l1, 'cups', 23, 'bottles', 12, 'reason', 'x')), 'số giống cũ', 'giống số cũ');
  perform t.throws(format('select fn_edit_label(%L)', jsonb_build_object('id', l1, 'cups', 0, 'bottles', 0, 'reason', 'x')), 'số mới bằng 0', 'Hủy bản ghi');
  r := fn_edit_label(jsonb_build_object('id', l1, 'cups', 20, 'bottles', 12, 'reason', 'Gõ nhầm số', 'client_id', '11111111-1111-1111-1111-111111111111'));
  l2 := (r->>'id')::uuid;
  perform t.eq((fn_edit_label(jsonb_build_object('id', l1, 'cups', 20, 'bottles', 12, 'reason', 'Gõ nhầm số', 'client_id', '11111111-1111-1111-1111-111111111111'))->>'id')::uuid, l2, 'gửi lại không trùng');
  perform t.eq((fn_label_day(a)->>'cups')::int, 20, 'tổng ly theo số mới');
  perform t.eq((fn_label_day(a)->>'bottles')::int, 12, 'tổng chai giữ');
  perform t.eq((select count(*)::int from label_logs where outlet_id = a), 3, 'bản cũ, bản đảo, bản mới đều còn');
  perform t.eq((select business_date from label_logs where id = l2), vn_today(), 'bản mới cùng ngày');
  perform t.eq((select edit_of from label_logs where id = l2), l1, 'bản mới nối bản cũ');
  perform t.throws(format('select fn_edit_label(%L)', jsonb_build_object('id', l1, 'cups', 5, 'bottles', 1, 'reason', 'x')), 'không sửa bản đã sửa', 'đã hủy hoặc đã sửa');
  perform t.ok(exists (select 1 from notifications where audience = 'user' and target_user = staff and dedupe_key = 'label-edit-' || l1), 'báo người đã ghi');
  perform t.eq((fn_label_detail(l2)->'prev'->>'cups')::int, 23, 'chi tiết có số cũ');

  -- Ảnh cơ sở: nhân viên chụp đủ quầy, bảng hiệu, card
  perform t.login(staff);
  perform fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'quay', 'path', a || '/co-so/q.jpg'));
  perform fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'bang_hieu', 'path', a || '/co-so/b.jpg'));
  perform fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'card', 'path', a || '/co-so/c.jpg'));
  select id into ck from outlet_photo_checks where outlet_id = a and business_date = vn_today();
  select id into ph_q from outlet_photos where check_id = ck and kind = 'quay';
  select id into ph_b from outlet_photos where check_id = ck and kind = 'bang_hieu';
  select id into ph_c from outlet_photos where check_id = ck and kind = 'card';
  perform t.ok((select done_at is not null from outlet_photo_checks where id = ck), 'đủ ảnh thì xong');
  perform t.throws(format('select fn_remove_outlet_photo(%L, %L)', ph_q, 'nhầm'), 'nhân viên không gỡ ảnh', 'Chỉ chủ');

  perform t.login(owner);
  perform t.throws(format('select fn_remove_outlet_photo(%L, %L)', ph_q, 'nhầm'), 'ảnh quầy bắt buộc: không gỡ', 'Thay ảnh');
  perform t.throws(format('select fn_remove_outlet_photo(%L, %L)', ph_c, ''), 'gỡ ảnh phải có lý do', 'lý do');
  perform fn_remove_outlet_photo(ph_c, 'Chụp nhầm');
  perform t.ok(fn_outlet_photos(a)->'photos'->'card' is null, 'ảnh card đã gỡ không còn hiện');
  perform t.throws(format('select fn_remove_outlet_photo(%L, %L)', ph_c, 'x'), 'không gỡ hai lần', 'đã gỡ');
  -- Thay ảnh quầy (Tùng 14:40): phải có ảnh mới và lý do
  perform t.throws(format('select fn_replace_outlet_photo(%L)', jsonb_build_object('id', ph_q, 'reason', 'nhầm')), 'chưa có ảnh mới thì không lưu', 'Chưa có ảnh mới');
  perform t.throws(format('select fn_replace_outlet_photo(%L)', jsonb_build_object('id', ph_q, 'path', a || '/co-so/q2.jpg')), 'thay ảnh phải có lý do', 'lý do');
  r := fn_replace_outlet_photo(jsonb_build_object('id', ph_q, 'path', a || '/co-so/q2.jpg', 'reason', 'Chụp nhầm cơ sở'));
  perform t.eq(fn_outlet_photos(a)->'photos'->'quay'->>'path', a || '/co-so/q2.jpg', 'hiện ảnh mới');
  perform t.ok((select done_at is not null from outlet_photo_checks where id = ck), 'thay ảnh: việc chụp vẫn xong');
  perform t.ok(exists (select 1 from outlet_photos where id = ph_q), 'ảnh cũ vẫn còn trong sổ');
  perform t.throws(format('select fn_replace_outlet_photo(%L)', jsonb_build_object('id', ph_q, 'path', a || '/co-so/q3.jpg', 'reason', 'x')), 'không thay ảnh đã thay', 'đã thay');
  perform t.login(staff);
  perform t.throws(format('select fn_replace_outlet_photo(%L)', jsonb_build_object('id', ph_b, 'path', a || '/co-so/b2.jpg', 'reason', 'x')), 'nhân viên không thay ảnh', 'Chỉ chủ');

  -- Lịch sử: đủ loại, đúng trạng thái
  perform t.login(owner);
  insert into cash_opens (outlet_id, business_date, amount_vnd, created_by) values (a, vn_today(), 200000, staff);
  h := fn_history(a, vn_today() - 7, vn_today());
  perform t.eq((select x->>'status' from jsonb_array_elements(h) x where x->>'id' = l1::text), 'edited', 'tem cũ: đã sửa');
  perform t.eq((select x->>'status' from jsonb_array_elements(h) x where x->>'id' = l2::text), 'active', 'tem mới: đang dùng');
  perform t.eq((select count(*)::int from jsonb_array_elements(h) x where x->>'kind' = 'label'), 2, 'không hiện dòng đảo của tem');
  perform t.eq((select x->>'status' from jsonb_array_elements(h) x where x->>'id' = ph_q::text), 'edited', 'ảnh quầy: đã thay');
  perform t.eq((select x->>'status' from jsonb_array_elements(h) x where x->>'id' = ph_c::text), 'removed', 'ảnh card: đã gỡ');
  perform t.eq((select count(*)::int from jsonb_array_elements(h) x where x->>'kind' = 'photo'), 4, 'đủ 4 ảnh');
  perform t.ok(exists (select 1 from jsonb_array_elements(h) x where x->>'kind' = 'cash_open'), 'có tiền đầu ngày');
  perform t.throws(format('select fn_history(%L, %L, %L)', a, vn_today() - 100, vn_today()), 'khoảng ngày quá dài', 'không hợp lệ');

  perform t.login(admin);
  perform t.ok(jsonb_array_length(fn_history(a, vn_today(), vn_today())) > 0, 'admin xem được');
end $$;
rollback;
