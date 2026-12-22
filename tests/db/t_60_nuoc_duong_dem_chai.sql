-- 0138 → 0192: nước đường không còn là dòng ở bước cân cuối ngày (Tùng 22/12 14:54); app cũ vẫn gửi dòng này thì máy chủ bỏ qua, không lỗi, không chỉnh sổ
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); sy uuid; c jsonb;
begin
  update outlets set sells_cooked = true where id = a;
  select id into sy from ingredients where code = 'syrup' and org_id = (f->>'org')::uuid;
  perform t.login((f->>'staff')::uuid);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 1))));
  perform t.ok(t.stock(a, 'syrup') < 0, 'bán có trừ syrup');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_day_end_weigh_items(a, vn_today())) x where (x->>'ingredient_id')::uuid = sy), 'cuối ngày không đếm nước đường');
  c := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'business_date', vn_today(),
        'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'left_qty', 1, 'waste_qty', 0)),
        'weighs', t.weigh_rest(a, jsonb_build_array(jsonb_build_object('ingredient_id', sy, 'gross', 400, 'tare', 0)))));
  perform t.ok(not exists (select 1 from jsonb_array_elements(c) x where (x->>'ingredient_id')::uuid = sy), 'app cũ gửi số nước đường: bỏ qua');
end $$;
rollback;
