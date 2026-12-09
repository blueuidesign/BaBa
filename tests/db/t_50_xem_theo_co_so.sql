-- 0124 (Tùng 09/12/2026 16:26, 16:38): báo cáo theo cơ sở đang chọn. Chi nhánh: chỉ nó; bếp: bếp và chi nhánh của bếp; null: cả chuỗi
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; k uuid; r jsonb; ids uuid[];
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử 0124', 'KITCHEN');
  update outlets set kitchen_id = k, sells_cooked = true where id = a;

  select array_agg((x->>'id')::uuid order by x->>'id') into ids from jsonb_array_elements(fn_chain_overview(vn_today(), vn_today(), a)->'outlets') x;
  perform t.eq(ids, array[a], 'chọn chi nhánh A: chỉ A');
  select array_agg((x->>'id')::uuid) into ids from jsonb_array_elements(fn_chain_overview(vn_today(), vn_today(), k)->'outlets') x;
  perform t.ok(ids @> array[a, k] and not ids @> array[b], 'chọn bếp: bếp và chi nhánh A, không có B');
  select array_agg((x->>'id')::uuid) into ids from jsonb_array_elements(fn_chain_overview(vn_today(), vn_today())->'outlets') x;
  perform t.ok(ids @> array[a, b, k], 'cả chuỗi: mọi cơ sở');

  perform t.eq((fn_shrinkage(vn_today(), vn_today(), null, a)->>'outlets')::int, 1, 'hao hụt chi nhánh A: 1 cơ sở');
  perform t.eq((fn_shrinkage(vn_today(), vn_today(), null, k)->>'outlets')::int, 2, 'hao hụt cụm: bếp và A');

  r := fn_expiry_board(null, a);
  perform t.eq(jsonb_array_length(r->'frozen'), 0, 'hạn dùng ở chi nhánh: không có phần cấp đông của bếp');
  r := fn_expiry_board(null, k);
  perform t.eq(jsonb_array_length(r->'frozen'), 1, 'hạn dùng ở bếp: có phần cấp đông của bếp');

  -- Chủ A không quản lý B: chọn B thì không thấy gì
  perform t.login((f->>'owner')::uuid);
  perform t.eq(jsonb_array_length(fn_chain_overview(vn_today(), vn_today(), b)->'outlets'), 0, 'không quản lý thì không thấy');
end $$;
rollback;
