-- 0100 · Mốc "sắp hết" ở màn Bán: còn 1 ly mới gọi là sắp hết
-- Nguồn: Tùng 08/12/2026 19:41: "Còn 1 ly thì mới gọi là sắp hết nhé" (thay mốc 3 ly em tự chọn ở 0098).

alter table public.org_kitchen_settings alter column low_cups set default 1;
insert into public.org_kitchen_settings (org_id) select id from public.orgs on conflict (org_id) do nothing;
update public.org_kitchen_settings set low_cups = 1, updated_at = now() where low_cups <> 1;

create or replace function public.fn_sale_availability(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o outlets; v_today date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into o from outlets where id = p_outlet;
  if not o.sells_cooked then return jsonb_build_object('enabled', false); end if;
  return jsonb_build_object(
    'enabled', true,
    'low_cups', coalesce((select low_cups from org_kitchen_settings where org_id = o.org_id), 1),
    'pending', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'from_name', fo.name, 'created_at', t.created_at,
                 'lines', (select count(*) from stock_transfer_lines l where l.transfer_id = t.id)) order by t.created_at)
               from stock_transfers t join outlets fo on fo.id = t.from_outlet
               where t.to_outlet = p_outlet and public._transfer_state(t.id) = 'sent'), '[]'::jsonb),
    'pending_acked', exists (select 1 from stock_out_sales where outlet_id = p_outlet and business_date = v_today and kind = 'not_received'),
    'asked', coalesce((select jsonb_agg(distinct ingredient_id) from stock_out_sales
               where outlet_id = p_outlet and business_date = v_today and kind = 'out_of_stock' and ingredient_id is not null), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('product_id', q.product_id, 'cups', q.cups, 'ingredient_id', q.ingredient_id,
                 'name', q.name, 'need', q.need, 'on_hand', q.on_hand)) from (
        select distinct on (om.product_id) om.product_id, floor(greatest(st.q, 0) / ri.qty)::int as cups, c.id as ingredient_id, raw.name, ri.qty as need, st.q as on_hand
          from outlet_menu om
          join recipe_items ri on ri.recipe_id = public.current_recipe(om.product_id, v_today)
          join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
          join ingredients c on c.cooked_of = raw.id
          cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id) st
         where om.outlet_id = p_outlet and om.enabled
           and exists (select 1 from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id and m.reason = 'transfer_in')
         order by om.product_id, floor(greatest(st.q, 0) / ri.qty), raw.name) q), '[]'::jsonb));
end $$;
