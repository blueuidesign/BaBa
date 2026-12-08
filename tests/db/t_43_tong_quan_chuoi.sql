-- Tổng quan chuỗi (0112, BK01, BK03)
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; prod uuid; r jsonb; me jsonb;
begin
  select om.product_id into prod from outlet_menu om where om.outlet_id = a and om.enabled order by om.sort_order limit 1;
  perform t.login((f->>'staff')::uuid);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))));
  perform t.eq(jsonb_array_length(fn_chain_overview(vn_today(), vn_today())->'outlets'), 0, 'nhân viên không thấy cơ sở nào');
  perform t.logout();

  perform t.login((f->>'owner')::uuid);
  r := fn_chain_overview(vn_today(), vn_today());
  select e into me from jsonb_array_elements(r->'outlets') e where (e->>'id')::uuid = a;
  perform t.eq((me->>'parts')::int, 2, 'đếm hai ly đã bán');
  perform t.eq((me->>'revenue')::numeric, (fn_profit_report(a, vn_today(), vn_today())->>'revenue')::numeric, 'doanh thu cùng nguồn với màn Doanh thu');
  perform t.eq((me->>'sell_days')::int, 1, 'một ngày có bán');
  perform t.ok((r->>'prev_revenue') is not null, 'có doanh thu kỳ trước để so');
  perform t.logout();
end $$;
rollback;
