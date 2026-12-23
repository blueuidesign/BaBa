-- 0201 Nhân viên bù tiền thiếu ở Kiểm tiền (Tùng 23/12 10:04, 10:13, 10:26; B1–B6): số đếm giữ nguyên, tiền bù cộng vào két;
-- bù đủ thì không bắt lý do, không vào Cần xử lý; bù một phần thì phần còn thiếu như cũ; chặn bù quá số thiếu.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); d day_ends; h jsonb; v_id uuid; v_base jsonb;
begin
  perform t.login((f->>'staff')::uuid);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2)))); -- 30.000
  v_base := jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb);

  -- Chặn số không hợp lệ (B2)
  perform t.throws(format('select fn_post_day_end(%L::jsonb)', v_base || jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', 23000, 'cash_topup_vnd', -1)), 'số bù âm', '%không được âm%');
  perform t.throws(format('select fn_post_day_end(%L::jsonb)', v_base || jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', 23000, 'cash_topup_vnd', 7001)), 'bù quá số thiếu', '%nhiều hơn số đang thiếu%');
  perform t.throws(format('select fn_post_day_end(%L::jsonb)', v_base || jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', 29500, 'cash_topup_vnd', 500)), 'lệch trong mức bỏ qua thì không bù', '%không cần bù%');
  perform t.throws(format('select fn_post_day_end(%L::jsonb)', v_base || jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', 35000, 'cash_topup_vnd', 1000, 'cash_diff_reason', 'Khác')), 'đang thừa thì không bù', '%không cần bù%');
  perform t.throws(format('select fn_post_day_end(%L::jsonb)', v_base || jsonb_build_object('client_id', gen_random_uuid(), 'cash_topup_vnd', 7000)), 'chưa đếm thì không bù', '%Chưa ghi số tiền%');
  -- Bù một phần, còn thiếu 2.000 mà không có lý do: chặn (B4)
  perform t.throws(format('select fn_post_day_end(%L::jsonb)', v_base || jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', 23000, 'cash_topup_vnd', 5000)), 'còn thiếu thì phải có lý do', '%Chọn lý do%');

  -- Bù đủ, không ghi lý do: lưu được
  v_id := (fn_post_day_end(v_base || jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', 23000, 'cash_topup_vnd', 7000))->>'id')::uuid;
  select * into d from day_ends where id = v_id;
  perform t.eq(d.cash_counted_vnd, 23000, 'số đếm giữ nguyên');
  perform t.eq(d.cash_topup_vnd, 7000, 'tiền bù ghi riêng');
  perform t.eq(_cash_diff_count(a, vn_today(), d.cash_counted_vnd), -7000, 'lệch gốc vẫn thiếu 7.000');
  perform t.eq((_cash_after_count(a, vn_today())->>'topup_vnd')::int, 7000, 'phần sau khi đếm biết số đã bù');
  perform t.ok(exists (select 1 from notifications n where n.outlet_id = a and n.kind = 'day_end_posted' and n.body like '%két thiếu 7.000%nhân viên đã bù đủ%'), 'chủ được báo thiếu và đã bù đủ');

  perform t.login((f->>'owner')::uuid);
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%: két %'), 'bù đủ: không vào Cần xử lý');
  perform t.eq((select (x->>'cash_diff')::int from jsonb_array_elements(fn_chain_overview(vn_today(), vn_today())->'outlets') x where x->>'id' = a::text), 0, 'tổng quan chuỗi: két đủ sau khi bù');
  perform t.eq((fn_shrinkage(vn_today(), vn_today(), a)->>'cash_diff')::int, 0, 'hao hụt: không tính tiền đã bù');

  -- Sửa thành bù một phần có lý do: vào Cần xử lý phần còn thiếu
  v_id := (fn_edit_day_end(v_id, jsonb_build_object('client_id', gen_random_uuid(), 'cash_counted_vnd', 23000, 'cash_topup_vnd', 5000, 'cash_diff_reason', 'Không rõ', 'lines', '[]'::jsonb))->>'id')::uuid;
  perform t.eq((select cash_topup_vnd from day_ends where id = v_id), 5000, 'sửa được số bù');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%: két thiếu 2.000%' and x->>'sub' like '%Nhân viên đã bù 5.000%Không rõ%'), 'còn thiếu 2.000 vào Cần xử lý');
  perform t.eq((select (x->>'cash_diff')::int from jsonb_array_elements(fn_chain_overview(vn_today(), vn_today())->'outlets') x where x->>'id' = a::text), -2000, 'tổng quan chuỗi: còn thiếu 2.000');

  -- Bàn giao: két có 23.000 + 5.000 (B3)
  perform t.login((f->>'staff')::uuid);
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 28000, 'keep_vnd', 0));
  perform t.eq((select box_avail_vnd from cash_handovers where id = (h->>'id')::uuid), 28000, 'bàn giao tính cả tiền bù');
  perform t.eq(_handover_avail((h->>'id')::uuid), 28000, 'cùng cách tính ở Cần xử lý');
end $$;
rollback;
