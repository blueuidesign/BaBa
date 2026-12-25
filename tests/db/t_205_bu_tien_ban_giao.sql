-- 0205 Bù tiền ở màn Bàn giao (Tùng 23/12 11:28, duyệt 14:11; G1–G6): bù lúc bàn giao sau và trước khi ghi cuối ngày,
-- bù một phần, không bù, thiếu thêm, hủy lần bàn giao, app cũ gửi give_vnd.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); h jsonb; r cash_handovers; v_de uuid; v_h uuid; v_n int;
begin
  -- ── Đã ghi cuối ngày: đếm thiếu 7.000, không bù, có lý do; bán thêm 15.000 sau khi đếm
  perform t.login((f->>'staff')::uuid);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2)))); -- 30.000
  v_de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 23000, 'cash_diff_reason', 'Không rõ', 'lines', '[]'::jsonb))->>'id')::uuid;
  update day_ends set created_at = now() - interval '1 hour' where id = v_de;
  update orders set created_at = now() - interval '2 hours' where outlet_id = a;
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 1)))); -- 15.000
  -- lẽ ra 45.000, đếm được 38.000
  perform t.throws(format('select fn_declare_cash_handover(%L::jsonb)', jsonb_build_object('outlet_id', a, 'counted_vnd', 38000, 'topup_vnd', 7001, 'keep_vnd', 0)), 'bù quá số thiếu', '%nhiều hơn số đang thiếu%');
  perform t.throws(format('select fn_declare_cash_handover(%L::jsonb)', jsonb_build_object('outlet_id', a, 'counted_vnd', 38000, 'topup_vnd', -1, 'keep_vnd', 0)), 'số bù âm', '%không được âm%');
  perform t.throws(format('select fn_declare_cash_handover(%L::jsonb)', jsonb_build_object('outlet_id', a, 'counted_vnd', 45000, 'topup_vnd', 5000, 'keep_vnd', 0)), 'đủ thì không bù', '%không cần bù%');
  -- thiếu thêm 5.000 so với lúc kiểm tiền mà không bù: bắt buộc lý do (G4)
  perform t.throws(format('select fn_declare_cash_handover(%L::jsonb)', jsonb_build_object('outlet_id', a, 'counted_vnd', 33000, 'keep_vnd', 0)), 'thiếu thêm phải có lý do', '%Thiếu thêm 5.000%');
  v_h := (fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'counted_vnd', 33000, 'keep_vnd', 10000, 'short_reason', 'Rơi, mất tiền'))->>'id')::uuid;
  select * into r from cash_handovers where id = v_h;
  perform t.eq(r.expected_vnd, 45000, 'lẽ ra = sổ 38.000 + thiếu chưa bù 7.000');
  perform t.eq(r.known_short_vnd, 7000, 'phần thiếu đã biết lúc kiểm tiền');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%bàn giao thiếu thêm 5.000%' and x->>'sub' like '%Rơi, mất tiền%'), 'thiếu thêm vào Cần xử lý');
  perform fn_cancel_cash_handover(jsonb_build_object('handover_id', v_h, 'client_id', gen_random_uuid()));
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%bàn giao thiếu%'), 'hủy lần bàn giao thì ra khỏi Cần xử lý');
  -- không bù, đúng số lúc kiểm tiền: không đòi lý do lần nữa, không thêm việc mới
  v_h := (fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'counted_vnd', 38000, 'keep_vnd', 10000))->>'id')::uuid;
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%bàn giao%'), 'không bù, không thiếu thêm: không thêm việc');
  perform fn_cancel_cash_handover(jsonb_build_object('handover_id', v_h, 'client_id', gen_random_uuid()));
  -- bù một phần 5.000
  v_h := (fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'counted_vnd', 38000, 'topup_vnd', 5000, 'keep_vnd', 10000))->>'id')::uuid;
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%: két thiếu 2.000%' and x->>'sub' like '%Nhân viên đã bù 5.000%'), 'bù một phần: Cần xử lý còn 2.000');
  -- lần sau bù nốt: két còn 10.000, lẽ ra 12.000
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'counted_vnd', 10000, 'topup_vnd', 2000, 'keep_vnd', 0));
  perform t.eq((select expected_vnd from cash_handovers where id = (h->>'id')::uuid), 12000, 'lần sau chỉ còn hỏi phần chưa bù');
  perform t.eq(_cash_bu(v_de), 7000, 'cộng hai lần bù');
  perform fn_cancel_cash_handover(jsonb_build_object('handover_id', h->>'id', 'client_id', gen_random_uuid()));
  perform fn_cancel_cash_handover(jsonb_build_object('handover_id', v_h, 'client_id', gen_random_uuid()));
  perform t.eq(_cash_bu(v_de), 0, 'hủy lần bàn giao thì khoản bù hủy theo (G5)');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%: két thiếu 7.000%'), 'hủy xong thì két lại thiếu 7.000');
  -- bù đủ
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'counted_vnd', 38000, 'topup_vnd', 7000, 'keep_vnd', 10000, 'short_reason', 'Không rõ'));
  select * into r from cash_handovers where id = (h->>'id')::uuid;
  perform t.eq(r.box_vnd, 45000, 'đưa chủ = đếm được + bù');
  perform t.eq(r.declared_vnd, 35000, 'chủ giữ');
  perform t.eq(r.box_avail_vnd, 45000, 'không bị coi là đưa nhiều hơn két');
  perform t.eq(_handover_avail(r.id), 45000, 'cùng cách tính ở Cần xử lý');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%: két %' or x->>'title' like '%bàn giao%'), 'bù đủ: ra khỏi Cần xử lý (G6)');
  perform t.ok(exists (select 1 from notifications n where n.outlet_id = a and n.body like '%két thiếu 7.000%nhân viên đã bù đủ%Không rõ%bấm để nhận%'), 'chủ được báo số thiếu và đã bù');
  perform t.eq((select (x->>'topup_vnd')::int from jsonb_array_elements(fn_cash_handovers(a)) x where x->>'id' = r.id::text), 7000, 'danh sách có tiền bù');
  perform t.eq((select cash_counted_vnd from day_ends where id = v_de), 23000, 'số đếm lúc kiểm tiền giữ nguyên');

  perform t.login((f->>'owner')::uuid);
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'sub' like '%gồm bù 7.000%'), 'phiếu chờ nhận ghi rõ phần bù');
  perform t.eq((fn_shrinkage(vn_today(), vn_today(), a)->>'cash_diff')::int, 0, 'hao hụt: sau khi bù là đủ');
  perform t.eq((select (x->>'cash_diff')::int from jsonb_array_elements(fn_chain_overview(vn_today(), vn_today())->'outlets') x where x->>'id' = a::text), 0, 'tổng quan chuỗi: két đủ');
  perform t.eq((fn_cash_record('handover', r.id)->>'topup_vnd')::int, 7000, 'chi tiết có tiền bù');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_history(a, vn_today(), vn_today())) x where x->>'detail' like '%nhân viên bù 7.000%'), 'lịch sử ghi tiền bù');
  -- ghi lại cuối ngày: phần đã bù lúc bàn giao không đòi bù, không đòi lý do lần nữa
  -- (0222: sửa thì so với lẽ ra của lúc đếm cũ, đơn bán sau đó không tính vào)
  v_de := (fn_edit_day_end(v_de, jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', 23000, 'lines', '[]'::jsonb))->>'id')::uuid;
  perform t.eq(_cash_bu(v_de), 7000, 'bản ghi lại vẫn tính phần đã bù');
  -- chủ sửa số đưa chủ: giữ phần bù
  h := fn_edit_cash_handover(jsonb_build_object('id', r.id, 'client_id', gen_random_uuid(), 'reason', 'Đếm lại', 'box_vnd', 44000, 'keep_vnd', 10000));
  select * into r from cash_handovers where id = (h->>'id')::uuid;
  perform t.eq(r.counted_vnd, 37000, 'sửa: số đếm được theo số mới');
  perform t.eq(r.topup_vnd, 7000, 'sửa: giữ phần bù');
end $$;
rollback;

begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); h jsonb; v_de uuid; r cash_handovers;
begin
  -- ── Chưa ghi cuối ngày (như Gò Dầu 23/12 10:55): két đầu 20.000 + bán 30.000 = 50.000, đếm 44.000
  perform t.login((f->>'staff')::uuid);
  -- chưa có két đầu ca thì app chưa có căn cứ: không cho bù
  perform t.throws(format('select fn_declare_cash_handover(%L::jsonb)', jsonb_build_object('outlet_id', a, 'counted_vnd', 44000, 'topup_vnd', 6000, 'keep_vnd', 0)), 'chưa ghi két đầu ca', '%không cần bù%');
  perform t.login((f->>'owner')::uuid);
  insert into cash_opens (outlet_id, business_date, amount_vnd, created_at, created_by) values (a, vn_today(), 20000, now() - interval '3 hours', (f->>'staff')::uuid);
  perform t.login((f->>'staff')::uuid);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2))));
  -- không bù: vẫn bàn giao được, không đòi lý do; khoản thiếu hiện lại ở Kiểm tiền
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'counted_vnd', 44000, 'keep_vnd', 20000));
  perform t.eq((_cash_live(a, vn_today())->>'box_vnd')::int, 26000, 'không bù: két lẽ ra 26.000, đếm 20.000 sẽ thiếu 6.000');
  perform fn_cancel_cash_handover(jsonb_build_object('handover_id', h->>'id', 'client_id', gen_random_uuid()));
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'counted_vnd', 44000, 'topup_vnd', 6000, 'keep_vnd', 20000, 'short_reason', 'Thối nhầm'));
  select * into r from cash_handovers where id = (h->>'id')::uuid;
  perform t.eq(r.expected_vnd, 50000, 'lẽ ra như bước Kiểm tiền');
  perform t.ok(r.in_shift and r.box_avail_vnd is null, 'vẫn là lần giao giữa ca');
  perform t.eq((_cash_live(a, vn_today())->>'box_vnd')::int, 20000, 'bù rồi: két lẽ ra đúng 20.000');
  v_de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 20000, 'lines', '[]'::jsonb))->>'id')::uuid;
  perform t.eq(_cash_diff_count(a, vn_today(), 20000), 0, 'kiểm tiền khớp, không bù hai lần');
  perform t.eq(_cash_bu(v_de), 0, 'bù trước lúc đếm không cộng vào lệch lúc đếm');
  -- app cũ còn gửi give_vnd: như trước
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'give_vnd', 20000, 'keep_vnd', 5000));
  select * into r from cash_handovers where id = (h->>'id')::uuid;
  perform t.ok(r.counted_vnd is null and r.topup_vnd = 0 and r.box_avail_vnd = 20000, 'app cũ: không có số đếm, không có bù');
end $$;
rollback;
