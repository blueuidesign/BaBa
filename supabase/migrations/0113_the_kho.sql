-- 0113 · Thẻ kho một mặt hàng trong một ngày (thiết kế BK06). Chỉ đọc.
-- Đầu ngày = sổ tới hết hôm trước. Phát sinh trong ngày gom theo loại dòng sổ. Phần cân lấy từ day_end_weighs của bản ghi cuối ngày
--   còn hiệu lực. "Từ lúc nhận" tính từ lần nhận hàng gần nhất (transfer_in) tới hết ngày đang xem.
-- Ai vào được cơ sở đều xem; tiền chỉ trả về cho chủ cơ sở và admin (giá chuẩn chỉ chủ đọc được).
create or replace function public.fn_stock_card(p_outlet uuid, p_ingredient uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_mgr boolean; v_cost numeric; v_from date; i ingredients; raw ingredients;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  v_mgr := public.can_manage_outlet(p_outlet);
  v_cost := case when v_mgr then coalesce(public._std_unit_cost(p_ingredient, p_date), 0) end;
  select * into i from ingredients where id = p_ingredient;
  select * into raw from ingredients where id = coalesce(i.cooked_of, (select c.cooked_of from ingredients c where c.id = i.frozen_of));
  select max(business_date) into v_from from stock_movements
   where outlet_id = p_outlet and ingredient_id = p_ingredient and reason = 'transfer_in' and business_date <= p_date;
  return jsonb_build_object(
    'name', case when i.cooked_of is not null then raw.name || ' đã nấu' when i.frozen_of is not null then raw.name || ' cấp đông' else i.name end,
    'unit', i.unit, 'date', p_date, 'unit_cost', v_cost,
    'start', (select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = p_outlet and ingredient_id = p_ingredient and business_date < p_date),
    'day', coalesce((select jsonb_agg(jsonb_build_object('reason', x.reason, 'ref', x.ref_table, 'qty', x.q, 'refs', x.n) order by x.first_at)
        from (select reason, ref_table, sum(qty_delta) q, count(distinct ref_id) n, min(created_at) first_at from stock_movements
               where outlet_id = p_outlet and ingredient_id = p_ingredient and business_date = p_date group by reason, ref_table) x), '[]'::jsonb),
    'weigh', (select jsonb_build_object('gross', w.gross_qty, 'tare', w.tare_qty, 'net', w.net_qty, 'expected', w.expected_qty, 'diff', w.diff_qty,
                'used', w.used_qty, 'limit', w.limit_qty, 'over', w.over, 'reason', w.reason, 'note', w.note,
                'at', d.created_at, 'by', public._person_label(d.created_by), 'vnd', case when v_mgr then round(w.diff_qty * v_cost) end,
                -- Sổ lúc cân: tới hết ngày, bỏ phần app chỉnh theo số cân và phần trả về bếp lập lúc lưu cuối ngày
                'book', (select coalesce(sum(m.qty_delta), 0) from stock_movements m
                          where m.outlet_id = p_outlet and m.ingredient_id = p_ingredient and m.business_date <= p_date
                            and not (m.reason = 'count_adjust' and m.ref_table = 'day_ends' and m.ref_id = d.id)
                            and not (m.reason = 'transfer_out' and m.ref_table = 'stock_transfers'
                                     and exists (select 1 from stock_transfers t where t.id = m.ref_id and t.day_end_id = d.id))))
              from day_end_weighs w join day_ends d on d.id = w.day_end_id
             where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active' and w.ingredient_id = p_ingredient
             order by d.created_at desc limit 1),
    'since', case when v_from is null then null else jsonb_build_object('from', v_from,
        'lots', coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'date', m.business_date, 'qty', m.qty_delta) order by m.created_at)
                  from stock_movements m join stock_transfers t on t.id = m.ref_id
                 where m.outlet_id = p_outlet and m.ingredient_id = p_ingredient and m.reason = 'transfer_in' and m.business_date between v_from and p_date), '[]'::jsonb),
        'by_reason', coalesce((select jsonb_object_agg(x.reason, x.q) from (select reason, sum(qty_delta) q from stock_movements
                  where outlet_id = p_outlet and ingredient_id = p_ingredient and business_date between v_from and p_date group by reason) x), '{}'::jsonb),
        'returns', coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'date', m.business_date, 'qty', -m.qty_delta) order by m.created_at)
                  from stock_movements m join stock_transfers t on t.id = m.ref_id
                 where m.outlet_id = p_outlet and m.ingredient_id = p_ingredient and m.reason = 'transfer_out' and m.business_date between v_from and p_date), '[]'::jsonb))
      end,
    'end', (select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = p_outlet and ingredient_id = p_ingredient and business_date <= p_date),
    'history', coalesce((select jsonb_agg(jsonb_build_object('at', m.created_at, 'reason', m.reason, 'ref', m.ref_table, 'qty', m.qty_delta, 'by', public._person_label(m.created_by)) order by m.created_at)
        from (select * from stock_movements where outlet_id = p_outlet and ingredient_id = p_ingredient and business_date = p_date
               and reason <> 'sale_packaging' order by created_at limit 40) m), '[]'::jsonb));
end $$;
revoke all on function public.fn_stock_card(uuid, uuid, date) from public, anon;
grant execute on function public.fn_stock_card(uuid, uuid, date) to authenticated;
