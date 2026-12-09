-- Kế hoạch giao được chốt (0103): lưu số ly, tính cần giao và cần nấu, Mẻ nấu theo kế hoạch, chia hàng theo kế hoạch, chốt mới thay kế hoạch cũ
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; k uuid; prod uuid; raw uuid; need numeric; cooked uuid;
  r jsonb; pl jsonb; row1 jsonb; pid uuid; n int;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử chốt', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (st, k, 'staff', 'active');
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = (f->>'org')::uuid and model <> 'KITCHEN';

  perform t.login(st);
  perform t.ok(fn_cook_batches(k)->'plan' = 'null'::jsonb, 'chưa chốt thì Mẻ nấu chưa có kế hoạch');
  perform t.throws(format($q$select fn_lock_delivery_plan('{"kitchen_id":"%s","cups":[]}')$q$, k), 'kế hoạch phải có món', 'chưa có món');
  perform t.throws(format($q$select fn_lock_delivery_plan('{"kitchen_id":"%s","cups":[{"outlet_id":"%s","product_id":"%s","cups":9}]}')$q$, a, a, prod), 'chi nhánh không chốt kế hoạch', 'bếp chính');

  -- Chốt 9 ly một món: cần giao 9 × lượng một ly; bếp chưa có đồ đã nấu nên cần nấu bằng cần giao
  r := fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'client_id', gen_random_uuid(), 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 9))));
  pid := (r->>'id')::uuid;
  select id into cooked from ingredients where cooked_of = raw;
  pl := fn_cook_batches(k)->'plan';
  perform t.eq((pl->>'id')::uuid, pid, 'Mẻ nấu thấy kế hoạch vừa chốt');
  perform t.eq((pl->>'cups')::int, 9, 'kế hoạch 9 ly');
  select e into row1 from jsonb_array_elements(pl->'rows') e where (e->>'raw_id')::uuid = raw;
  perform t.eq((row1->>'need_qty')::numeric, round(need * 9), 'cần nấu = 9 ly × lượng một ly');
  perform t.eq((row1->>'cooked_done')::numeric, 0::numeric, 'chưa nấu gì');
  perform t.eq((pl->'outlets'->0->'lines'->0->>'qty')::numeric, round(need * 9), 'cần giao cho chi nhánh theo kế hoạch');
  perform t.ok(pl->'outlets'->0->'transfer' = 'null'::jsonb, 'chưa lập phiếu giao');

  -- Ghi mẻ: tự gắn vào kế hoạch; đang nấu rồi xong
  r := fn_post_cook_batch(jsonb_build_object('outlet_id', k, 'ingredient_id', raw, 'raw_qty', 300));
  perform t.eq((select plan_id from cook_batches where id = (r->>'id')::uuid), pid, 'mẻ nấu tự gắn với kế hoạch đang chạy');
  select e into row1 from jsonb_array_elements(fn_cook_batches(k)->'plan'->'rows') e where (e->>'raw_id')::uuid = raw;
  perform t.eq((row1->'cooking'->>'raw_qty')::numeric, 300::numeric, 'kế hoạch thấy mẻ đang nấu');
  perform fn_finish_cook_batch(jsonb_build_object('batch_id', r->>'id', 'cooked_qty', 320));
  select e into row1 from jsonb_array_elements(fn_cook_batches(k)->'plan'->'rows') e where (e->>'raw_id')::uuid = raw;
  perform t.eq((row1->>'cooked_done')::numeric, 320::numeric, 'kế hoạch cộng số đã nấu xong');
  perform t.ok(row1->'cooking' = 'null'::jsonb, 'không còn mẻ đang nấu');

  -- Lập phiếu giao cho chi nhánh: kế hoạch thấy phiếu
  perform t.throws(format($q$select fn_share_plan('{"plan_id":"%s","lines":[]}')$q$, pid), 'chia hàng phải có dòng', 'Chưa có dòng');
  r := fn_share_plan(jsonb_build_object('plan_id', pid, 'lines', jsonb_build_array(jsonb_build_object('outlet_id', a, 'ingredient_id', cooked, 'qty', 320))));
  perform t.eq(jsonb_array_length(r->'transfers'), 1, 'chia hàng: mỗi chi nhánh một phiếu');
  perform t.eq((fn_cook_batches(k)->'plan'->'outlets'->0->'transfer'->>'id')::uuid, (r->'transfers'->0->>'id')::uuid, 'kế hoạch thấy phiếu giao đã lập');
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = k and ingredient_id = cooked), 0::numeric, 'chia hàng: kho bếp trừ đúng số đã cân');
  perform t.ok((select cooked_on = vn_today() from stock_transfer_lines where transfer_id = (r->'transfers'->0->>'id')::uuid), 'phiếu giao kèm ngày nấu của mẻ');
  perform t.throws(format($q$select fn_share_plan(%L)$q$, jsonb_build_object('plan_id', pid, 'lines', jsonb_build_array(jsonb_build_object('outlet_id', a, 'ingredient_id', cooked, 'qty', 5)))::text), 'không lập hai phiếu cho một chi nhánh trong một kế hoạch', 'đã có phiếu giao');

  -- Chốt lại: kế hoạch cũ thành đã thay; bếp còn 0 đã nấu, chi nhánh chưa nhận nên vẫn tính theo sổ chi nhánh
  r := fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 2))));
  perform t.eq((select status from delivery_plans where id = pid), 'replaced', 'chốt mới thì kế hoạch cũ được thay');
  select count(*) into n from delivery_plans where kitchen_id = k and status = 'active';
  perform t.eq(n, 1, 'mỗi bếp chỉ một kế hoạch đang chạy');
  perform t.eq((fn_cook_batches(k)->'plan'->>'cups')::int, 2, 'Mẻ nấu theo kế hoạch mới');

  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_lock_delivery_plan('{"kitchen_id":"%s","cups":[]}')$q$, k), 'người lạ không chốt kế hoạch', 'không có quyền');
  perform t.logout();
end $$;
rollback;
