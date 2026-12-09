-- Báo cáo bếp (0109): báo cáo ngày của bếp (BK20) và đồ nấu ra đã đi đâu (BK08)
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid;
  k uuid; prod uuid; raw uuid; cooked uuid; q numeric; r jsonb; tid uuid;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử báo cáo', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (st, k, 'staff', 'active');
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, q
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = (f->>'org')::uuid and model <> 'KITCHEN';

  perform t.login(st);
  -- Bếp nấu 500 g gốc ra 480 g, giao 300 g cho chi nhánh a; a nhận rồi bán 1 ly
  perform fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', raw, 'raw_qty', 500, 'cooked_qty', 480, 'cooked_on', vn_today()));
  select id into cooked from ingredients where cooked_of = raw;
  r := fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', 300, 'cooked_on', vn_today()))));
  tid := (r->>'id')::uuid;

  r := fn_kitchen_day_report(k, vn_today());
  perform t.eq((r->'cook'->>'batches')::int, 1, 'báo cáo ngày: một mẻ');
  perform t.eq((r->'cook'->>'raw')::numeric, 500::numeric, 'báo cáo ngày: hạt gốc lấy ra 500 g');
  perform t.eq((r->'cook'->>'cooked')::numeric, 480::numeric, 'báo cáo ngày: nấu ra 480 g');
  perform t.eq(jsonb_array_length(r->'deliveries'), 1, 'báo cáo ngày: một phiếu giao');
  perform t.eq(r->'deliveries'->0->>'state', 'sent', 'phiếu giao chờ chi nhánh nhận');
  perform t.eq((r->'deliveries'->0->>'grams')::numeric, 300::numeric, 'phiếu giao 300 g');
  perform t.eq((r->'stock'->>'cooked')::numeric, 180::numeric, 'kho bếp cuối ngày còn 180 g đã nấu');

  perform fn_receive_transfer(jsonb_build_object('transfer_id', tid));
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  perform t.throws(format($q$select fn_kitchen_report('%s', vn_today(), vn_today())$q$, k), 'nhân viên bếp không xem báo cáo bếp theo kỳ', 'Chỉ chủ bếp');
  perform t.logout();

  perform t.login((f->>'admin')::uuid);
  r := fn_kitchen_report(k, vn_today(), vn_today());
  perform t.eq((r->'flows'->>'made_g')::numeric, 480::numeric, 'nấu ra trong kỳ 480 g');
  perform t.eq((r->'flows'->>'sold_g')::numeric, q, 'đã bán bằng định lượng của một ly');
  perform t.eq((r->'work'->>'batches')::int, 1, 'việc của bếp: một mẻ');
  perform t.eq((r->'work'->>'deliveries')::int, 1, 'việc của bếp: một phiếu giao');
  perform t.eq((r->'ratios'->0->>'raw')::numeric, 500::numeric, 'tỷ lệ nấu: gốc 500 g');
  perform t.eq((r->'ratios'->0->>'cooked')::numeric, 480::numeric, 'tỷ lệ nấu: nấu ra 480 g');
  perform t.logout();

  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_kitchen_day_report('%s', vn_today())$q$, k), 'người lạ không xem báo cáo ngày của bếp', 'không có quyền');
  perform t.logout();
end $$;
rollback;
