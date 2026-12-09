-- Card xanh theo vị, card trắng (0119): chai trừ card xanh đúng vị, Buffet và ly trừ card trắng
begin;
do $$
declare cx uuid; ct uuid; p uuid; bf uuid; n numeric;
begin
  p := t.product('tp_md'); bf := t.product('buffet');
  select id into cx from ingredients where card_for_product = p;
  select id into ct from ingredients where code = 'card_trang';
  perform t.ok(cx is not null, 'Mầm Đỏ Hồng Hào có card xanh riêng');
  perform t.ok(ct is not null, 'có card trắng');
  perform t.eq((select qty from _parts_stock_need(p, current_recipe(p, vn_today()), 'chai', 'normal', 2) where ingredient_id = cx), 2::numeric, '2 chai: trừ 2 card xanh đúng vị');
  perform t.ok(not exists (select 1 from _parts_stock_need(p, current_recipe(p, vn_today()), 'chai', 'normal', 2) where ingredient_id = ct), 'chai không trừ card trắng');
  perform t.eq((select qty from _parts_stock_need(p, current_recipe(p, vn_today()), 'coc', 'normal', 3) where ingredient_id = ct), 3::numeric, '3 ly: trừ 3 card trắng');
  perform t.ok(not exists (select 1 from _parts_stock_need(p, current_recipe(p, vn_today()), 'coc', 'normal', 3) where ingredient_id = cx), 'ly không trừ card xanh');
  perform t.eq((select sum(qty) from _parts_stock_need(bf, null, 'chai', 'normal', 1) where ingredient_id = ct), 1::numeric, 'chai Buffet trừ card trắng');
  perform t.ok(not exists (select 1 from _parts_stock_need(p, current_recipe(p, vn_today()), 'chai', 'normal', 1) n join ingredients i on i.id = n.ingredient_id where i.code = 'card'), 'không còn trừ card cũ');
end $$;
rollback;
