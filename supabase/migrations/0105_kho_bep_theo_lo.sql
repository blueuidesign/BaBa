-- 0105 · Kho bếp theo lô, trang chủ bếp đủ dòng, lịch sử kế hoạch (thiết kế BC11, BC01, BC02)
-- Nguồn: biên bản 08/12/2026 mục 10 (đồ đã nấu đi kèm ngày nấu; đồ cấp đông để được cả tháng). Thiết kế BC11: kho bếp 4 nhóm
--   Gốc, Đã nấu, Cấp đông, Vật tư; đồ đã nấu hiện theo từng lô có ngày nấu; hàng đang giao đứng riêng một dòng để không bị coi là mất.
--   BC01: dòng "Chi nhánh đã ghi cuối ngày", thẻ Kho bếp có Đồ đã nấu còn hạn, Đồ cấp đông. BC02: nút "Lịch sử" kế hoạch.
-- Chỉ đọc, không đổi sổ kho.
-- Cách chia lô: sổ của một mặt hàng là một con số; lô là các lần hàng vào (mẻ nấu xong, nhận hàng). Hàng ra lấy lô cũ trước,
--   nên số còn lại thuộc về các lô mới nhất: đi từ lô mới về lô cũ, mỗi lô nhận phần còn lại cho tới khi hết số trên sổ.

-- Các lô còn trong kho của một mặt hàng ở một cơ sở: ngày vào kho (ngày nấu hoặc ngày cấp đông), hạn bán, số còn
create or replace function public._stock_lots(p_outlet uuid, p_item uuid)
returns table (lot_date date, expires_at date, qty numeric)
language sql stable security definer set search_path = public as $$
  with bal as (select coalesce(sum(qty_delta), 0) as b from stock_movements where outlet_id = p_outlet and ingredient_id = p_item),
  ins as (
    select m.business_date as lot_date, max(m.expires_at) as expires_at, sum(m.qty_delta) as q
      from stock_movements m
     where m.outlet_id = p_outlet and m.ingredient_id = p_item and m.qty_delta > 0 and m.reason in ('batch_in', 'transfer_in', 'purchase')
     group by m.business_date),
  ord as (select i.*, coalesce(sum(i.q) over (order by i.lot_date desc rows between unbounded preceding and 1 preceding), 0) as before from ins i)
  select o.lot_date, o.expires_at, least(o.q, greatest(0, (select b from bal) - o.before))
    from ord o
   where (select b from bal) - o.before > 0
   order by o.lot_date desc
$$;
revoke all on function public._stock_lots(uuid, uuid) from public, anon, authenticated;

-- Kho bếp (BC11) và số tóm tắt cho Trang chủ bếp (BC01)
create or replace function public.fn_kitchen_stock(p_kitchen uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k outlets; v_today date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(p_kitchen) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into k from outlets where id = p_kitchen;
  return jsonb_build_object(
    'today', v_today,
    -- Đồ đã nấu: theo lô ngày nấu, có hạn bán
    'cooked', coalesce((select jsonb_agg(x order by x->>'sort', x->>'name') from (
        select jsonb_build_object('ingredient_id', c.id, 'name', raw.name, 'unit', c.unit, 'sort', lpad(c.sort_order::text, 6, '0'),
          'qty', coalesce((select sum(qty_delta) from stock_movements where outlet_id = p_kitchen and ingredient_id = c.id), 0),
          'lots', coalesce((select jsonb_agg(jsonb_build_object('date', l.lot_date, 'expires', l.expires_at, 'qty', l.qty) order by l.lot_date desc) from public._stock_lots(p_kitchen, c.id) l), '[]'::jsonb)) as x
          from ingredients c join ingredients raw on raw.id = c.cooked_of
         where c.org_id = k.org_id and exists (select 1 from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = c.id)) s), '[]'::jsonb),
    -- Đồ cấp đông: theo lô ngày cấp đông (ngày bếp nhận hàng trả về)
    'frozen', coalesce((select jsonb_agg(x order by x->>'name') from (
        select jsonb_build_object('ingredient_id', f.id, 'name', raw.name, 'unit', f.unit,
          'qty', coalesce((select sum(qty_delta) from stock_movements where outlet_id = p_kitchen and ingredient_id = f.id), 0),
          'lots', coalesce((select jsonb_agg(jsonb_build_object('date', l.lot_date, 'qty', l.qty) order by l.lot_date desc) from public._stock_lots(p_kitchen, f.id) l), '[]'::jsonb)) as x
          from ingredients f join ingredients c on c.id = f.frozen_of join ingredients raw on raw.id = c.cooked_of
         where f.org_id = k.org_id and exists (select 1 from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = f.id)) s), '[]'::jsonb),
    -- Hàng đã rời bếp, nơi nhận chưa xác nhận
    'in_transit', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'to_name', o.name,
          'grams', (select coalesce(sum(l.qty), 0) from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id where l.transfer_id = t.id and i.unit = 'g'),
          'lines', (select count(*) from stock_transfer_lines l where l.transfer_id = t.id)) order by t.created_at)
        from stock_transfers t join outlets o on o.id = t.to_outlet
       where t.from_outlet = p_kitchen and public._transfer_state(t.id) = 'sent'), '[]'::jsonb),
    -- Chi nhánh dùng bếp đã ghi cuối ngày hôm nay chưa (BC01)
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
          'ended_at', (select min(d.created_at) from day_ends d where d.outlet_id = o.id and d.business_date = v_today and d.status = 'active')) order by o.name)
        from outlets o where o.org_id = k.org_id and o.sells_cooked), '[]'::jsonb));
end $$;
revoke all on function public.fn_kitchen_stock(uuid) from public, anon;
grant execute on function public.fn_kitchen_stock(uuid) to authenticated;

-- Lịch sử kế hoạch giao của một bếp (BC02 "Lịch sử"): 60 ngày gần nhất
create or replace function public.fn_delivery_plans(p_kitchen uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_kitchen) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'status', p.status, 'created_at', p.created_at, 'by', public._person_label(p.created_by),
      'date', (p.created_at at time zone 'Asia/Ho_Chi_Minh')::date,
      'cups', (select coalesce(sum(cups), 0) from delivery_plan_cups where plan_id = p.id),
      'outlets', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'cups', c.cups) order by o.name)
                  from (select outlet_id, sum(cups) as cups from delivery_plan_cups where plan_id = p.id group by outlet_id) c join outlets o on o.id = c.outlet_id), '[]'::jsonb),
      'cook_g', (select coalesce(sum(need_qty), 0) from delivery_plan_cook where plan_id = p.id),
      'cooked_g', (select coalesce(sum(cooked_qty), 0) from cook_batches where plan_id = p.id and status = 'active'),
      'transfers', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'to_name', o.name, 'state', public._transfer_state(t.id)) order by t.created_at)
                  from stock_transfers t join outlets o on o.id = t.to_outlet where t.plan_id = p.id), '[]'::jsonb)) order by p.created_at desc)
    from delivery_plans p where p.kitchen_id = p_kitchen and p.created_at >= now() - interval '60 days'), '[]'::jsonb);
end $$;
revoke all on function public.fn_delivery_plans(uuid) from public, anon;
grant execute on function public.fn_delivery_plans(uuid) to authenticated;
