-- 0173 Sửa, hủy lịch sử tiền mặt (Tùng 13/12 20:35–20:36, thiết kế ST01–ST09): chủ cơ sở và admin sửa, hủy lần giao tiền cho chủ,
-- chủ giao chi nhánh, két đầu ngày. Bản cũ hủy, bản mới giữ giờ gốc; số đã sửa thay vào số cũ ở kết quả Kiểm tiền lúc đếm.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); h jsonb; h2 uuid; h3 uuid; o uuid; o2 uuid;
  g uuid; g2 uuid; ac jsonb; r jsonb; n int; fx jsonb;
begin
  perform t.login((f->>'staff')::uuid);
  -- Ca: két đầu 200.000, giao chủ giữa ca 100.000, bán tiền mặt 30.000, đếm 130.000 (khớp)
  perform fn_confirm_cash_open(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 200000, 'expected_vnd', 200000));
  update cash_opens set created_at = now() - interval '3 hours' where outlet_id = a;
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 100000, 'keep_vnd', 0));
  update cash_handovers set created_at = now() - interval '2 hours' where id = (h->>'id')::uuid;
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2))));
  update orders set created_at = now() - interval '2 hours', placed_at = now() - interval '2 hours' where outlet_id = a;
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 130000, 'lines', '[]'::jsonb));
  update day_ends set created_at = now() - interval '1 hour' where outlet_id = a and status = 'active';
  perform t.eq(_cash_diff_count(a, vn_today(), 130000), 0, 'lúc đếm khớp');

  -- Nhân viên, người ngoài không sửa được
  perform t.throws(format($q$select fn_edit_cash_handover('{"id":"%s","box_vnd":50000,"keep_vnd":0,"reason":"Gõ nhầm số"}')$q$, h->>'id'), 'nhân viên bị chặn', 'Chỉ chủ cơ sở%');
  perform t.login(t.mk_user('ngoai_0173@x.vn'));
  perform t.throws(format($q$select fn_cancel_cash_record('{"kind":"handover","id":"%s","reason":"x"}')$q$, h->>'id'), 'người ngoài bị chặn', 'Chỉ chủ cơ sở%');

  -- Chủ: nhận đủ rồi sửa thành 50.000; thiếu lý do bị chặn
  perform t.login((f->>'owner')::uuid);
  perform fn_confirm_cash_handover(jsonb_build_object('handover_id', h->>'id'));
  perform t.throws(format($q$select fn_edit_cash_handover('{"id":"%s","box_vnd":50000,"keep_vnd":0,"reason":" "}')$q$, h->>'id'), 'thiếu lý do bị chặn', '%lý do%');
  perform t.throws(format($q$select fn_edit_cash_handover('{"id":"%s","box_vnd":50000,"keep_vnd":60000,"reason":"Gõ nhầm số"}')$q$, h->>'id'), 'để lại lớn hơn số đưa bị chặn', '%lớn hơn%');
  select count(*) into n from notifications where outlet_id = a and kind = 'cash_handover';
  r := fn_edit_cash_handover(jsonb_build_object('id', h->>'id', 'box_vnd', 50000, 'keep_vnd', 0, 'reason', 'Gõ nhầm số', 'client_id', '00000000-0000-0000-0000-000000000173'));
  h2 := (r->>'id')::uuid;
  perform t.eq((fn_edit_cash_handover(jsonb_build_object('id', h->>'id', 'box_vnd', 50000, 'keep_vnd', 0, 'reason', 'Gõ nhầm số', 'client_id', '00000000-0000-0000-0000-000000000173'))->>'id')::uuid, h2, 'gửi lại cùng client_id không tạo thêm');
  perform t.eq(_cash_handover_state((h->>'id')::uuid), 'cancelled', 'bản cũ hủy');
  perform t.eq(_cash_handover_state(h2), 'received', 'bản cũ đã nhận thì bản mới đã nhận');
  perform t.eq((select created_at from cash_handovers where id = h2), (select created_at from cash_handovers where id = (h->>'id')::uuid), 'giữ giờ gốc');
  perform t.eq((select created_by from cash_handovers where id = h2), (f->>'staff')::uuid, 'giữ người ghi gốc');
  perform t.eq((select count(*)::int from notifications where outlet_id = a and kind = 'cash_handover') - n, 1, 'chỉ một thông báo: báo người ghi gốc');
  perform t.ok(exists (select 1 from notifications where outlet_id = a and title = 'Chủ đã sửa lần giao tiền của bạn' and target_user = (f->>'staff')::uuid), 'báo nhân viên ghi gốc');
  perform t.throws(format($q$select fn_edit_cash_handover('{"id":"%s","box_vnd":70000,"keep_vnd":0,"reason":"x"}')$q$, h->>'id'), 'bản đã sửa không sửa lại được', '%bản đang dùng%');

  -- Kết quả lúc đếm thay số: giao chủ 50.000 nên lẽ ra 180.000, đếm 130.000 thiếu 50.000; không hiện ở "sau khi đếm"
  perform t.eq(_cash_diff_count(a, vn_today(), 130000), -50000, 'lệch lúc đếm theo số đã sửa');
  ac := _cash_after_count(a, vn_today());
  perform t.eq((ac->>'diff_at_count_vnd')::int, -50000, 'Kiểm tiền theo số đã sửa');
  perform t.eq(jsonb_array_length(ac->'items'), 0, 'phần sửa không hiện ở sau khi đếm');
  perform t.eq((ac->>'delta_vnd')::int, 0, 'không đổi sau khi đếm');
  fx := _cash_fix(a, vn_today());
  perform t.eq((fx->>'cash_taken_vnd')::int, -50000, 'phần chênh giao chủ');
  perform t.eq(jsonb_array_length(fx->'edits'), 1, 'một lần sửa');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%: két lệch đổi sau khi sửa · %' and x->>'sub' like 'Trước khi sửa khớp%'), 'Cần xử lý: két lệch sau khi sửa');
  perform t.eq((select (x->>'cash_diff')::int from jsonb_array_elements(fn_chain_overview(vn_today(), vn_today())->'outlets') x where x->>'id' = a::text), -50000, 'tổng quan chuỗi theo số đã sửa');

  -- Chủ ghi lý do lệch mới thì hết việc
  perform t.throws(format($q$select fn_save_cash_fix_note('{"outlet_id":"%s","business_date":"%s","reason":""}')$q$, a, vn_today()), 'lý do lệch bắt buộc', '%lý do%');
  perform fn_save_cash_fix_note(jsonb_build_object('outlet_id', a, 'business_date', vn_today(), 'reason', 'Hà cầm 50.000 về', 'client_id', gen_random_uuid()));
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%: két %'), 'có lý do: hết việc két');

  -- Admin hủy bản đã nhận: giao chủ còn 0, lẽ ra 230.000, thiếu 100.000; lý do cũ không còn áp dụng
  perform t.login((f->>'admin')::uuid);
  perform fn_cancel_cash_record(jsonb_build_object('kind', 'handover', 'id', h2, 'reason', 'Ghi thử'));
  perform t.eq(_cash_handover_state(h2), 'cancelled', 'admin hủy được lần đã nhận');
  perform t.eq(_cash_diff_count(a, vn_today(), 130000), -100000, 'lệch sau khi hủy');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%: két lệch đổi sau khi sửa · %'), 'sửa sau lý do: việc két hiện lại');
  r := fn_cash_record('handover', (h->>'id')::uuid);
  perform t.eq(r->>'state', 'cancelled', 'chi tiết: bản đang dùng đã hủy');
  perform t.eq(jsonb_array_length(r->'versions'), 2, 'chi tiết: hai bản');
  perform t.eq(jsonb_array_length(r->'edits'), 2, 'chi tiết: một lần sửa, một lần hủy');
  perform t.eq((r->>'before_count')::boolean, true, 'ghi trước lúc đếm');
  perform t.eq((r->>'affects_count')::boolean, true, 'giao giữa ca trước lúc đếm: đổi kết quả lúc đếm');
  perform t.eq((r->>'diff_at_count')::int, -100000, 'chi tiết: lệch lúc đếm hiện tại');
  perform t.eq((r->>'can_edit')::boolean, false, 'đã hủy thì không sửa nữa');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_history(a, vn_today(), vn_today())) x where x->>'id' = h->>'id' and x->>'status' = 'edited'), 'Lịch sử bản ghi: đã sửa');

  -- Két đầu ngày 200.000 → 250.000: lẽ ra 280.000, thiếu 150.000
  perform t.login((f->>'owner')::uuid);
  o := (select id from cash_opens where outlet_id = a order by created_at desc limit 1);
  o2 := (fn_edit_cash_open(jsonb_build_object('id', o, 'amount_vnd', 250000, 'reason', 'Gõ nhầm số'))->>'id')::uuid;
  perform t.eq((select amount_vnd from cash_opens where outlet_id = a order by created_at desc limit 1), 250000, 'bản mới là bản đang dùng');
  perform t.throws(format($q$select fn_edit_cash_open('{"id":"%s","amount_vnd":1,"reason":"x"}')$q$, o), 'bản cũ không sửa được', '%đang dùng%');
  perform t.eq(_cash_diff_count(a, vn_today(), 130000), -150000, 'lệch theo két đầu đã sửa');
  perform t.eq(jsonb_array_length(_cash_after_count(a, vn_today())->'items'), 0, 'vẫn không có gì sau khi đếm');
  perform t.eq(jsonb_array_length(fn_cash_opens(array[a], vn_today(), vn_today())), 1, 'Lịch sử: một dòng két đầu ngày');
  perform t.eq((fn_cash_opens(array[a], vn_today(), vn_today())->0->>'id')::uuid, o2, 'Lịch sử: bản mới');

  -- Chủ giao sau lúc đếm: nhân viên nhận, chủ sửa thành 60.000 (đã nhận), rồi hủy. Không đổi kết quả lúc đếm.
  g := (fn_post_cash_give(jsonb_build_object('outlet_id', a, 'amount_vnd', 50000))->>'id')::uuid;
  perform t.login((f->>'staff')::uuid);
  perform fn_receive_cash_give(jsonb_build_object('give_id', g));
  perform t.throws(format($q$select fn_edit_cash_give('{"id":"%s","amount_vnd":60000,"reason":"x"}')$q$, g), 'nhân viên không sửa chủ giao', 'Chỉ chủ cơ sở%');
  perform t.login((f->>'owner')::uuid);
  g2 := (fn_edit_cash_give(jsonb_build_object('id', g, 'amount_vnd', 60000, 'reason', 'Gõ nhầm số'))->>'id')::uuid;
  perform t.eq((_cash_give_state(g)).state, 'cancelled', 'chủ giao bản cũ hủy');
  perform t.eq((_cash_give_state(g2)).state, 'received', 'chủ giao bản mới đã nhận');
  perform t.eq((_cash_give_state(g2)).effective_vnd, 60000, 'chủ giao số mới');
  perform t.ok(exists (select 1 from notifications where outlet_id = a and title = 'Chủ đã sửa tiền giao cho chi nhánh'), 'báo chi nhánh');
  perform t.eq(_cash_diff_count(a, vn_today(), 130000), -150000, 'sửa khoản sau lúc đếm không đổi kết quả lúc đếm');
  perform fn_cancel_cash_record(jsonb_build_object('kind', 'give', 'id', g2, 'reason', 'Ghi trùng'));
  perform t.eq((_cash_give_state(g2)).state, 'cancelled', 'hủy chủ giao đã nhận');
  r := fn_cash_record('give', g);
  perform t.eq(jsonb_array_length(r->'versions'), 2, 'chi tiết chủ giao: hai bản');
  perform t.eq((r->>'before_count')::boolean, false, 'chủ giao sau lúc đếm');
  perform t.eq((r->>'affects_count')::boolean, false, 'chủ giao sau lúc đếm: không đổi kết quả lúc đếm');
end $$;
rollback;
