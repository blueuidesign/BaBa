-- 0171 Kiểm tiền theo lúc đếm (Tùng 12/12 19:37–20:38, thiết kế BL05–BL09): kết quả két so lúc đếm; bán mới, đánh dấu tiền mặt,
-- hủy đơn sau khi đếm liệt kê riêng và vẫn tính vào két tới lần bàn giao sau đó; đơn chưa đánh dấu coi như chưa có trong két.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); oa jsonb; ob jsonb; ac jsonb; h jsonb; ks text[];
begin
  perform t.login((f->>'staff')::uuid);
  oa := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2))));
  ob := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2))));
  -- Đếm 30.400: thừa 400 lúc đếm
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 30400, 'lines', '[]'::jsonb));
  -- Trong một giao dịch mọi bản ghi cùng giờ: lùi giờ hai đơn và giờ đếm để các việc sau đó nằm sau giờ đếm
  update orders set created_at = now() - interval '2 hours', placed_at = now() - interval '2 hours' where id in ((oa->>'id')::uuid, (ob->>'id')::uuid);
  update day_ends set created_at = now() - interval '1 hour' where outlet_id = a and status = 'active';

  ac := _cash_after_count(a, vn_today());
  perform t.eq((ac->>'diff_at_count_vnd')::int, 400, 'lúc đếm thừa 400');
  perform t.eq(jsonb_array_length(ac->'items'), 0, 'chưa có gì sau khi đếm');
  perform t.eq((ac->'unpaid_at_count'->>'vnd')::int, 30000, 'đơn chưa đánh dấu lúc đếm');

  -- Sau khi đếm: bán mới 30.000 tiền mặt, đánh dấu đơn B tiền mặt, hủy đơn A
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2))));
  perform fn_set_order_info((ob->>'id')::uuid, 'cash', null);
  perform t.login((f->>'owner')::uuid);
  perform fn_reverse_order((oa->>'id')::uuid, 'ghi nhầm');
  perform t.login((f->>'staff')::uuid);

  ac := _cash_after_count(a, vn_today());
  select array_agg(x->>'kind' || ':' || (x->>'amount_vnd') order by x->>'kind') into ks from jsonb_array_elements(ac->'items') x;
  perform t.eq(ks, array['cancel:-30000', 'marked:30000', 'new:30000'], 'ba khoản sau khi đếm');
  perform t.eq((ac->>'diff_at_count_vnd')::int, 400, 'kết quả lúc đếm không đổi');
  perform t.eq((ac->>'delta_vnd')::int, 30000, 'két đổi +30.000 sau khi đếm');
  perform t.eq((ac->>'pending_vnd')::int, 30000, 'chưa bàn giao nên còn chờ đếm');
  perform t.eq((ac->'unpaid_at_count'->>'n')::int, 1, 'lúc đếm vẫn ghi 1 đơn chưa đánh dấu');
  perform t.eq((ac->'unpaid_now'->>'n')::int, 0, 'bây giờ hết đơn chưa đánh dấu');
  perform t.eq(_cash_diff_count(a, vn_today(), 30400), 400, 'lệch lúc đếm');

  perform t.login((f->>'owner')::uuid);
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%: két %'), 'thừa 400 trong mức bỏ qua: không có việc két');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%tiền mặt sau khi đếm chưa đếm · +30.000'), 'cần xử lý: tiền sau khi đếm chưa đếm');
  perform t.eq((select (x->>'cash_diff')::int from jsonb_array_elements(fn_chain_overview(vn_today(), vn_today())->'outlets') x where x->>'id' = a::text), 400, 'tổng quan chuỗi theo lúc đếm');

  -- Bàn giao: két lẽ ra còn = 30.400 + 30.000; đưa 60.400 không bị coi là nhiều hơn két
  perform t.login((f->>'staff')::uuid);
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 60400, 'keep_vnd', 0));
  perform t.eq((select box_avail_vnd from cash_handovers where id = (h->>'id')::uuid), 60400, 'bàn giao tính cả thay đổi sau khi đếm');
  perform t.eq(_handover_avail((h->>'id')::uuid), 60400, 'cùng cách tính ở Cần xử lý');
  ac := _cash_after_count(a, vn_today());
  perform t.eq((ac->>'pending_vnd')::int, 0, 'đã gộp vào bàn giao');
  perform t.login((f->>'owner')::uuid);
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%sau khi đếm%' or x->>'title' like '%nhiều hơn két%'), 'không còn việc sau khi bàn giao');

  -- Người ngoài không xem được
  perform t.login(t.mk_user('ngoai_0171@x.vn'));
  perform t.throws(format('select fn_cash_after_count(%L, vn_today())', a), 'người ngoài bị chặn');
end $$;
rollback;
