-- 0108 · Báo cáo cho chủ: Đối chiếu kho theo ngày và cộng dồn (BK04, BK05), Cần xử lý (BK02), Hạn dùng (BK10). Chỉ đọc.
-- Nguồn: thiết kế BK02, BK04, BK05, BK10 (Tùng 08/12: bám thiết kế). Biên bản 08/12 mục 7, 10, 11: lệch khi cân cuối ngày, thu hồi đồ hết hạn.
-- Tiền của phần lệch = gam lệch × giá chuẩn hàng gốc (ingredient_std_costs) ở ngày đó; đồ đã nấu và đồ cấp đông tính theo hàng gốc, tỷ lệ tạm 1:1
--   (Tùng 08/12 18:21: giá vốn tính từ công thức và giá chuẩn hàng gốc, tỷ lệ tạm 1:1).

-- Giá chuẩn một đơn vị của một mặt hàng ở một ngày: đồ đã nấu, đồ cấp đông lấy giá hàng gốc. Không có giá thì null.
create or replace function public._std_unit_cost(p_ing uuid, p_date date) returns numeric
language sql stable security definer set search_path = public as $$
  with base as (
    select coalesce(raw2.id, raw1.id, i.id) as id
      from ingredients i
      left join ingredients raw1 on raw1.id = i.cooked_of
      left join ingredients c on c.id = i.frozen_of left join ingredients raw2 on raw2.id = c.cooked_of
     where i.id = p_ing)
  select s.cost_per_unit from ingredient_std_costs s, base
   where s.ingredient_id = base.id and s.valid_from <= p_date order by s.valid_from desc limit 1
$$;
revoke all on function public._std_unit_cost(uuid, date) from public, anon, authenticated;

-- Đối chiếu kho một cơ sở trong một khoảng ngày (BK04 khi from = to, BK05 khi là tuần, tháng). Chỉ chủ cơ sở và admin xem.
create or replace function public.fn_stock_check(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_manage_outlet(p_outlet) then raise exception 'Chỉ chủ cơ sở xem được đối chiếu kho' using errcode = '42501'; end if;
  return jsonb_build_object(
    -- Từng dòng cân trong kỳ (dùng cho bảng ngày và để cộng dồn ở máy)
    'rows', coalesce((select jsonb_agg(jsonb_build_object('date', d.business_date, 'ingredient_id', w.ingredient_id, 'name', coalesce(raw.name, i.name), 'unit', i.unit,
              'expected', w.expected_qty, 'net', w.net_qty, 'diff', w.diff_qty, 'used', w.used_qty, 'limit', w.limit_qty, 'over', w.over,
              'reason', w.reason, 'note', w.note, 'by', public._person_label(d.created_by),
              'money', round(w.diff_qty * coalesce(public._std_unit_cost(w.ingredient_id, d.business_date), 0)))
              order by d.business_date desc, abs(w.diff_qty) desc)
            from day_end_weighs w join day_ends d on d.id = w.day_end_id and d.status = 'active'
            join ingredients i on i.id = w.ingredient_id left join ingredients raw on raw.id = i.cooked_of
           where d.outlet_id = p_outlet and d.business_date between p_from and p_to), '[]'::jsonb),
    -- Ngày có bán và ngày đã ghi cuối ngày trong kỳ
    'sell_days', (select count(distinct business_date) from orders where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to),
    'end_days', (select count(*) from day_ends where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to),
    'late_end_days', (select count(*) from day_ends where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to
                       and (created_at at time zone 'Asia/Ho_Chi_Minh')::date > business_date),
    -- Giá vốn hàng đã bán trong kỳ, để tính lệch bằng mấy phần trăm giá vốn
    'cogs', (select coalesce(sum(l.qty * coalesce(l.unit_cost_vnd, 0)), 0) from order_lines l join orders o on o.id = l.order_id
              where o.outlet_id = p_outlet and o.status = 'active' and o.business_date between p_from and p_to),
    -- Đi kèm (BK04): phiếu trả về lập từ cuối ngày trong kỳ, hàng đang giao tới
    'returns', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'state', public._transfer_state(t.id),
              'grams', (select coalesce(sum(qty), 0) from stock_transfer_lines where transfer_id = t.id)))
            from stock_transfers t where t.from_outlet = p_outlet and t.kind = 'return_expired' and t.business_date between p_from and p_to), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'from_name', o.name))
            from stock_transfers t join outlets o on o.id = t.from_outlet where t.to_outlet = p_outlet and public._transfer_state(t.id) = 'sent'), '[]'::jsonb));
end $$;
revoke all on function public.fn_stock_check(uuid, date, date) from public, anon;
grant execute on function public.fn_stock_check(uuid, date, date) to authenticated;

-- Cần xử lý (BK02): việc bất thường của một ngày ở mọi cơ sở người xem là chủ (admin thấy cả chuỗi).
-- kind: tien (két lệch), kho (lệch cân vượt mức, bán khi sổ hết, phiếu chờ nhận quá 1 ngày, chờ chốt khối lượng), cong (chấm vào trễ), van_de (ghi chú tiền có nội dung).
-- level: 3 nặng nhất. Việc kho về phiếu tự hết khi phiếu đã nhận hoặc đã chốt.
create or replace function public.fn_attention(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.vn_today()); v_out jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  with mine as (select o.id, o.name, o.org_id from outlets o where public.can_manage_outlet(o.id)),
  items as (
    -- Két lệch (cùng cách tính với màn Ghi cuối ngày)
    select 'tien' as kind, 3 as level, m.id as outlet_id, m.name as outlet,
           m.name || ': két ' || case when x.diff < 0 then 'thiếu ' else 'thừa ' end || public._vnd(abs(x.diff)::int) as title,
           coalesce('"' || d.money_note || '"', public._person_label(d.created_by) || ' ghi cuối ngày') as sub,
           '/bao-cao-ngay?o=' || m.id || '&d=' || d.business_date as link, d.created_at as at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      cross join lateral (select coalesce(d.cash_counted_vnd, 0) + coalesce(d.transfer_counted_vnd, 0)
                                 - case when d.cash_counted_vnd is not null then coalesce(d.cash_open_vnd, 0) else 0 end
                                 - coalesce(d.expected_cash_vnd, 0) - coalesce(d.expected_transfer_vnd, 0) as diff) x
     where (d.cash_counted_vnd is not null or d.transfer_counted_vnd is not null) and x.diff <> 0
    union all
    -- Nguyên liệu lệch vượt mức khi cân cuối ngày
    select 'kho', 3, m.id, m.name,
           m.name || ': ' || coalesce(raw.name, i.name) || case when w.diff_qty < 0 then ' thiếu ' else ' thừa ' end || round(abs(w.diff_qty)) || ' g',
           case when w.used_qty > 0 then round(abs(w.diff_qty) / w.used_qty * 100) || '% lượng dùng · ' else '' end
             || public._vnd(round(abs(w.diff_qty) * coalesce(public._std_unit_cost(w.ingredient_id, v_date), 0))::int) || ' đ'
             || coalesce(' · ' || public._person_label(d.created_by) || ': ' || w.reason, ''),
           '/bao-cao/doi-chieu-kho?o=' || m.id || '&d=' || v_date, d.created_at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      join day_end_weighs w on w.day_end_id = d.id and w.over
      join ingredients i on i.id = w.ingredient_id left join ingredients raw on raw.id = i.cooked_of
    union all
    -- Bán khi sổ báo hết, hoặc bán khi còn phiếu giao chưa nhận
    select 'kho', 2, m.id, m.name,
           m.name || ': ' || case when s.kind = 'not_received' then 'bán khi chưa nhận hàng' else 'bán ' || coalesce(p.short_name, 'món') || ' khi sổ báo hết' end,
           to_char(s.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || ' · ' || public._person_label(s.created_by) || ': "' || s.reason || '"',
           '/bao-cao-ngay?o=' || m.id || '&d=' || v_date, s.created_at
      from mine m join stock_out_sales s on s.outlet_id = m.id and s.business_date = v_date left join products p on p.id = s.product_id
    union all
    -- Phiếu chờ nhận hoặc chờ chốt khối lượng (tính cả phiếu cũ còn treo)
    select 'kho', case when public._transfer_state(t.id) = 'disputed' then 3 else 2 end, m.id, m.name,
           tt.name || ': ' || case when public._transfer_state(t.id) = 'disputed' then 'chờ chốt khối lượng ' || t.code
                                  when t.kind = 'deliver' then 'phiếu giao ' || t.code || ' chờ nhận'
                                  else 'phiếu trả về ' || t.code || ' chờ nhận' end,
           f.name || ' → ' || tt.name || ' · lập ' || to_char(t.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'),
           '/giao-hang/' || t.id, t.created_at
      from stock_transfers t join outlets f on f.id = t.from_outlet join outlets tt on tt.id = t.to_outlet
      -- Người quản lý nơi nhận thấy; nếu không quản lý nơi nhận thì người quản lý nơi gửi thấy (một dòng cho mỗi phiếu)
      join mine m on m.id = t.to_outlet or (m.id = t.from_outlet and not exists (select 1 from mine m2 where m2.id = t.to_outlet))
     where public._transfer_state(t.id) in ('sent', 'disputed') and t.business_date <= v_date
       and (public._transfer_state(t.id) = 'disputed' or t.business_date < v_date or t.kind <> 'deliver')
    union all
    -- Chấm vào trễ
    select 'cong', 1, m.id, m.name,
           m.name || ': ' || public._person_label(e.user_id) || ' chấm vào trễ ' || to_char(e.at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'),
           coalesce('"' || e.note || '"', 'Hạn chấm vào ' || to_char(s.checkin_deadline, 'HH24:MI')),
           '/bang-cong', e.at
      from mine m join attendance_events e on e.outlet_id = m.id and e.business_date = v_date and e.kind = 'in'
      join org_attendance_settings s on s.org_id = m.org_id
     where (e.at at time zone 'Asia/Ho_Chi_Minh')::time > s.checkin_deadline
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'level', level, 'outlet_id', outlet_id, 'outlet', outlet, 'title', title, 'sub', sub, 'link', link, 'at', at)
           order by level desc, at), '[]'::jsonb) into v_out from items;
  return jsonb_build_object('date', v_date, 'items', v_out);
end $$;
revoke all on function public.fn_attention(date) from public, anon;
grant execute on function public.fn_attention(date) to authenticated;

-- Hạn dùng (BK10): chi nhánh nào hôm nay phải trả đồ nấu về bếp, đồ cấp đông cũ nhất, tỷ lệ trả về 3 lần giao gần nhất
create or replace function public.fn_expiry_board(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.vn_today());
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  return jsonb_build_object('date', v_date,
    'due', coalesce((select jsonb_agg(x order by x->>'name') from (
        select jsonb_build_object('outlet_id', o.id, 'name', o.name, 'cooked_on', min(lot.cooked_on), 'sell_until', min(lot.sell_until),
                 'items', count(*), 'grams', sum(greatest(0, b.q))) as x
          from outlets o join ingredients c on c.org_id = o.org_id and c.cooked_of is not null
          cross join lateral public._cooked_last_lot(o.id, c.id) lot
          cross join lateral (select coalesce(sum(qty_delta), 0) as q from stock_movements where outlet_id = o.id and ingredient_id = c.id) b
         where o.sells_cooked and public.can_manage_outlet(o.id) and lot.sell_until <= v_date and b.q > 0
         group by o.id, o.name) s), '[]'::jsonb),
    'frozen', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', k.id, 'name', k.name,
                 'grams', (select coalesce(sum(m.qty_delta), 0) from stock_movements m join ingredients f on f.id = m.ingredient_id and f.frozen_of is not null where m.outlet_id = k.id),
                 'oldest', (select min(l.lot_date) from ingredients f cross join lateral public._stock_lots(k.id, f.id) l where f.org_id = k.org_id and f.frozen_of is not null)))
            from outlets k where k.model = 'KITCHEN' and public.can_manage_outlet(k.id)), '[]'::jsonb),
    -- Tỷ lệ trả về: mỗi phiếu giao đã nhận có ngày nấu, so với số trả về vì hết hạn của cùng ngày nấu đó
    'return_rates', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', o.id, 'name', o.name, 'rates', r.rates) order by o.name)
            from outlets o cross join lateral (
              select coalesce(jsonb_agg(jsonb_build_object('code', g.code, 'delivered', g.delivered, 'returned', g.returned,
                       'pct', case when g.delivered > 0 then round(g.returned / g.delivered * 100) end) order by g.created_at desc), '[]'::jsonb) as rates
                from (select t.code, t.created_at,
                             (select coalesce(sum(l.qty), 0) from stock_transfer_lines l where l.transfer_id = t.id and l.cooked_on is not null) as delivered,
                             (select coalesce(sum(rl.qty), 0) from stock_transfers rt join stock_transfer_lines rl on rl.transfer_id = rt.id
                               where rt.from_outlet = o.id and rt.kind = 'return_expired' and public._transfer_state(rt.id) <> 'cancelled'
                                 and rl.cooked_on in (select l2.cooked_on from stock_transfer_lines l2 where l2.transfer_id = t.id)) as returned
                        from stock_transfers t where t.to_outlet = o.id and t.kind = 'deliver' and public._transfer_state(t.id) in ('received', 'disputed')
                         and exists (select 1 from stock_transfer_lines l where l.transfer_id = t.id and l.cooked_on is not null and l.cooked_on + coalesce((select cooked_sell_days from org_kitchen_settings where org_id = o.org_id), 2) < v_date)
                       order by t.created_at desc limit 3) g) r
           where o.sells_cooked and public.can_manage_outlet(o.id)), '[]'::jsonb));
end $$;
revoke all on function public.fn_expiry_board(date) from public, anon;
grant execute on function public.fn_expiry_board(date) to authenticated;
