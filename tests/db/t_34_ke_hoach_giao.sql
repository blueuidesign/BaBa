-- Kế hoạch giao của bếp (0101): chỉ mở ở bếp, liệt kê chi nhánh dùng bếp, món và công thức phần do bếp nấu, tồn đã nấu; mức mặc định 3 ly × 3 ngày
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; k uuid; prod uuid; raw uuid; need numeric; cooked uuid; r jsonb; o jsonb; p jsonb; n int;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử kế hoạch', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (st, k, 'staff', 'active');
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = (f->>'org')::uuid and model <> 'KITCHEN';

  perform t.login(st);
  perform t.throws(format($q$select fn_delivery_plan('%s')$q$, a), 'chi nhánh không lập kế hoạch giao', 'bếp chính');
  r := fn_delivery_plan(k);
  perform t.eq((r->>'cups_per_day')::int, 3, 'mức mặc định 3 ly một ngày');
  perform t.eq((r->>'days')::int, 2, 'giao 2 ngày một lần (0194, D7)');
  select id into cooked from ingredients where cooked_of = raw;
  perform t.ok(cooked is not null, 'mở kế hoạch thì mặt hàng đã nấu của nguyên liệu trong công thức được tạo');
  perform t.eq(jsonb_array_length(r->'outlets'), 1, 'chỉ liệt kê chi nhánh dùng bếp');
  o := r->'outlets'->0;
  perform t.eq((o->>'id')::uuid, a, 'đúng chi nhánh dùng bếp');
  select e into p from jsonb_array_elements(o->'products') e where (e->>'product_id')::uuid = prod;
  perform t.eq((p->'items'->0->>'qty')::numeric, need, 'món kèm lượng nguyên liệu đã nấu cho một ly');
  perform t.eq((p->'items'->0->>'ingredient_id')::uuid, cooked, 'kế hoạch tính theo mặt hàng đã nấu');

  -- Bán 2 ly ở chi nhánh: kế hoạch thấy số đã bán và số tồn (âm) của chi nhánh
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))));
  o := fn_delivery_plan(k)->'outlets'->0;
  select e into p from jsonb_array_elements(o->'products') e where (e->>'product_id')::uuid = prod;
  perform t.eq((p->>'sold_recent')::int, 2, 'thấy số ly đã bán mấy ngày qua');
  perform t.eq((o->'stock'->>cooked::text)::numeric, -need * 2, 'thấy tồn đã nấu ở chi nhánh');

  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_delivery_plan('%s')$q$, k), 'người lạ không xem kế hoạch', 'không có quyền');
  perform t.logout();
end $$;
rollback;
