-- 0157 Cần xử lý có thêm tiền chờ nhận, tiền chủ giao chờ xác nhận, phiếu giao hàng hôm nay (Tùng 11/12 11:29, 11:35).
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb; g jsonb;
begin
  -- Nhân viên bàn giao: chủ thấy "Tiền chờ nhận", nhân viên thì không
  perform t.login((f->>'staff')::uuid);
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 500000, 'keep_vnd', 200000));
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like 'Tiền chờ nhận%'), 'nhân viên không thấy tiền chờ chủ nhận');
  perform t.login((f->>'owner')::uuid);
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' = 'Tiền chờ nhận · 300.000' and x->>'link' = '/tien-mat'), 'chủ thấy tiền chờ nhận');
  perform fn_confirm_cash_handover(jsonb_build_object('handover_id', r->>'id', 'client_id', gen_random_uuid()));
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like 'Tiền chờ nhận%'), 'nhận đủ thì hết');
  -- Chủ giao tiền cho chi nhánh: nhân viên thấy, chủ (người lập) không
  g := fn_post_cash_give(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 100000, 'note', 'tiền lẻ'));
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like 'Chủ giao tiền chờ%'), 'người lập phiếu không thấy');
  perform t.login((f->>'staff')::uuid);
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' = 'Chủ giao tiền chờ bạn xác nhận · 100.000'), 'nhân viên thấy tiền chủ giao chờ xác nhận');
  perform fn_receive_cash_give(jsonb_build_object('give_id', g->>'id', 'client_id', gen_random_uuid(), 'received_vnd', 90000, 'reason', 'Chủ đưa thiếu'));
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like 'Chủ giao tiền chờ%'), 'xác nhận rồi thì hết');
end $$;
rollback;
