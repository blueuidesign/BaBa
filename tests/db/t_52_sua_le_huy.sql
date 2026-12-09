-- 0126: sữa lẻ hủy trừ nguyên liệu theo tỷ lệ với một chai 330 ml (Tùng 09/12 17:57); đổ thêm không trừ; hoàn tác thì đảo
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); tmc uuid := t.product('tmc');
  yday date := vn_today() - 1; ing uuid; per numeric; before numeric; r jsonb; icode text;
begin
  perform t.login((f->>'owner')::uuid);
  select ri.ingredient_id, ri.qty, i.code into ing, per, icode from recipe_items ri join ingredients i on i.id = ri.ingredient_id
   where ri.recipe_id = current_recipe(tmc, vn_today()) order by ri.qty desc limit 1;
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', yday, 'cash_counted_vnd', 0,
    'lines', '[]'::jsonb, 'leftovers', jsonb_build_array(jsonb_build_object('product_id', md, 'ml', 120), jsonb_build_object('product_id', tmc, 'ml', 165))));
  before := t.stock(a, icode);
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 0, 'lines', '[]'::jsonb,
    'leftover_uses', jsonb_build_array(jsonb_build_object('product_id', md, 'action', 'topup'), jsonb_build_object('product_id', tmc, 'action', 'discard'))));
  perform t.eq(round(t.stock(a, icode), 3), round(before - per * 165 / 330.0, 3), 'hủy 165 ml = nửa chai: trừ nửa công thức một chai');
  perform t.ok(not exists (select 1 from stock_movements m join ingredients i on i.id = m.ingredient_id
                            where m.ref_id = (r->>'id')::uuid and i.grp = 'packaging'), 'không trừ chai, tem, card');
  perform fn_reverse_day_end((r->>'id')::uuid);
  perform t.eq(round(t.stock(a, icode), 3), round(before, 3), 'hoàn tác bản cuối ngày thì cộng lại');
end $$;
rollback;
