-- 0155 Bàn giao tiền (Tùng 11/12 10:35, 10:42, 10:44): nhân viên đưa chủ toàn bộ, chủ đưa lại làm két; chủ giữ = đưa − đưa lại.
-- Chưa ghi cuối ngày thì là giao giữa ca, trừ khi kiểm tiền. Đã ghi: đưa nhiều hơn két vẫn ghi, hiện ở Cần xử lý cho chủ và nhân viên.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb;
begin
  perform t.login((f->>'staff')::uuid);
  perform fn_confirm_cash_open(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 200000, 'expected_vnd', 200000));
  -- Chủ đưa lại phải nhỏ hơn số đưa chủ
  perform t.throws(format($q$select fn_declare_cash_handover('{"outlet_id":"%s","client_id":"%s","give_vnd":200000,"keep_vnd":200000}')$q$, a, gen_random_uuid()), 'đưa lại không nhỏ hơn số đưa bị chặn', 'nhỏ hơn');
  -- Bàn giao giữa ca: chủ giữ 300.000, trừ khi kiểm tiền
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 500000, 'keep_vnd', 200000));
  perform t.eq((r->>'in_shift')::boolean, true, 'chưa ghi cuối ngày: bàn giao giữa ca');
  perform t.eq((r->>'declared_vnd')::int, 300000, 'chủ giữ = 500.000 − 200.000');
  perform t.eq((select handback from cash_handovers where id = (r->>'id')::uuid), true, 'đánh dấu bàn giao');
  perform t.ok((select title like '%bàn giao 500.000%' and body like '%chủ đưa lại 200.000%' from notifications where outlet_id = a and kind = 'cash_handover' order by created_at desc limit 1), 'báo chủ: số đưa và số đưa lại');
  perform t.eq(_cash_taken(a, vn_today()), 300000, 'kiểm tiền trừ phần chủ giữ');
  -- Ghi cuối ngày đếm 641.000 rồi bàn giao: đưa hết, chủ đưa lại 200.000
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_diff_reason', 'thử', 'cash_counted_vnd', 641000));
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 641000, 'keep_vnd', 200000));
  perform t.eq((r->>'in_shift')::boolean, false, 'đã ghi cuối ngày: bàn giao cuối ngày');
  perform t.eq((r->>'declared_vnd')::int, 441000, 'chủ giữ 441.000');
  perform t.eq((select box_avail_vnd from cash_handovers where id = (r->>'id')::uuid), 641000, 'lưu số két lúc bàn giao');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%nhiều hơn két%'), 'đưa đúng số két: không có việc cần xử lý');
  -- Bàn giao thêm nhiều hơn két còn (200.000): vẫn ghi, hiện ở Cần xử lý cho nhân viên và chủ
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 250000, 'keep_vnd', 0));
  perform t.eq((select box_avail_vnd from cash_handovers where id = (r->>'id')::uuid), 200000, 'két còn 200.000 sau lần bàn giao trước');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%bàn giao 250.000, nhiều hơn két 50.000%'), 'nhân viên thấy ở Cần xử lý');
  perform t.login((f->>'owner')::uuid);
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%nhiều hơn két 50.000%'), 'chủ thấy ở Cần xử lý');
  perform fn_cancel_cash_handover(jsonb_build_object('handover_id', r->>'id', 'reason', 'nhầm'));
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%nhiều hơn két%'), 'hủy lần bàn giao thì hết việc cần xử lý');
  -- Bật lại bước cân
  perform t.eq((select bool_and(weigh_enabled) from org_kitchen_settings), true, 'bước cân nguyên liệu đã bật lại');
end $$;
rollback;
