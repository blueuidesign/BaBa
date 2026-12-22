-- Một loại card (0194, thay card xanh, card trắng của 0119): chai, ly, Buffet đều trừ 1 Card mới và 0,6 m dây gai
begin;
do $$
declare p uuid := t.product('tp_md'); bf uuid := t.product('buffet'); c text; r record;
begin
  foreach c in array array['chai', 'coc'] loop
    for r in select i.code, i.unit, n.qty from _parts_stock_need(p, current_recipe(p, vn_today()), c, 'normal', 3) n join ingredients i on i.id = n.ingredient_id
              where i.code like 'card%' or i.code like 'day_gai%' or i.card_for_product is not null loop
      perform t.ok(r.code in ('card_moi', 'day_gai_m'), c || ': không trừ card cũ, dây cũ, gặp ' || r.code);
      perform t.eq(r.qty, case r.code when 'card_moi' then 3 else 1.8 end, c || ': 3 phần trừ ' || r.code);
    end loop;
  end loop;
  perform t.eq((select count(*)::int from _parts_stock_need(bf, null, 'chai', 'normal', 1) n join ingredients i on i.id = n.ingredient_id where i.code in ('card_moi', 'day_gai_m')), 2, 'chai Buffet cũng trừ card và dây');
  perform t.eq((select unit from ingredients where code = 'day_gai_m'), 'm', 'dây gai tính theo mét');
end $$;
rollback;
