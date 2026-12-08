-- 0110 · Hao hụt cả chuỗi (BK07) và Giá trị hàng tồn (BK09). Chỉ đọc, chỉ chủ cơ sở và admin.
-- Nguồn: thiết kế BK07 ("Tặng · Hủy · Chênh lệch", "Theo nơi chịu", lệch tiền két và chênh tỷ lệ nấu xem riêng),
--   BK09 ("Tổng hàng đang có, theo giá chuẩn", "Hàng nằm ở đâu", "Là hàng gì"; đồ đã nấu và cấp đông theo giá hạt gốc, tỷ lệ 1:1).
-- Tặng và chai hủy lấy đúng từ fn_profit_report, nguyên liệu hủy từ waste_records, để số khớp với mục Hao hụt ở màn Doanh thu
--   (Quyết định 06/12: Hao hụt = chai tặng, dùng thử kèm túi + chai hủy + nguyên liệu hủy).

-- Chênh lệch khi cân: từng dòng chỉnh sổ, kèm loại và nơi chịu. Lệch giao nhận do bếp chịu (thiết kế BK07).
create or replace function public._diff_rows(p_from date, p_to date)
returns table (kind text, outlet_id uuid, vnd numeric)
language sql stable security definer set search_path = public as $$
  select case when m.ref_table = 'day_ends' then 'day_end'
              when o.model = 'KITCHEN' then 'kitchen_count'
              else 'count' end,
         m.outlet_id,
         -m.qty_delta * coalesce(public._std_unit_cost(m.ingredient_id, m.business_date), 0)
    from stock_movements m join outlets o on o.id = m.outlet_id
   where m.reason = 'count_adjust' and m.ref_table in ('day_ends', 'stock_counts') and m.business_date between p_from and p_to
     and (m.ref_table <> 'day_ends' or exists (select 1 from day_ends d where d.id = m.ref_id and d.status = 'active'))
  union all
  select case when t.kind = 'deliver' then 'transfer' else 'return' end,
         case when t.kind = 'deliver' then t.from_outlet else t.to_outlet end,
         -m.qty_delta * coalesce(public._std_unit_cost(m.ingredient_id, m.business_date), 0)
    from stock_movements m join stock_transfers t on t.id = m.ref_id
   where m.reason = 'transfer_adjust' and m.ref_table = 'stock_transfers' and m.business_date between p_from and p_to
$$;
revoke all on function public._diff_rows(date, date) from public, anon, authenticated;

create or replace function public.fn_shrinkage(p_from date, p_to date, p_outlet uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o record; pr jsonb; v_rev numeric := 0; v_gift numeric := 0; v_bottle numeric := 0; v_ing numeric := 0; v_cash numeric := 0;
  v_places jsonb := '[]'::jsonb; v_kinds jsonb; v_ids uuid[];
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  if p_outlet is not null and not public.can_manage_outlet(p_outlet) then raise exception 'Bạn không có quyền xem hao hụt của cơ sở này' using errcode = '42501'; end if;
  select array_agg(x.id) into v_ids from outlets x where x.status = 'active' and public.can_manage_outlet(x.id) and (p_outlet is null or x.id = p_outlet);
  for o in select x.id, x.name, x.model from outlets x where x.id = any(coalesce(v_ids, '{}')) order by x.model = 'KITCHEN', x.name loop
    if o.model <> 'KITCHEN' then
      pr := public.fn_profit_report(o.id, p_from, p_to);
      v_rev := v_rev + coalesce((pr->>'revenue')::numeric, 0);
      v_gift := v_gift + coalesce((pr->>'gift_cost')::numeric, 0);
      v_bottle := v_bottle + coalesce((pr->>'waste_cost')::numeric, 0);
      v_cash := v_cash + coalesce((select sum(coalesce(d.cash_counted_vnd, 0) + coalesce(d.transfer_counted_vnd, 0)
                     - case when d.cash_counted_vnd is not null then coalesce(d.cash_open_vnd, 0) else 0 end
                     - coalesce(d.expected_cash_vnd, 0) - coalesce(d.expected_transfer_vnd, 0))
                   from day_ends d where d.outlet_id = o.id and d.status = 'active' and d.business_date between p_from and p_to
                    and (d.cash_counted_vnd is not null or d.transfer_counted_vnd is not null)), 0);
    end if;
    v_ing := v_ing + coalesce((select sum(total_vnd) from waste_records where outlet_id = o.id and status = 'active' and business_date between p_from and p_to), 0);
    v_places := v_places || jsonb_build_object('id', o.id, 'name', o.name, 'kitchen', o.model = 'KITCHEN',
      'diff', round(coalesce((select sum(vnd) from public._diff_rows(p_from, p_to) r where r.outlet_id = o.id), 0)));
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('kind', k.kind, 'vnd', k.vnd, 'by_outlet', k.by_outlet) order by k.ord), '[]'::jsonb) into v_kinds
    from (select r.kind, array_position(array['day_end', 'count', 'transfer', 'kitchen_count', 'return'], r.kind) as ord, round(sum(r.vnd)) as vnd,
                 (select jsonb_agg(jsonb_build_object('name', x.name, 'vnd', x.v) order by x.name) from (
                    select oo.name, round(sum(rr.vnd)) as v from public._diff_rows(p_from, p_to) rr join outlets oo on oo.id = rr.outlet_id
                     where rr.kind = r.kind and rr.outlet_id = any(coalesce(v_ids, '{}')) group by oo.name having round(sum(rr.vnd)) <> 0) x) as by_outlet
            from public._diff_rows(p_from, p_to) r where r.outlet_id = any(coalesce(v_ids, '{}')) group by r.kind) k;
  return jsonb_build_object('from', p_from, 'to', p_to, 'outlets', coalesce(array_length(v_ids, 1), 0),
    'revenue', v_rev, 'gift', round(v_gift), 'bottle_waste', round(v_bottle), 'ingredient_waste', round(v_ing),
    'diff_kinds', v_kinds, 'places', v_places, 'cash_diff', round(v_cash));
end $$;
revoke all on function public.fn_shrinkage(date, date, uuid) from public, anon;
grant execute on function public.fn_shrinkage(date, date, uuid) to authenticated;

-- Giá trị hàng tồn (BK09): số trên sổ tới hết ngày, mỗi mặt hàng ở mỗi cơ sở lấy phần dương, nhân giá chuẩn. Cộng phiếu chưa nhận.
create or replace function public.fn_stock_value(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.vn_today()); v_ids uuid[];
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  select array_agg(x.id) into v_ids from outlets x where x.status = 'active' and public.can_manage_outlet(x.id);
  return (
    with bal as (
      select m.outlet_id, m.ingredient_id, sum(m.qty_delta) as qty from stock_movements m
       where m.outlet_id = any(coalesce(v_ids, '{}')) and m.business_date <= v_date group by 1, 2 having sum(m.qty_delta) > 0),
    transit as (
      select null::uuid as outlet_id, l.ingredient_id, sum(l.qty) as qty from stock_transfers t join stock_transfer_lines l on l.transfer_id = t.id
       where (t.from_outlet = any(coalesce(v_ids, '{}')) or t.to_outlet = any(coalesce(v_ids, '{}'))) and t.business_date <= v_date
         and public._transfer_state(t.id) in ('sent', 'disputed') group by 2),
    items as (
      select x.outlet_id, x.ingredient_id, x.qty, i.name, i.unit,
             case when i.frozen_of is not null then 'frozen' when i.cooked_of is not null then 'cooked'
                  when i.grp = 'packaging' then 'packaging' when i.grp = 'main' then 'raw' else 'additive' end as grp,
             round(x.qty * coalesce(public._std_unit_cost(i.id, v_date), 0)) as vnd,
             coalesce(raw.name, i.name) as base_name
        from (select * from bal union all select * from transit) x join ingredients i on i.id = x.ingredient_id
        left join ingredients ck on ck.id = i.frozen_of left join ingredients raw on raw.id = coalesce(i.cooked_of, ck.cooked_of))
    select jsonb_build_object('date', v_date, 'total', coalesce((select sum(vnd) from items), 0),
      'places', coalesce((select jsonb_agg(jsonb_build_object('id', p.outlet_id, 'name', coalesce(o.name, 'Đang giao, chưa ai nhận'), 'vnd', p.v) order by p.outlet_id is null, p.v desc)
                 from (select outlet_id, sum(vnd) v from items group by 1) p left join outlets o on o.id = p.outlet_id), '[]'::jsonb),
      'groups', coalesce((select jsonb_agg(jsonb_build_object('grp', g.grp, 'vnd', g.v) order by g.v desc) from (select grp, sum(vnd) v from items group by 1) g), '[]'::jsonb),
      'items', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', it.outlet_id, 'grp', it.grp,
                 'name', case when it.grp = 'cooked' then it.base_name || ' đã nấu' when it.grp = 'frozen' then it.base_name || ' cấp đông' else it.name end,
                 'qty', it.qty, 'unit', it.unit, 'vnd', it.vnd) order by it.vnd desc) from items it), '[]'::jsonb),
      'no_price', (select count(*) from items where vnd = 0)));
end $$;
revoke all on function public.fn_stock_value(date) from public, anon;
grant execute on function public.fn_stock_value(date) to authenticated;
