-- Nước đường (0120): ghi theo ml nấu ra, trừ nguyên liệu theo tỷ lệ công thức; hoàn tác có lý do; kế hoạch giao syrup hoặc nguyên liệu
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; r jsonb; bid uuid; k uuid; prod uuid; v jsonb;
begin
  perform t.login(st);
  perform t.throws(format($q$select fn_post_syrup('{"outlet_id":"%s","ml":0}')$q$, a), 'ml phải lớn hơn 0', 'lớn hơn 0');
  r := fn_post_syrup(jsonb_build_object('outlet_id', a, 'ml', 625, 'client_id', gen_random_uuid()));
  bid := (r->>'id')::uuid;
  perform t.eq(t.stock(a, 'syrup'), 625::numeric, 'cộng 625 ml syrup');
  perform t.eq(t.stock(a, 'thot_not'), -400::numeric, '625 ml: trừ 400 g đường thốt nốt (800 g cho 1.250 ml)');
  perform t.eq(t.stock(a, 'nhai'), -2.5::numeric, '625 ml: trừ 2,5 g hoa nhài');
  perform t.eq(jsonb_array_length(fn_syrup_batches(a)->'batches'), 1, 'danh sách có 1 mẻ');
  perform t.throws(format($q$select fn_reverse_syrup('{"id":"%s"}')$q$, bid), 'hoàn tác cần lý do', 'lý do');
  perform fn_reverse_syrup(jsonb_build_object('id', bid, 'reason', 'ghi nhầm'));
  perform t.eq(t.stock(a, 'syrup'), 0::numeric, 'hoàn tác: syrup về 0');
  perform t.eq(t.stock(a, 'thot_not'), 0::numeric, 'hoàn tác: đường về 0');
  perform t.logout();

  -- Kế hoạch: chi nhánh A giao nguyên liệu 1.250 ml
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử nước đường', 'KITCHEN');
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = (f->>'org')::uuid and model <> 'KITCHEN';
  v := fn_delivery_plan(k);
  perform t.eq((v->'syrup'->>'output_qty')::numeric, 1250::numeric, 'kế hoạch có công thức nước đường');
  select (x->>'product_id')::uuid into prod from jsonb_array_elements(v->'outlets'->0->'products') x limit 1;
  perform fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'client_id', gen_random_uuid(),
    'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 1)),
    'syrup', jsonb_build_array(jsonb_build_object('outlet_id', a, 'ml', 1250, 'mode', 'raw'))));
  perform t.eq((select l.qty from delivery_plan_lines l join delivery_plans dp on dp.id = l.plan_id join ingredients i on i.id = l.ingredient_id
                 where dp.kitchen_id = k and dp.status = 'active' and i.code = 'thot_not'), 800::numeric, 'giao nguyên liệu: 800 g đường thốt nốt');
  perform fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'client_id', gen_random_uuid(),
    'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', prod, 'cups', 1)),
    'syrup', jsonb_build_array(jsonb_build_object('outlet_id', a, 'ml', 900, 'mode', 'syrup'))));
  perform t.eq((select l.qty from delivery_plan_lines l join delivery_plans dp on dp.id = l.plan_id join ingredients i on i.id = l.ingredient_id
                 where dp.kitchen_id = k and dp.status = 'active' and i.code = 'syrup'), 900::numeric, 'giao syrup đã nấu: 900 ml');
end $$;
rollback;
