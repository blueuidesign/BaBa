-- 0156: sữa lẻ tồn sang ngày mai (Tùng 11/12 10:56, 11:00): tồn tối đa 2 ngày (xay D, tồn ở D+1, D+2 chỉ đổ thêm hoặc hủy);
-- tồn không trừ kho, phải ghi lại ở Sữa lẻ hôm nay và giữ ngày xay gốc
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md');
  d0 date := vn_today() - 2; d1 date := vn_today() - 1; d2 date := vn_today(); n_before numeric; p jsonb;
begin
  perform t.login((f->>'owner')::uuid);
  -- D: xay dư 120 ml
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', d0, 'cash_counted_vnd', 0,
    'lines', '[]'::jsonb, 'leftovers', jsonb_build_array(jsonb_build_object('product_id', md, 'ml', 120))));
  p := fn_leftover_prev(a, d1);
  perform t.eq((p->0->>'can_carry')::boolean, true, 'D+1: được tồn sang ngày mai');
  -- D+1: chọn tồn mà không ghi lại ở Sữa lẻ hôm nay thì chặn
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","business_date":"%s","cash_counted_vnd":0,"lines":[],"leftover_uses":[{"product_id":"%s","action":"carry"}]}')$q$, a, gen_random_uuid(), d1, md),
    'tồn mà không ghi lại thì chặn', 'chưa ghi ở Sữa lẻ hôm nay');
  n_before := t.stock(a, 'dau_do');
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', d1, 'cash_counted_vnd', 0, 'lines', '[]'::jsonb,
    'leftover_uses', jsonb_build_array(jsonb_build_object('product_id', md, 'action', 'carry')),
    'leftovers', jsonb_build_array(jsonb_build_object('product_id', md, 'ml', 110))));
  perform t.eq(t.stock(a, 'dau_do'), n_before, 'tồn sang ngày mai không trừ kho');
  perform t.eq((select l.made_date from day_end_leftovers l join day_ends d on d.id = l.day_end_id where d.outlet_id = a and d.business_date = d1 and d.status = 'active'), d0, 'giữ ngày xay gốc');
  -- D+2: hết được tồn
  p := fn_leftover_prev(a, d2);
  perform t.eq((p->0->>'can_carry')::boolean, false, 'D+2: không được tồn nữa');
  perform t.eq(p->0->>'made_date', d0::text, 'hiện ngày xay');
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","business_date":"%s","cash_counted_vnd":0,"lines":[],"leftover_uses":[{"product_id":"%s","action":"carry"}],"leftovers":[{"product_id":"%s","ml":100}]}')$q$, a, gen_random_uuid(), d2, md, md),
    'tồn quá 2 ngày bị chặn', 'đã để 2 ngày');
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', d2, 'cash_counted_vnd', 0, 'lines', '[]'::jsonb, 'cash_diff_reason', 'thử',
    'leftover_uses', jsonb_build_array(jsonb_build_object('product_id', md, 'action', 'discard'))));
  perform t.ok(t.stock(a, 'dau_do') < n_before, 'hủy ngày D+2 thì trừ nguyên liệu');
  perform t.eq((select (x->>'carry_ml')::int from jsonb_array_elements(fn_leftover_book(a, d1, d1)) x), 120, 'sổ sữa lẻ ghi 120 ml hôm qua tồn sang');
end $$;
rollback;
