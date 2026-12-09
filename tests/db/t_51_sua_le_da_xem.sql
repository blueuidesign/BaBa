-- 0125: sữa lẻ đếm theo ml (Tùng 09/12 17:47), hôm sau ghi đổ thêm hoặc hủy; nút Đã xem ở Cần xử lý
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); tmc uuid := t.product('tmc');
  yday date := vn_today() - 1; r jsonb; it jsonb; k text; n_before numeric;
begin
  perform t.login((f->>'owner')::uuid);
  n_before := t.stock(a, 'dau_do');
  -- Hôm qua: chủ ghi cuối ngày, còn 120 ml sữa lẻ Mầm Đỏ và 80 ml Matcha
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', yday, 'cash_counted_vnd', 0,
    'lines', '[]'::jsonb, 'leftovers', jsonb_build_array(jsonb_build_object('product_id', md, 'ml', 120), jsonb_build_object('product_id', tmc, 'ml', 80))));
  perform t.eq(t.stock(a, 'dau_do'), n_before, 'sữa lẻ chỉ là sổ ghi, không đụng sổ kho');
  perform t.eq(jsonb_array_length(fn_leftover_prev(a)), 2, 'hôm nay thấy 2 phần sữa lẻ hôm qua');
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","cash_counted_vnd":0,"lines":[],"leftovers":[{"product_id":"%s","ml":12.5}]}')$q$, a, gen_random_uuid(), md), 'ml phải là số nguyên', 'số ml nguyên');

  -- Hôm nay chưa ghi xử lý sữa lẻ hôm qua thì chưa lưu được
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","cash_counted_vnd":0,"lines":[],"leftover_uses":[{"product_id":"%s","action":"topup"}]}')$q$, a, gen_random_uuid(), md), 'thiếu phần Matcha thì chặn', 'chưa ghi');
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 0, 'lines', '[]'::jsonb,
    'leftover_uses', jsonb_build_array(jsonb_build_object('product_id', md, 'action', 'topup'), jsonb_build_object('product_id', tmc, 'action', 'discard')),
    'leftovers', jsonb_build_array(jsonb_build_object('product_id', md, 'ml', 50))));
  r := (select x from jsonb_array_elements(fn_leftover_book(a, yday, vn_today())) x where x->>'date' = vn_today()::text);
  perform t.eq((r->>'topup_ml')::int, 120, 'sổ sữa lẻ: đổ thêm 120 ml');
  perform t.eq((r->>'discard_ml')::int, 80, 'sổ sữa lẻ: hủy 80 ml');
  perform t.eq((r->>'new_ml')::int, 50, 'sổ sữa lẻ: dư mới 50 ml');

  -- Đã xem: chủ bấm thì việc xuống cuối, có người xem; nhân viên không bấm được
  insert into stock_out_sales (outlet_id, business_date, product_id, kind, reason, created_by)
    values (a, vn_today(), md, 'not_received', 'kiểm thử', (f->>'owner')::uuid);
  select x into it from jsonb_array_elements(fn_attention()->'items') x where (x->>'outlet_id')::uuid = a limit 1;
  perform t.ok(it is not null, 'có một việc ở Cần xử lý');
  begin
    k := it->>'key';
    perform t.ok(k is not null and not (it->>'seen')::boolean, 'việc có khóa, chưa xem');
    perform fn_mark_attention(a, k, true);
    select x into it from jsonb_array_elements(fn_attention()->'items') x where x->>'key' = k;
    perform t.ok((it->>'seen')::boolean and it->>'seen_by' is not null, 'bấm Đã xem: việc ghi đã xem và người xem');
    perform fn_mark_attention(a, k, false);
    select x into it from jsonb_array_elements(fn_attention()->'items') x where x->>'key' = k;
    perform t.ok(not (it->>'seen')::boolean, 'Bỏ đã xem: việc về lại danh sách');
    perform t.eq((select count(*)::int from attention_seen_events where item_key = k), 2, 'mỗi lần bấm là một dòng mới');
  end;
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format($q$select fn_mark_attention('%s', 'abc', true)$q$, a), 'nhân viên không bấm Đã xem', 'chủ cơ sở');
end $$;
rollback;
