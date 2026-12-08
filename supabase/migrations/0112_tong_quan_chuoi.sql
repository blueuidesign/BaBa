-- 0112 · Tổng quan chuỗi (thiết kế BK01 ngày, BK03 tháng, BK19 chọn cơ sở). Chỉ đọc, chỉ chủ cơ sở và admin.
-- Mỗi chi nhánh: số bán lấy từ fn_profit_report (cùng nguồn với màn Doanh thu), két lệch, lệch cân vượt mức, chấm vào trễ,
--   giờ ghi cuối ngày, tiền lệch khi cân (cùng cách tính với Hao hụt). Bếp: phiếu giao, phiếu chờ bếp nhận, hủy, kế hoạch.
-- Kỳ trước cùng độ dài để so doanh thu ("+6% so với kỳ trước", BK01).
create or replace function public.fn_chain_overview(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o record; pr jsonb; v_prev_from date := p_from - (p_to - p_from + 1); v_prev_rev numeric := 0; v_list jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  for o in select x.id, x.name, x.model from outlets x where x.status = 'active' and public.can_manage_outlet(x.id) order by x.model = 'KITCHEN', x.name loop
    if o.model = 'KITCHEN' then
      v_list := v_list || jsonb_build_object('id', o.id, 'name', o.name, 'kitchen', true,
        'deliveries', (select count(*) from stock_transfers t where t.from_outlet = o.id and t.kind = 'deliver' and t.business_date between p_from and p_to and public._transfer_state(t.id) <> 'cancelled'),
        'to_receive', (select count(*) from stock_transfers t where t.to_outlet = o.id and public._transfer_state(t.id) = 'sent'),
        'waste_vnd', (select coalesce(round(sum(-m.qty_delta * coalesce(public._std_unit_cost(m.ingredient_id, m.business_date), 0))), 0) from stock_movements m
                       where m.outlet_id = o.id and m.reason = 'waste' and m.business_date between p_from and p_to),
        'plan_at', (select max(created_at) from delivery_plans where kitchen_id = o.id and status = 'active'),
        'diff_vnd', round(coalesce((select sum(vnd) from public._diff_rows(p_from, p_to) r where r.outlet_id = o.id), 0)));
    else
      pr := public.fn_profit_report(o.id, p_from, p_to);
      v_prev_rev := v_prev_rev + coalesce((public.fn_profit_report(o.id, v_prev_from, p_from - 1)->>'revenue')::numeric, 0);
      v_list := v_list || jsonb_build_object('id', o.id, 'name', o.name, 'kitchen', false,
        'revenue', coalesce((pr->>'revenue')::numeric, 0), 'cogs', coalesce((pr->>'cogs')::numeric, 0), 'parts', coalesce((pr->>'parts')::numeric, 0),
        'gift_qty', coalesce((pr->>'gift_qty')::numeric, 0), 'waste_qty', coalesce((pr->>'waste_qty')::numeric, 0),
        'gift_cost', coalesce((pr->>'gift_cost')::numeric, 0), 'waste_cost', coalesce((pr->>'waste_cost')::numeric, 0),
        'sell_days', (select count(distinct business_date) from orders where outlet_id = o.id and status = 'active' and business_date between p_from and p_to),
        'cash_diff', coalesce((select sum(coalesce(d.cash_counted_vnd, 0) + coalesce(d.transfer_counted_vnd, 0)
                     - case when d.cash_counted_vnd is not null then coalesce(d.cash_open_vnd, 0) else 0 end
                     - coalesce(d.expected_cash_vnd, 0) - coalesce(d.expected_transfer_vnd, 0))
                   from day_ends d where d.outlet_id = o.id and d.status = 'active' and d.business_date between p_from and p_to
                    and (d.cash_counted_vnd is not null or d.transfer_counted_vnd is not null)), 0),
        'ended', (select count(*) from day_ends d where d.outlet_id = o.id and d.status = 'active' and d.business_date between p_from and p_to),
        'ended_at', (select max(d.created_at) from day_ends d where d.outlet_id = o.id and d.status = 'active' and d.business_date between p_from and p_to),
        'weigh_over', (select count(*) from day_end_weighs w join day_ends d on d.id = w.day_end_id
                        where d.outlet_id = o.id and d.status = 'active' and d.business_date between p_from and p_to and w.over),
        'checked_in', (select count(*) from attendance_events a where a.outlet_id = o.id and a.kind = 'in' and a.business_date between p_from and p_to),
        'late_in', (select count(*) from attendance_events a cross join lateral (select checkin_deadline from org_attendance_settings s where s.org_id = (select org_id from outlets where id = o.id)) st
                     where a.outlet_id = o.id and a.kind = 'in' and a.business_date between p_from and p_to
                       and (a.at at time zone 'Asia/Ho_Chi_Minh')::time > st.checkin_deadline),
        'diff_vnd', round(coalesce((select sum(vnd) from public._diff_rows(p_from, p_to) r where r.outlet_id = o.id), 0)));
    end if;
  end loop;
  return jsonb_build_object('from', p_from, 'to', p_to, 'prev_revenue', v_prev_rev, 'outlets', v_list);
end $$;
revoke all on function public.fn_chain_overview(date, date) from public, anon;
grant execute on function public.fn_chain_overview(date, date) to authenticated;
