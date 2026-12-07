-- Cọc mặt bằng (0076, chuyển sang nhóm Khác ở 0078): không khấu hao, không trừ vào lãi tháng nào,
-- vẫn cộng vào vốn bỏ ra ban đầu; loại cũ trong nhóm đầu tư đã ngừng dùng
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; c_coc uuid; c_may uuid; nr jsonb; g record;
begin
  select id into c_coc from expense_categories where code = 'khac_coc_mat_bang' and valid_to is null limit 1;
  select id into c_may from expense_categories where code = 'dt_may' and valid_to is null limit 1;
  perform t.ok(c_coc is not null, 'có loại Cọc mặt bằng');
  perform t.eq((select group_code from expense_categories where id = c_coc), 'khac', 'Cọc mặt bằng thuộc nhóm Khác');
  perform t.eq((select counts_in_period_pnl from expense_categories where id = c_coc), false, 'Cọc không tính vào lãi tháng');
  perform t.eq((select count(*)::int from expense_categories where code = 'dt_coc_mat_bang' and valid_to is null and status = 'active'), 0,
               'loại cọc cũ trong nhóm đầu tư đã ngừng dùng');
  perform t.eq((select count(*)::int from expenses e join expense_categories c on c.id = e.category_id where c.code = 'dt_coc_mat_bang' and e.status = 'active'), 0,
               'không còn khoản chi hiệu lực ở loại cọc cũ');
  perform t.eq((select depreciable from expense_categories where id = c_may), true, 'máy móc vẫn khấu hao');

  perform t.login((f->>'owner')::uuid);
  perform fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 3000000, 'category_id', c_coc, 'item_name', 'Cọc mặt bằng'));
  nr := fn_net_report(a, vn_today(), vn_today());
  perform t.eq((nr->>'deposit_total')::int, 3000000, 'cọc tính vào tổng cọc');
  perform t.eq((nr->>'invest_total')::int, (nr->>'invest_depr_total')::int + 3000000, 'vốn bỏ ra ban đầu gồm cả cọc');
  perform t.eq((nr->'months'->0->>'depreciation')::int, 0, 'cọc không khấu hao vào lãi tháng');
  perform t.eq((nr->'months'->0->>'opex_total')::int, 0, 'cọc không vào chi phí vận hành');
  perform t.eq((nr->'months'->0->'cash'->>'khac')::int, 3000000, 'dòng tiền tháng có nhóm Khác');
  select sum(khac)::int k, sum(dau_tu)::int d, sum(van_hanh)::int v into g from v_daily_pnl_groups where outlet_id = a and business_date = vn_today();
  perform t.eq(g.k, 3000000, 'view lãi lỗ theo nhóm: cọc ở cột khac');
  perform t.eq(coalesce(g.d, 0) + coalesce(g.v, 0), 0, 'view lãi lỗ theo nhóm: cọc không vào đầu tư thiết bị, vận hành');
  perform fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 1200000, 'category_id', c_may, 'item_name', 'Máy xay'));
  nr := fn_net_report(a, vn_today(), vn_today());
  perform t.eq((nr->'months'->0->>'depreciation')::int, 1200000 / (nr->>'depr_months')::int, 'khấu hao chỉ tính máy xay');
end $$;
rollback;
