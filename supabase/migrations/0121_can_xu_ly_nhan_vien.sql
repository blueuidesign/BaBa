-- 0121 · Cần xử lý cho nhân viên (Tùng 09/12/2026 16:16): "Trong Cần xử lý của chi nhánh, nếu bấm vào xem hết sẽ nhìn thấy danh sách đầy đủ,
-- tuy nhiên nhân viên không vào xem chi tiết của việc cần xử lý được … và cũng không xem cả chuỗi được, chỉ chủ cơ sở mới xem được cả chuỗi."
-- fn_attention trả việc của mọi cơ sở người dùng vào được (trước đây chỉ cơ sở người dùng quản lý). Nhân viên chỉ ở một cơ sở nên chỉ thấy việc ở đó;
-- app không cho nhân viên mở chi tiết, không có nút Cả chuỗi.

create or replace function public.fn_attention(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.vn_today()); v_out jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  with mine as (select o.id, o.name, o.org_id from outlets o where public.can_access_outlet(o.id)),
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
    union all
    -- Chụp ảnh cơ sở trễ (sau 07:15) hoặc tới giờ mà chưa chụp (0118, Tùng 09/12 15:25)
    select 'anh', 2, m.id, m.name,
           m.name || ': ' || case when pc.id is null then 'chưa chụp ảnh cơ sở' else 'chụp ảnh cơ sở trễ ' || to_char(pc.done_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') end,
           'Chụp từ ' || to_char(s.photo_from, 'HH24:MI') || ' đến ' || to_char(s.photo_until, 'HH24:MI') || coalesce(' · ' || public._person_label(pc.created_by), ''),
           '/chup-anh?d=' || v_date, coalesce(pc.done_at, (v_date + s.photo_until) at time zone 'Asia/Ho_Chi_Minh')
      from mine m join outlets o on o.id = m.id and o.model <> 'KITCHEN'
      join org_attendance_settings s on s.org_id = m.org_id
      left join outlet_photo_checks pc on pc.outlet_id = m.id and pc.business_date = v_date
     where v_date >= date '2026-12-10'  -- bước Chụp ảnh có từ 10/12; trước đó không báo
       and exists (select 1 from attendance_events e where e.outlet_id = m.id and e.business_date = v_date and e.kind = 'in')
       and ((pc.done_at is null and (v_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.photo_until))
            or (pc.done_at at time zone 'Asia/Ho_Chi_Minh')::time > s.photo_until)
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'level', level, 'outlet_id', outlet_id, 'outlet', outlet, 'title', title, 'sub', sub, 'link', link, 'at', at)
           order by level desc, at), '[]'::jsonb) into v_out from items;
  return jsonb_build_object('date', v_date, 'items', v_out);
end $$;
