-- 0138: nước đường là một dòng ở bước cân cuối ngày của chi nhánh dùng bếp; lẽ ra còn trừ phần syrup nằm trong chai tồn
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); sy uuid; c jsonb;
begin
  update outlets set sells_cooked = true where id = a;
  select id into sy from ingredients where code = 'syrup' and org_id = (f->>'org')::uuid;
  perform t.login((f->>'staff')::uuid);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 1))));
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_day_end_weigh_items(a, vn_today())) x where (x->>'ingredient_id')::uuid = sy), 'chi nhánh dùng bếp phải đếm nước đường');
  c := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'business_date', vn_today(),
        'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'left_qty', 1, 'waste_qty', 0)),
        'weighs', t.weigh_rest(a, jsonb_build_array(jsonb_build_object('ingredient_id', sy, 'gross', 400, 'tare', 0)))));
  perform t.eq((select (x->>'expected_qty')::numeric from jsonb_array_elements(c) x where (x->>'ingredient_id')::uuid = sy), t.stock(a, 'syrup') - 30, 'lẽ ra còn = sổ − syrup trong chai tồn');
  perform t.eq((select (x->>'net_qty')::numeric from jsonb_array_elements(c) x where (x->>'ingredient_id')::uuid = sy), 400::numeric, 'số đếm (ml) app gửi lên');
  update outlets set sells_cooked = false where id = a;
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_day_end_weigh_items(a, vn_today())) x where (x->>'ingredient_id')::uuid = sy), 'chi nhánh không dùng bếp thì không đếm');
end $$;
rollback;
