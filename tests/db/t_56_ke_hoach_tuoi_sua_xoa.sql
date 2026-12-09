-- 0132: kế hoạch có nguyên liệu tươi (bếp chọn giao hoặc không), sửa kế hoạch giữ mẻ nấu và phiếu giao, xóa kế hoạch chặn khi đã có phiếu giao
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; k uuid; prod uuid; raw uuid; fresh uuid; cooked uuid;
  r jsonb; p1 uuid; p2 uuid; p3 uuid; b jsonb;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử tươi', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (st, k, 'staff', 'active');
  select id into fresh from ingredients where code = 'thanh_long' and org_id = (f->>'org')::uuid;
  select r2.product_id into prod
    from recipe_items ri join recipes r2 on r2.id = ri.recipe_id
   where ri.ingredient_id = fresh and ri.recipe_id = current_recipe(r2.product_id, vn_today()) limit 1;
  select ri.ingredient_id into raw from recipe_items ri join ingredients i on i.id = ri.ingredient_id
   where ri.recipe_id = current_recipe(prod, vn_today()) and i.grp = 'main' and i.id <> fresh order by i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid and grp = 'main';
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = (f->>'org')::uuid and model <> 'KITCHEN';
  insert into outlet_menu (outlet_id, product_id, enabled) values (a, prod, true) on conflict (outlet_id, product_id) do update set enabled = true;

  perform t.login(st);
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_delivery_plan(k)->'extras') e where (e->>'ingredient_id')::uuid = fresh and (e->>'fresh')::boolean),
    'kế hoạch có thanh long trong phần nguyên liệu tươi');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_delivery_plan(k)->'extras') e join ingredients i on i.id = (e->>'ingredient_id')::uuid where i.name = 'Đá'),
    'không tính Đá');

  r := fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'client_id', gen_random_uuid(),
        'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 9))));
  p1 := (r->>'id')::uuid;
  perform t.ok(exists (select 1 from delivery_plan_lines where plan_id = p1 and outlet_id = a and ingredient_id = fresh), 'mặc định bếp giao thanh long');

  -- Mẻ nấu gắn kế hoạch 1, rồi sửa kế hoạch và bỏ giao thanh long
  select id into cooked from ingredients where cooked_of = raw;
  r := fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', raw, 'raw_qty', 100, 'cooked_qty', 100));
  r := fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'client_id', gen_random_uuid(), 'edit_of', p1,
        'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 6)),
        'skip', jsonb_build_array(jsonb_build_object('outlet_id', a, 'ingredient_id', fresh))));
  p2 := (r->>'id')::uuid;
  perform t.ok(not exists (select 1 from delivery_plan_lines where plan_id = p2 and ingredient_id = fresh), 'bỏ giao thì chi nhánh tự dùng hàng có sẵn');
  perform t.ok((select edit_of from delivery_plans where id = p2) = p1, 'kế hoạch mới ghi là sửa từ kế hoạch cũ');
  perform t.ok((select status from delivery_plans where id = p1) = 'replaced', 'kế hoạch cũ thành đã thay');
  perform t.eq((select count(*) from cook_batches where plan_id = p2)::int, 1, 'mẻ nấu chuyển sang kế hoạch đã sửa');

  -- Xóa: phải có lý do; đã có phiếu giao thì chặn; hủy phiếu rồi xóa được
  perform t.throws(format('select fn_delete_delivery_plan(%L, %L)', p2, ' '), 'xóa phải có lý do', 'lý do');
  r := fn_share_plan(jsonb_build_object('plan_id', p2, 'lines', jsonb_build_array(jsonb_build_object('outlet_id', a, 'ingredient_id', cooked, 'qty', 50))));
  perform t.throws(format('select fn_delete_delivery_plan(%L, %L)', p2, 'chốt nhầm'), 'đã có phiếu giao thì chặn xóa', 'phiếu giao');
  perform fn_cancel_transfer(jsonb_build_object('transfer_id', r->'transfers'->0->>'id', 'note', 'chốt nhầm'));
  perform fn_delete_delivery_plan(p2, 'chốt nhầm');
  perform t.ok((select status from delivery_plans where id = p2) = 'deleted', 'kế hoạch đã xóa');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_delivery_plans(k)) e where (e->>'id')::uuid = p2), 'lịch sử không còn kế hoạch đã xóa');
  perform t.eq((select count(*) from cook_batches where plan_id = p2 and status = 'active')::int, 1, 'mẻ nấu vẫn giữ');
  -- 0133: chốt kế hoạch mới sau khi xóa thì mẻ nấu của kế hoạch đã xóa gắn sang kế hoạch mới
  r := fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'client_id', gen_random_uuid(),
        'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 9))));
  p3 := (r->>'id')::uuid;
  perform t.eq((select count(*) from cook_batches where plan_id = p3 and status = 'active')::int, 1, 'mẻ nấu của kế hoạch đã xóa sang kế hoạch mới');
end $$;
rollback;
