-- 0203 (Hà nhắn 22/12, thiết kế DG04, Tùng 23/12/2026 10:48 "tiếp"): ở Đối chiếu kho bấm một nguyên liệu để xem vì sao lệch.
-- Chỉ đọc. Các số chính lấy đúng dòng đã lưu ở day_end_weighs, nên khớp với Đối chiếu kho:
--   lần cân trước + nhận, mua − bán + khoản khác = lẽ ra còn; cân được − lẽ ra còn = lệch.
-- Khoản khác tách theo sổ kho (hủy, gửi đi, kiểm kho, đơn hủy hoặc sửa); phần không tách được trả ở 'rest' để màn hình không giấu số nào.
create or replace function public.fn_weigh_trace(p_outlet uuid, p_ingredient uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d day_ends; w day_end_weighs; i ingredients; v_raw uuid; v_at timestamptz; v_since timestamptz; v_f numeric; v_split jsonb; v_orders jsonb; v_after jsonb; v_hist jsonb;
begin
  if auth.uid() is null or not public.can_manage_outlet(p_outlet) then raise exception 'Chỉ chủ cơ sở xem được đối chiếu kho' using errcode = '42501'; end if;
  v_raw := public._dry_of(p_ingredient);
  select * into d from day_ends where outlet_id = p_outlet and business_date = p_date and status = 'active' order by created_at desc limit 1;
  select * into w from day_end_weighs x where x.day_end_id = d.id and public._dry_of(x.ingredient_id) = v_raw order by (x.ingredient_id = p_ingredient) desc limit 1;
  select * into i from ingredients where id = v_raw and org_id = (select org_id from outlets where id = p_outlet);
  if i.id is null then raise exception 'Không tìm thấy nguyên liệu này' using errcode = 'P0001'; end if;

  select coalesce(jsonb_agg(to_jsonb(h) order by h.date desc), '[]'::jsonb) into v_hist from (
    select x.business_date date, hw.expected_qty expected, hw.net_qty net, hw.diff_qty diff, hw.over, hw.estimated, hw.reason
      from day_ends x join day_end_weighs hw on hw.day_end_id = x.id and hw.basis = 'raw' and hw.ingredient_id = v_raw
     where x.outlet_id = p_outlet and x.status = 'active' and x.business_date < p_date order by x.business_date desc limit 10) h;
  if w.id is null then return jsonb_build_object('name', i.name, 'unit', i.unit, 'date', p_date, 'row', null, 'history', v_hist); end if;

  v_at := coalesce(d.weighed_at, d.created_at);
  -- Dòng cũ trước 0181 lưu theo gam đã nấu; dòng mới theo gam gốc
  v_f := case when w.basis = 'raw' then 1 else public._yield(v_raw) end;
  if w.prev_qty is not null then
    select coalesce(x.weighed_at, x.created_at) into v_since from day_ends x where x.outlet_id = p_outlet and x.business_date = w.since_date and x.status = 'active' order by x.created_at desc limit 1;
  end if;

  with mv as materialized (
    select sm.*, m.factor * v_f k, case when sm.ref_table = 'orders' then coalesce(public._sale_at(sm.ref_id), sm.created_at) else sm.created_at end at
      from public._weigh_map(i.org_id) m join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id
     where m.raw_id = v_raw and sm.business_date between coalesce(w.since_date, p_date) and p_date
       and not (sm.reason = 'count_adjust' and sm.ref_table = 'day_ends')),
  win as (
    select * from mv where (mv.business_date > coalesce(w.since_date, p_date - 1) or (v_since is not null and mv.at > v_since))
       and case when mv.ref_table = 'orders' then d.weighed_at is null or mv.business_date < p_date or mv.at <= d.weighed_at else mv.created_at <= d.created_at end),
  g as (
    select case when reason = 'waste' or (reason = 'reversal' and ref_table in ('waste_records', 'day_ends')) then 'waste'
                when ref_table = 'stock_counts' then 'count'
                when ref_table = 'orders' then 'order_fix'
                when ref_table = 'stock_transfers' then 'sent' else 'misc' end grp, sum(qty_delta * k) q
      from win where reason not in ('sale_packaging', 'transfer_in', 'transfer_adjust', 'purchase') group by 1)
  select (select coalesce(jsonb_object_agg(g.grp, round(g.q, 1)), '{}'::jsonb) from g where g.grp <> 'misc' and round(g.q, 1) <> 0),
         (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'at', s.at, 'date', o.business_date, 'qty', round(s.q, 1), 'names', (
                    select string_agg(coalesce(p.short_name, p.name) || case when l.n > 1 then ' ×' || l.n else '' end, ', ')
                      from (select product_id, sum(qty) n from order_lines where order_id = o.id group by product_id) l join products p on p.id = l.product_id)) order by s.at), '[]'::jsonb)
            from (select ref_id, min(win.at) at, -sum(qty_delta * k) q from win where reason = 'sale_packaging' and ref_table = 'orders' group by ref_id) s
            join orders o on o.id = s.ref_id where round(s.q, 1) <> 0),
         case when d.weighed_at is null then null else (select jsonb_build_object(
                    'sold', coalesce(round(-sum(qty_delta * k) filter (where ref_table = 'orders'), 1), 0), 'orders', count(distinct ref_id) filter (where reason = 'sale_packaging'),
                    'other', coalesce(round(sum(qty_delta * k) filter (where ref_table is distinct from 'orders'), 1), 0))
                 from mv where mv.business_date = p_date and case when ref_table = 'orders' then mv.at > d.weighed_at else mv.created_at > d.created_at end) end
    into v_split, v_orders, v_after;
  if w.prev_qty is null then v_split := '{}'::jsonb; end if;

  return jsonb_build_object('name', i.name, 'unit', i.unit, 'date', p_date, 'raw', w.basis = 'raw',
    'row', jsonb_build_object('at', v_at, 'timed', d.weighed_at is not null, 'since_date', w.since_date, 'since_at', v_since, 'prev', w.prev_qty, 'got', w.in_qty, 'used', w.used_qty,
      -- chưa có lần cân trước hoặc bản ghi cũ: chỉ biết sổ trước khi trừ phần bán
      'open', case when w.prev_qty is null then w.expected_qty + w.used_qty end, 'split', v_split,
      'rest', case when w.prev_qty is null then 0 else w.expected_qty - w.prev_qty - coalesce(w.in_qty, 0) + w.used_qty - coalesce((select sum(value::numeric) from jsonb_each_text(v_split)), 0) end,
      'expected', w.expected_qty, 'net', w.net_qty, 'diff', w.diff_qty, 'limit', w.limit_qty, 'over', w.over, 'estimated', w.estimated, 'reason', w.reason, 'note', w.note,
      'by', public._person_label(d.created_by), 'money', round(w.diff_qty * coalesce(public._std_unit_cost(w.ingredient_id, p_date), 0))),
    'orders', v_orders, 'after', v_after, 'history', v_hist);
end $$;
revoke all on function public.fn_weigh_trace(uuid, uuid, date) from public, anon;
grant execute on function public.fn_weigh_trace(uuid, uuid, date) to authenticated;
