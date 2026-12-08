-- 0101 · Kế hoạch giao của bếp (thiết kế BC02, BC03)
-- Nguồn: biên bản 08/12/2026 mục 2 (Tùng và Hà): mức giao ban đầu mỗi món 3 ly một ngày, bếp giao 3 ngày một lần, tức 9 ly một món, sửa được;
--   bếp ghi số ly cho từng chi nhánh, app cộng ra lượng phải nấu rồi chia. Mục 18 (Tùng 14:57): kế hoạch hiện mỗi món còn bao nhiêu ở chi nhánh;
--   hạt gốc lấy theo tỷ lệ 1:1, tỷ lệ thật bổ sung sau.
-- Kế hoạch chỉ là phép tính để bếp biết nấu và giao bao nhiêu, không lưu, không đụng sổ kho. Từ kế hoạch bếp bấm lập phiếu giao (0095) đã điền sẵn số.

alter table public.org_kitchen_settings add column if not exists plan_cups_per_day integer not null default 3 check (plan_cups_per_day >= 0);
alter table public.org_kitchen_settings add column if not exists plan_days integer not null default 3 check (plan_days >= 1);

-- Dữ liệu cho màn Kế hoạch giao: các chi nhánh dùng bếp, món đang bán và công thức phần do bếp nấu, tồn đã nấu ở chi nhánh và ở bếp.
-- Mở màn này là bếp bắt đầu thao tác, nên mặt hàng đã nấu của các nguyên liệu trong công thức được tạo luôn nếu chưa có (Tùng 08/12 18:19).
create or replace function public.fn_delivery_plan(p_kitchen uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k outlets; v_today date := public.vn_today(); v_cups int; v_days int;
begin
  if auth.uid() is null or not public.can_access_outlet(p_kitchen) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into k from outlets where id = p_kitchen;
  if k.model <> 'KITCHEN' then raise exception 'Kế hoạch giao chỉ lập ở bếp chính. Chọn cơ sở bếp rồi mở lại.'; end if;
  select coalesce(max(plan_cups_per_day), 3), coalesce(max(plan_days), 3) into v_cups, v_days from org_kitchen_settings where org_id = k.org_id;
  perform public._cooked_item(raw.id)
     from ingredients raw
    where raw.org_id = k.org_id and raw.cooked_at_kitchen and raw.cooked_of is null and raw.status = 'active'
      and exists (select 1 from outlets o join outlet_menu om on om.outlet_id = o.id and om.enabled
                    join recipe_items ri on ri.recipe_id = public.current_recipe(om.product_id, v_today)
                   where o.org_id = k.org_id and o.sells_cooked and ri.ingredient_id = raw.id);
  return jsonb_build_object(
    'cups_per_day', v_cups, 'days', v_days,
    'ingredients', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', c.id, 'raw_id', raw.id, 'name', raw.name, 'unit', c.unit,
        'kitchen_cooked', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = c.id), 0),
        'kitchen_raw', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = raw.id), 0)) order by raw.sort_order, raw.name)
      from ingredients c join ingredients raw on raw.id = c.cooked_of where c.org_id = k.org_id and raw.cooked_at_kitchen), '[]'::jsonb),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
        'stock', coalesce((select jsonb_object_agg(c.id, s.q) from ingredients c
                    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = o.id and m.ingredient_id = c.id) s
                   where c.org_id = k.org_id and c.cooked_of is not null), '{}'::jsonb),
        'products', coalesce((select jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.short_name,
              'sold_recent', coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
                                        where od.outlet_id = o.id and od.status = 'active' and od.business_date >= v_today - v_days and ol.product_id = p.id), 0),
              'items', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', c.id, 'qty', ri.qty))
                          from recipe_items ri join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
                          join ingredients c on c.cooked_of = raw.id
                         where ri.recipe_id = public.current_recipe(p.id, v_today)), '[]'::jsonb)) order by om.sort_order, p.short_name)
            from outlet_menu om join products p on p.id = om.product_id
           where om.outlet_id = o.id and om.enabled
             and exists (select 1 from recipe_items ri join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
                          where ri.recipe_id = public.current_recipe(p.id, v_today))), '[]'::jsonb)) order by o.name)
      from outlets o where o.org_id = k.org_id and o.sells_cooked), '[]'::jsonb));
end $$;
revoke all on function public.fn_delivery_plan(uuid) from public, anon;
grant execute on function public.fn_delivery_plan(uuid) to authenticated;
