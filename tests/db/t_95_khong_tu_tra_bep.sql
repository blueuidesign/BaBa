-- 0195 (Tùng 22/12/2026 21:39): ghi cuối ngày không tự trả hàng quá hạn về bếp, hàng ở lại chi nhánh đúng số cân
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid;
  k uuid; raw uuid; cooked uuid; r jsonb; items jsonb;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử không tự trả', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (st, k, 'staff', 'active');
  select ri.ingredient_id into raw
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = (f->>'org')::uuid and model <> 'KITCHEN';
  cooked := _cooked_item(raw);

  perform t.login(st);
  r := fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', 300, 'cooked_on', vn_today() - 5))));
  perform fn_receive_transfer(jsonb_build_object('transfer_id', r->>'id'));
  items := fn_day_end_weigh_items(a);
  perform t.ok(items->0->>'sell_until' < vn_today()::text, 'lô đã quá hạn bán');
  perform t.eq((items->0->>'returns')::boolean, false, 'màn cân không báo trả về bếp');

  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb,
         'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'gross', 100, 'tare', 0, 'reason', 'Khác'))));
  perform t.ok(not exists (select 1 from stock_transfers where day_end_id = (r->>'id')::uuid), 'lưu cuối ngày: không lập phiếu trả');
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = a and ingredient_id = cooked), 100::numeric, 'kho chi nhánh giữ đúng 100 g vừa cân');

  -- Vẫn tự lập được phiếu gửi về bếp
  r := fn_send_transfer(jsonb_build_object('from_outlet', a, 'to_outlet', k, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', 100))));
  perform t.eq((select kind from stock_transfers where id = (r->>'id')::uuid), 'return_other', 'chi nhánh vẫn lập phiếu trả bằng tay được');
  perform t.logout();
end $$;
rollback;
