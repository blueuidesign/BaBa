-- 0109 · Báo cáo ngày của bếp (BK20) và Báo cáo bếp theo kỳ (BK08). Chỉ đọc.
-- Nguồn: thiết kế BK20 ("Bếp không bán nên báo cáo nói về hàng: nhận trả về, nấu, giao, tồn, mua, hủy … bếp không bấm chốt ngày,
--   app tự gom việc đã ghi trong ngày thành báo cáo", theo Tùng 08/12 15:56), BK08 ("Đồ bếp nấu ra đã đi đâu").
-- Số tính bằng gam của mặt hàng đã nấu; tiền = gam × giá chuẩn hàng gốc (tỷ lệ tạm 1:1, Tùng 08/12 18:21).

-- Báo cáo ngày của bếp (BK20): chủ và người ở bếp xem
create or replace function public.fn_kitchen_day_report(p_kitchen uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k outlets;
begin
  if auth.uid() is null or not public.can_access_outlet(p_kitchen) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into k from outlets where id = p_kitchen;
  return jsonb_build_object('date', p_date, 'name', k.name,
    -- Phiếu trả về bếp đã nhận trong ngày
    'returns', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'from_name', o.name, 'kind', t.kind,
          'grams', (select coalesce(sum(l.qty), 0) from stock_transfer_lines l where l.transfer_id = t.id)) order by e.created_at)
        from stock_transfers t join outlets o on o.id = t.from_outlet
        join stock_transfer_events e on e.transfer_id = t.id and e.kind = 'received' and (e.created_at at time zone 'Asia/Ho_Chi_Minh')::date = p_date
       where t.to_outlet = p_kitchen), '[]'::jsonb),
    'frozen_in', (select coalesce(sum(m.qty_delta), 0) from stock_movements m join ingredients f on f.id = m.ingredient_id and f.frozen_of is not null
                   where m.outlet_id = p_kitchen and m.business_date = p_date and m.reason in ('transfer_in', 'transfer_adjust')),
    -- Mẻ nấu trong ngày
    'cook', (select jsonb_build_object('batches', count(*), 'kinds', count(distinct raw_ingredient_id), 'raw', coalesce(sum(raw_qty), 0),
              'cooked', coalesce(sum(cooked_qty), 0), 'cooking', count(*) filter (where cooked_qty is null))
             from cook_batches where outlet_id = p_kitchen and cooked_on = p_date and status = 'active'),
    -- Phiếu giao lập trong ngày
    'deliveries', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'to_name', o.name, 'state', public._transfer_state(t.id),
          'lines', (select count(*) from stock_transfer_lines l where l.transfer_id = t.id),
          'grams', (select coalesce(sum(l.qty), 0) from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id where l.transfer_id = t.id and i.unit = 'g')) order by t.created_at)
        from stock_transfers t join outlets o on o.id = t.to_outlet
       where t.from_outlet = p_kitchen and t.business_date = p_date and t.kind = 'deliver' and public._transfer_state(t.id) <> 'cancelled'), '[]'::jsonb),
    -- Kho bếp cuối ngày (số trên sổ tới hết ngày)
    'stock', (select jsonb_build_object(
        'cooked', coalesce(sum(m.qty_delta) filter (where i.cooked_of is not null), 0),
        'frozen', coalesce(sum(m.qty_delta) filter (where i.frozen_of is not null), 0),
        'raw', coalesce(sum(m.qty_delta) filter (where i.cooked_of is null and i.frozen_of is null and i.grp = 'main' and i.unit = 'g'), 0))
      from stock_movements m join ingredients i on i.id = m.ingredient_id where m.outlet_id = p_kitchen and m.business_date <= p_date),
    'purchases', (select jsonb_build_object('count', count(*), 'total', coalesce(sum(total_vnd), 0)) from purchases where outlet_id = p_kitchen and business_date = p_date),
    'waste', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(raw.name, i.name) || case when i.cooked_of is not null then ' đã nấu' else '' end, 'unit', i.unit, 'qty', -x.q))
        from (select ingredient_id, sum(qty_delta) as q from stock_movements where outlet_id = p_kitchen and business_date = p_date and reason = 'waste' group by ingredient_id having sum(qty_delta) < 0) x
        join ingredients i on i.id = x.ingredient_id left join ingredients raw on raw.id = i.cooked_of), '[]'::jsonb));
end $$;
revoke all on function public.fn_kitchen_day_report(uuid, date) from public, anon;
grant execute on function public.fn_kitchen_day_report(uuid, date) to authenticated;

-- Báo cáo bếp theo kỳ (BK08): đồ nấu ra đã đi đâu. Chỉ chủ bếp và admin.
-- Nấu ra = gam đã nấu cộng vào kho bếp trong kỳ. Phần đi đâu tính trên mọi kho trong chuỗi, cũng trong kỳ:
--   đã bán (trừ lúc bán ở chi nhánh), trả về cấp đông (bếp nhận phiếu trả về vì hết hạn), hủy (chai hủy, hàng hỏng), chênh lệch khi cân
--   (cân cuối ngày, chốt khối lượng, kiểm kho). Phần còn lại là đồ còn trong kho và đang giao, lấy bằng phép trừ.
create or replace function public.fn_kitchen_report(p_kitchen uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k outlets;
begin
  if auth.uid() is null or not public.can_manage_outlet(p_kitchen) then raise exception 'Chỉ chủ bếp xem được báo cáo bếp' using errcode = '42501'; end if;
  select * into k from outlets where id = p_kitchen;
  return (
    with cooked as (select i.id, i.cooked_of as raw_id from ingredients i where i.org_id = k.org_id and i.cooked_of is not null),
    frozen as (select f.id, c.cooked_of as raw_id from ingredients f join ingredients c on c.id = f.frozen_of where f.org_id = k.org_id),
    mv as (
      select m.*, coalesce(c.raw_id, fz.raw_id) as raw_id, fz.id is not null as is_frozen
        from stock_movements m join outlets o on o.id = m.outlet_id and o.org_id = k.org_id
        left join cooked c on c.id = m.ingredient_id left join frozen fz on fz.id = m.ingredient_id
       where (c.id is not null or fz.id is not null) and m.business_date between p_from and p_to),
    flows as (
      select raw_id,
        sum(qty_delta) filter (where reason = 'batch_in' and outlet_id = p_kitchen) as made,
        -sum(qty_delta) filter (where reason = 'sale_packaging') as sold,
        sum(qty_delta) filter (where is_frozen and reason in ('transfer_in', 'transfer_adjust')) as returned,
        -sum(qty_delta) filter (where reason = 'waste' and not is_frozen) as wasted,
        -sum(qty_delta) filter (where reason in ('count_adjust', 'transfer_adjust') and not is_frozen) as lost
        from mv group by raw_id),
    priced as (select f.*, coalesce(public._std_unit_cost(f.raw_id, p_to), 0) as cost from flows f)
    select jsonb_build_object('from', p_from, 'to', p_to, 'name', k.name,
      'flows', jsonb_build_object(
        'made_g', coalesce(sum(made), 0), 'made_vnd', coalesce(round(sum(coalesce(made, 0) * cost)), 0),
        'sold_g', coalesce(sum(sold), 0), 'sold_vnd', coalesce(round(sum(coalesce(sold, 0) * cost)), 0),
        'returned_g', coalesce(sum(returned), 0), 'returned_vnd', coalesce(round(sum(coalesce(returned, 0) * cost)), 0),
        'wasted_g', coalesce(sum(wasted), 0), 'wasted_vnd', coalesce(round(sum(coalesce(wasted, 0) * cost)), 0),
        'lost_g', coalesce(sum(lost), 0), 'lost_vnd', coalesce(round(sum(coalesce(lost, 0) * cost)), 0)),
      'work', jsonb_build_object(
        'purchase_vnd', (select coalesce(sum(total_vnd), 0) from purchases where outlet_id = p_kitchen and business_date between p_from and p_to),
        'batches', (select count(*) from cook_batches where outlet_id = p_kitchen and status = 'active' and cooked_on between p_from and p_to),
        'deliveries', (select count(*) from stock_transfers t where t.from_outlet = p_kitchen and t.kind = 'deliver' and t.business_date between p_from and p_to and public._transfer_state(t.id) <> 'cancelled'),
        'returns', (select count(*) from stock_transfers t where t.to_outlet = p_kitchen and t.kind <> 'deliver' and t.business_date between p_from and p_to and public._transfer_state(t.id) in ('received', 'disputed'))),
      'kitchen_loss', jsonb_build_object(
        'waste_vnd', (select coalesce(round(sum(-m.qty_delta * coalesce(public._std_unit_cost(m.ingredient_id, m.business_date), 0))), 0) from stock_movements m
                       where m.outlet_id = p_kitchen and m.reason = 'waste' and m.business_date between p_from and p_to),
        'diff_vnd', (select coalesce(round(sum(-m.qty_delta * coalesce(public._std_unit_cost(m.ingredient_id, m.business_date), 0))), 0) from stock_movements m
                       where m.outlet_id = p_kitchen and m.reason in ('count_adjust', 'transfer_adjust') and m.business_date between p_from and p_to)),
      -- Tỷ lệ nấu thật theo loại hạt trong kỳ
      'ratios', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'raw', r.raw, 'cooked', r.cooked) order by i.sort_order, i.name)
          from (select raw_ingredient_id, sum(raw_qty) as raw, sum(cooked_qty) as cooked from cook_batches
                 where outlet_id = p_kitchen and status = 'active' and cooked_qty is not null and cooked_on between p_from and p_to group by raw_ingredient_id) r
          join ingredients i on i.id = r.raw_ingredient_id), '[]'::jsonb))
    from priced);
end $$;
revoke all on function public.fn_kitchen_report(uuid, date, date) from public, anon;
grant execute on function public.fn_kitchen_report(uuid, date, date) to authenticated;
