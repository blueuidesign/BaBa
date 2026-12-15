-- 0178 · Xem lại Dán tem, Chụp ảnh cơ sở theo ngày (Tùng 15/12/2026 09:16, 11:36, 12:08; thiết kế HN03, DT01–DT03, AC01–AC03)
-- Bước đã xong trên thẻ Hôm nay bấm được để xem; trong màn có danh sách các ngày trước, mỗi ngày một dòng tóm tắt.
-- Chỉ đọc. Quyền như các hàm đọc cũ (fn_label_day, fn_outlet_photos): can_access_outlet, tức nhân viên xem chi nhánh mình,
-- chủ xem chi nhánh mình làm chủ, admin xem hết (X1 a, X2 a). Không đổi RLS.
-- Ngày bắt đầu 10/12/2026 (hai bước có từ 10/12, Y1). Mỗi ngày báo có ca hay không (có người chấm vào), để màn phân biệt
-- "Chưa ghi / Chưa chụp" với "Không có ca" (Y2). Bếp không có hai bước này (Y6): trả danh sách rỗng.

create or replace function public._recall_days(p_outlet uuid, p_from date, p_to date) returns setof date
language sql stable set search_path = public as $$
  select d::date from generate_series(greatest(p_from, date '2026-12-10'), least(p_to, public.vn_today()), interval '1 day') d
   where (select model from outlets where id = p_outlet) <> 'KITCHEN'
$$;

-- Dán tem theo ngày: tổng đã dán (bỏ lần đã hoàn tác hoặc đã sửa), đã bán, số lần ghi, số lần hoàn tác, có ca không
create or replace function public.fn_label_days(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception 'Khoảng ngày không hợp lệ (tối đa 62 ngày)'; end if;
  return jsonb_build_object('first', date '2026-12-10', 'days', coalesce((
    select jsonb_agg(jsonb_build_object(
             'date', d,
             'cups', coalesce(l.cups, 0), 'bottles', coalesce(l.bottles, 0), 'entries', coalesce(l.n, 0), 'undone', coalesce(l.undone, 0),
             'sold_cups', coalesce(s.cups, 0), 'sold_bottles', coalesce(s.bottles, 0),
             'shift', exists (select 1 from attendance_events e where e.outlet_id = p_outlet and e.business_date = d and e.kind = 'in'))
           order by d desc)
      from public._recall_days(p_outlet, p_from, p_to) d
      left join lateral (
        select sum(x.cups) filter (where not x.rev) as cups, sum(x.bottles) filter (where not x.rev) as bottles,
               count(*) filter (where x.edit_of is null) as n,
               count(*) filter (where x.rev and not x.edited) as undone
          from (select g.cups, g.bottles, g.edit_of,
                       exists (select 1 from label_logs r where r.reversal_of = g.id) as rev,
                       exists (select 1 from label_logs e where e.edit_of = g.id) as edited
                  from label_logs g where g.outlet_id = p_outlet and g.business_date = d and g.reversal_of is null) x
      ) l on true
      left join lateral (
        select sum(ol.qty) filter (where ol.container = 'coc') as cups, sum(ol.qty) filter (where coalesce(ol.container, 'chai') = 'chai') as bottles
          from orders o join order_lines ol on ol.order_id = o.id
         where o.outlet_id = p_outlet and o.business_date = d and o.status = 'active'
      ) s on true), '[]'::jsonb));
end $$;
revoke all on function public.fn_label_days(uuid, date, date) from public, anon;
grant execute on function public.fn_label_days(uuid, date, date) to authenticated;

-- Ảnh cơ sở theo ngày: giờ đủ ảnh, người chụp, số ảnh đang dùng, đường dẫn ảnh quầy và bảng hiệu (để hiện ảnh nhỏ), có ca không.
-- Ảnh đã gỡ, đã thay (outlet_photo_removals) không tính. Hạn đúng giờ lấy từ Thiết lập (photo_until).
create or replace function public.fn_photo_days(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception 'Khoảng ngày không hợp lệ (tối đa 62 ngày)'; end if;
  s := public._att_settings(p_outlet);
  return jsonb_build_object('first', date '2026-12-10', 'from', to_char(s.photo_from, 'HH24:MI'), 'until', to_char(s.photo_until, 'HH24:MI'), 'days', coalesce((
    select jsonb_agg(jsonb_build_object(
             'date', d, 'done_at', c.done_at, 'by', case when c.id is not null then public._person_label(c.created_by) end,
             'count', coalesce(p.n, 0), 'quay', p.quay, 'bang_hieu', p.bang_hieu,
             'shift', exists (select 1 from attendance_events e where e.outlet_id = p_outlet and e.business_date = d and e.kind = 'in'))
           order by d desc)
      from public._recall_days(p_outlet, p_from, p_to) d
      left join outlet_photo_checks c on c.outlet_id = p_outlet and c.business_date = d
      left join lateral (
        select count(*) as n,
               (array_agg(ph.path order by ph.seq desc) filter (where ph.kind = 'quay'))[1] as quay,
               (array_agg(ph.path order by ph.seq desc) filter (where ph.kind = 'bang_hieu'))[1] as bang_hieu
          from (select distinct on (kind) kind, path, seq from outlet_photos x
                 where x.check_id = c.id and not exists (select 1 from outlet_photo_removals r where r.photo_id = x.id)
                 order by kind, seq desc) ph
      ) p on true), '[]'::jsonb));
end $$;
revoke all on function public.fn_photo_days(uuid, date, date) from public, anon;
grant execute on function public.fn_photo_days(uuid, date, date) to authenticated;
