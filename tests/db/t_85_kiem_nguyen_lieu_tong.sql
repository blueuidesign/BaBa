-- 0181: hộp dùng chung cả chuỗi, phiếu giao theo ly tách ra nguyên liệu theo công thức, trạng thái cân của từng hạt
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  prod uuid; raw uuid; need numeric; cooked uuid; frozen uuid; r jsonb; bx uuid;
begin
  -- Hộp riêng của cơ sở B vẫn hiện cho nhân viên cơ sở A lúc cân (Tùng 17/12 09:41 "Gò Dầu dùng hộp PVH")
  insert into org_boxes (org_id, name, tare_g, status, outlet_id) values ((f->>'org')::uuid, 'B1 · Hộp thử', 42, 'active', b) returning id into bx;
  perform t.login(st);
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_weigh_boxes(a)) e where (e->>'id')::uuid = bx), 'hộp của cơ sở khác trong chuỗi vẫn chọn được');
  perform t.logout();
  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_weigh_boxes(%L)$q$, a), 'người ngoài không xem được hộp', 'quyền');
  perform t.logout();

  -- Phiếu giao theo ly: 2 ly tươi + 1 ly cấp đông → dòng đồ đã nấu và dòng cấp đông theo công thức
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = true where id = raw;
  perform t.login(ow);
  r := fn_transfer_cup_lines(jsonb_build_object('from_outlet', a, 'cups', jsonb_build_array(jsonb_build_object('product_id', prod, 'fresh', 2, 'frozen', 1))));
  select id into cooked from ingredients where cooked_of = raw;
  select id into frozen from ingredients where frozen_of = cooked;
  perform t.eq((select (e->>'qty')::numeric from jsonb_array_elements(r) e where (e->>'ingredient_id')::uuid = cooked), need * 2, 'ly tươi: gam sẵn dùng vào đồ đã nấu');
  perform t.eq((select (e->>'qty')::numeric from jsonb_array_elements(r) e where (e->>'ingredient_id')::uuid = frozen), need, 'ly cấp đông: vào đồ cấp đông');
  perform t.throws(format($q$select fn_transfer_cup_lines(%L)$q$, jsonb_build_object('from_outlet', a, 'cups', jsonb_build_array(jsonb_build_object('product_id', prod, 'fresh', -1)))::text), 'số ly âm thì báo lỗi', 'âm');
  perform t.logout();

  -- Trạng thái cân theo Tùng 16/12, 17/12: đậu phộng chỉ gốc, điều có sẵn dùng = đã ngâm
  perform t.ok((select weigh_states is null from ingredients where code = 'dau_phong' and org_id = (f->>'org')::uuid limit 1), 'đậu phộng chỉ cân gốc');
  perform t.ok((select 'san' = any (weigh_states) and ready_label = 'đã ngâm' from ingredients where code = 'dieu' and org_id = (f->>'org')::uuid limit 1), 'hạt điều: sẵn dùng là đã ngâm');
end $$;
rollback;
