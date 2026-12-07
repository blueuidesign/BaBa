-- Cọc mặt bằng (0076): loại đầu tư không khấu hao; tính vào tổng đầu tư ban đầu, không trừ vào lãi tháng nào
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; c_coc uuid; c_may uuid; nr jsonb;
begin
  select id into c_coc from expense_categories where code = 'dt_coc_mat_bang' and valid_to is null limit 1;
  select id into c_may from expense_categories where code = 'dt_may' and valid_to is null limit 1;
  perform t.ok(c_coc is not null, 'có loại Cọc mặt bằng');
  perform t.eq((select group_code from expense_categories where id = c_coc), 'dau_tu', 'Cọc mặt bằng thuộc nhóm đầu tư');
  perform t.eq((select depreciable from expense_categories where id = c_coc), false, 'Cọc mặt bằng không khấu hao');
  perform t.eq((select depreciable from expense_categories where id = c_may), true, 'máy móc vẫn khấu hao');
  perform t.login((f->>'owner')::uuid);
  perform fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 3000000, 'category_id', c_coc, 'item_name', 'Cọc mặt bằng'));
  nr := fn_net_report(a, vn_today(), vn_today());
  perform t.eq((nr->>'deposit_total')::int, 3000000, 'cọc tính vào tổng cọc');
  perform t.eq((nr->>'invest_total')::int, (nr->>'invest_depr_total')::int + 3000000, 'tổng đầu tư ban đầu gồm cả cọc');
  perform t.eq((nr->'months'->0->>'depreciation')::int, 0, 'cọc không khấu hao vào lãi tháng');
  perform t.eq((nr->'months'->0->>'opex_total')::int, 0, 'cọc không vào chi phí vận hành');
  perform fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 1200000, 'category_id', c_may, 'item_name', 'Máy xay'));
  nr := fn_net_report(a, vn_today(), vn_today());
  perform t.eq((nr->'months'->0->>'depreciation')::int, 1200000 / (nr->>'depr_months')::int, 'khấu hao chỉ tính máy xay');
end $$;
rollback;
