-- 0111 · Báo cáo một nhân viên trong tháng (thiết kế CC05). Chỉ đọc.
-- Phần "Trong các ca của <tên>": ca là ngày người đó có chấm vào ở cơ sở. Két lệch, nguyên liệu lệch vượt mức, chai hủy lấy theo
--   bản ghi cuối ngày của những ngày đó; bán khi sổ hết, bán trước khi nhận hàng lấy theo người bấm.
-- Phần chấm công (ngày công, giờ công, đúng giờ) app tính từ fn_attendance như Bảng công, không lặp ở đây.
-- Chủ cơ sở xem mọi người; nhân viên chỉ xem của chính mình.
create or replace function public.fn_staff_month(p_outlet uuid, p_user uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not (public.can_manage_outlet(p_outlet) or (p_user = auth.uid() and public.can_access_outlet(p_outlet))) then
    raise exception 'Bạn không có quyền xem báo cáo của người này' using errcode = '42501';
  end if;
  return (
    with shifts as (select distinct business_date as d from attendance_events where outlet_id = p_outlet and user_id = p_user and kind = 'in' and business_date between p_from and p_to),
    de as (select d.* from day_ends d join shifts s on s.d = d.business_date where d.outlet_id = p_outlet and d.status = 'active'),
    cash as (select de.business_date, coalesce(de.cash_counted_vnd, 0) + coalesce(de.transfer_counted_vnd, 0)
                    - case when de.cash_counted_vnd is not null then coalesce(de.cash_open_vnd, 0) else 0 end
                    - coalesce(de.expected_cash_vnd, 0) - coalesce(de.expected_transfer_vnd, 0) as diff
               from de where de.cash_counted_vnd is not null or de.transfer_counted_vnd is not null),
    w as (select de.business_date, w.*, i.name, coalesce(raw.name, i.name) as base_name,
                 round(w.diff_qty * coalesce(public._std_unit_cost(w.ingredient_id, de.business_date), 0)) as vnd
            from de join day_end_weighs w on w.day_end_id = de.id join ingredients i on i.id = w.ingredient_id
            left join ingredients raw on raw.id = i.cooked_of where w.over),
    so as (select s.*, coalesce(i.name, '') as ing_name, coalesce(p.name, '') as prod_name from stock_out_sales s
            left join ingredients i on i.id = s.ingredient_id left join products p on p.id = s.product_id
           where s.outlet_id = p_outlet and s.created_by = p_user and s.business_date between p_from and p_to)
    select jsonb_build_object(
      'selling_days', (select count(distinct business_date) from orders where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to),
      'shifts', (select count(*) from shifts),
      'cash_diff', coalesce((select sum(diff) from cash), 0),
      'cash_days', (select count(*) from cash where diff <> 0),
      'weigh_over', (select count(*) from w),
      'weigh_vnd', coalesce((select sum(vnd) from w), 0),
      'out_of_stock', (select count(*) from so where kind = 'out_of_stock'),
      'not_received', (select count(*) from so where kind = 'not_received'),
      'waste_bottles', coalesce((select sum(l.waste_qty) from de join day_end_lines l on l.day_end_id = de.id), 0),
      'events', coalesce((select jsonb_agg(e order by e->>'d' desc, e->>'at' desc) from (
          select jsonb_build_object('d', x.business_date, 'kind', 'weigh', 'at', '',
                   'title', string_agg(x.base_name || case when x.diff_qty > 0 then ' thừa ' else ' thiếu ' end || round(abs(x.diff_qty))::text || ' g', ', ' order by x.base_name),
                   'sub', nullif(string_agg(distinct coalesce(x.reason, '') || coalesce(' · ' || x.note, ''), ' · '), ''),
                   'link', '/bao-cao-ngay?o=' || p_outlet || '&d=' || x.business_date) as e
            from w x group by x.business_date
          union all
          select jsonb_build_object('d', s.business_date, 'kind', s.kind, 'at', to_char(s.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'),
                   'title', case when s.kind = 'out_of_stock' then 'bán ' || coalesce(nullif(s.prod_name, ''), 'một ly') || ' khi sổ báo hết ' || lower(s.ing_name)
                                 else 'bán trước khi nhận hàng của bếp' end,
                   'sub', '"' || s.reason || '"' || coalesce(' · ' || s.note, ''),
                   'link', '/bao-cao-ngay?o=' || p_outlet || '&d=' || s.business_date)
            from so s) t), '[]'::jsonb)));
end $$;
revoke all on function public.fn_staff_month(uuid, uuid, date, date) from public, anon;
grant execute on function public.fn_staff_month(uuid, uuid, date, date) to authenticated;
