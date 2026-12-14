-- 0176: Mè đen 17.000 đ, 30 g mè đen từ 14/12/2026; trước đó giữ 15.000 đ, 28 g
begin;
do $$
declare p uuid := t.product('mden'); a uuid := (select id from outlets where name = 'Phan Văn Hớn' limit 1);
begin
  perform t.ok(p is not null, 'có món Mè đen');
  perform t.eq((select price_vnd from product_prices where product_id = p and valid_from <= date '2026-12-14' and (valid_to is null or valid_to > date '2026-12-14')), 17000, 'giá từ 14/12 là 17.000');
  perform t.eq((select price_vnd from product_prices where product_id = p and valid_from <= date '2026-12-13' and (valid_to is null or valid_to > date '2026-12-13')), 15000, 'giá ngày 13/12 giữ 15.000');
  perform t.eq((select ri.qty from recipe_items ri join ingredients i on i.id = ri.ingredient_id and i.code = 'me' where ri.recipe_id = current_recipe(p, date '2026-12-14')), 30.000::numeric(12,3), 'công thức từ 14/12: 30 g mè đen');
  perform t.eq((select count(*)::int from recipe_items where recipe_id = current_recipe(p, date '2026-12-14')), 1, 'công thức chỉ có mè đen');
  perform t.eq((select ri.qty from recipe_items ri where ri.recipe_id = current_recipe(p, date '2026-12-13')), 28.000::numeric(12,3), 'công thức ngày 13/12 giữ 28 g');
  if a is not null then
    perform t.eq(current_price(a, p, date '2026-12-14'), 17000, 'Phan Văn Hớn bán 17.000');
  end if;
end $$;
rollback;
