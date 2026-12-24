-- 0215: lỗi tìm được ở đợt test thứ hai (Tùng 24/12 14:33). Không đổi bản ghi cũ.
-- 1. Kế hoạch giao: hàng tươi (thanh long…) lưu gam gốc cần lấy như màn kế hoạch, không lưu gam đã gọt.
-- 2. Thẻ kho: ngày kiểm theo nguyên liệu (0181) vẫn hiện là đã kiểm.

create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0215), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

-- ===== 1. Hàng tươi theo gam gốc =====
-- Kho bếp và kho chi nhánh giữ hàng tươi ở dạng gốc, công thức ghi gam đã gọt: 240 g đã gọt, tỷ lệ 0,65 thì phải giao 369 g gốc (cùng cách tính với 'extras' của fn_delivery_plan).
select pg_temp.patch('fn_lock_delivery_plan',
  'sum(c.cups * ri.qty) as need', 'sum(c.cups * case when raw.cooked_at_kitchen then ri.qty else round(ri.qty / public._yield(raw.id), 1) end) as need');

-- ===== 2. Thẻ kho =====
select pg_temp.patch('fn_stock_card',
  'where d.outlet_id = p_outlet and d.business_date = p_date and d.status = ''active'' and w.ingredient_id = p_ingredient',
  'where d.outlet_id = p_outlet and d.business_date = p_date and d.status = ''active'' and w.ingredient_id = p_ingredient
               and not exists (select 1 from day_end_weigh_parts wp where wp.day_end_id = d.id and wp.ingredient_id = w.ingredient_id)',
  E'    ''since'', case', E'    -- 0215: kiểm theo nguyên liệu, mọi dạng cộng lại\n    ''group'', (select jsonb_build_object(''id'', w.ingredient_id, ''at'', coalesce(d.weighed_at, d.created_at), ''by'', public._person_label(d.created_by), ''over'', w.over)
              from day_ends d join day_end_weighs w on w.day_end_id = d.id
             where d.outlet_id = p_outlet and d.business_date = p_date and d.status = ''active'' and not coalesce(w.estimated, false)
               and exists (select 1 from day_end_weigh_parts wp where wp.day_end_id = d.id and wp.ingredient_id = w.ingredient_id and (w.ingredient_id = p_ingredient or wp.item_id = p_ingredient))
             order by d.created_at desc limit 1),
    ''since'', case');
