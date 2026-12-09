-- 0126 · Sữa lẻ hủy trừ nguyên liệu (Tùng 09/12 17:57: "Có trừ nguyên liệu", trả lời đề xuất trừ theo tỷ lệ với một chai 330 ml:
--   hủy 80 ml thì trừ 80/330 phần nguyên liệu của một chai). Đổ thêm để bán thì không trừ thêm: chai bán ra đã trừ như mọi chai.
create or replace function public._post_day_end_leftovers(p_outlet uuid, p_date date, p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_miss text;
begin
  if exists (select 1 from jsonb_array_elements(coalesce(p->'leftovers', '[]'::jsonb)) x
              where coalesce((x->>'ml')::numeric, 0) < 0 or (x->>'ml')::numeric <> round((x->>'ml')::numeric) or coalesce((x->>'ml')::numeric, 0) > 5000) then
    raise exception 'Sữa lẻ ghi bằng số ml nguyên, từ 0 đến 5.000 ml' using errcode = 'P0001';
  end if;
  insert into day_end_leftovers (day_end_id, product_id, ml)
  select p_id, (x->>'product_id')::uuid, sum((x->>'ml')::int)
    from jsonb_array_elements(coalesce(p->'leftovers', '[]'::jsonb)) x
    join outlet_menu om on om.outlet_id = p_outlet and om.product_id = (x->>'product_id')::uuid
   where coalesce((x->>'ml')::int, 0) > 0
   group by (x->>'product_id')::uuid;

  -- Mỗi phần sữa lẻ hôm trước phải ghi là đổ thêm để bán hoặc hủy
  select string_agg(coalesce(pr.short_name, pr.name) || ' ' || lp.ml || ' ml', ', ') into v_miss
    from public._leftover_prev(p_outlet, p_date) lp join products pr on pr.id = lp.product_id
   where not exists (select 1 from jsonb_array_elements(coalesce(p->'leftover_uses', '[]'::jsonb)) u
                      where (u->>'product_id')::uuid = lp.product_id and u->>'action' in ('topup', 'discard'));
  if v_miss is not null then
    raise exception 'Còn sữa lẻ hôm trước chưa ghi: %. Ở bước Chai hủy, chọn Đã đổ thêm để bán hoặc Hủy cho từng phần.', v_miss using errcode = 'P0001';
  end if;
  insert into day_end_leftover_uses (day_end_id, from_day_end_id, product_id, ml, action)
  select p_id, lp.day_end_id, lp.product_id, lp.ml,
         (select u->>'action' from jsonb_array_elements(p->'leftover_uses') u where (u->>'product_id')::uuid = lp.product_id limit 1)
    from public._leftover_prev(p_outlet, p_date) lp;

  -- Sữa lẻ hủy trừ nguyên liệu theo tỷ lệ với một chai 330 ml (Tùng 09/12 17:57): công thức một chai × ml ÷ 330.
  -- Chỉ nguyên liệu và syrup, không trừ chai, tem, card vì chai đựng sữa lẻ không theo dõi (Tùng 08/12 13:49).
  -- Ghi như chai hủy (waste, gắn day_ends) nên hoàn tác bản cuối ngày thì đảo luôn, tiền vào Hao hụt.
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select p_outlet, public._stock_item(p_outlet, n.ingredient_id), -sum(n.qty), 'waste', 'day_ends', p_id, p_date
    from day_end_leftover_uses u
    cross join lateral (select ri.ingredient_id, ri.qty * u.ml / 330.0 as qty from recipe_items ri
                         where ri.recipe_id = public.current_recipe(u.product_id, p_date)
                        union all
                        select i.id, pd.cost_syrup_ml * u.ml / 330.0 from products pd join ingredients i on i.org_id = pd.org_id and i.code = 'syrup'
                         where pd.id = u.product_id and pd.cost_syrup_ml > 0) n
   where u.day_end_id = p_id and u.action = 'discard'
   group by public._stock_item(p_outlet, n.ingredient_id) having sum(n.qty) > 0;
end $$;
revoke all on function public._post_day_end_leftovers(uuid, date, uuid, jsonb) from public, anon, authenticated;
