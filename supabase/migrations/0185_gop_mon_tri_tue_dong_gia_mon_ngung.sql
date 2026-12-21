-- 0185 · Gộp Mầm Sáng Trí Tuệ vào Mầm Lành Trí Tuệ khi báo cáo, đóng giá và công thức của món đã ngừng bán
-- Tùng 21/12 10:21–10:35 (duyệt G1, G2, G3, G4, G6).
--
-- 1) Gộp món (G1–G4). Hai món trùng hoàn toàn: cùng giá 25.000, cùng công thức (bí đỏ 60, hạt điều 20, óc chó 15 g mỗi mẻ 6 chai),
--    món cũ chỉ có một phiên bản công thức. Không sửa đơn, mẻ nấu, ghi cuối ngày cũ (sổ chỉ thêm).
--    Cột mới products.merged_into: báo cáo theo món cộng món này vào món được trỏ tới và hiện tên món đó.
--    Lịch sử đơn vẫn hiện tên lúc bán (G3). Báo cáo không nhóm theo dòng món nên G4 không cần sửa thêm.
--    Rà trùng 21/12: chỉ cặp này trùng hoàn toàn; Mầm Sáng Hồng Hào, Mầm Đỏ Hồng Hào cũ từng có công thức khác (trước 14/11) nên không gộp.
alter table public.products add column if not exists merged_into uuid references public.products(id);
alter table public.products drop constraint if exists products_merged_into_not_self;
alter table public.products add constraint products_merged_into_not_self check (merged_into is null or merged_into <> id);
comment on column public.products.merged_into is
  'Món này được gộp vào món nào khi báo cáo theo món (0185). Đơn cũ giữ product_id gốc; null = không gộp.';

update public.products o
   set merged_into = n.id
  from public.products n
 where o.code = 'stt' and n.code = 'tp_stt' and n.org_id = o.org_id and o.merged_into is null;

-- 2) Đóng giá và công thức còn mở của mọi món đã ngừng bán (G6).
--    valid_to là ngày đầu tiên không còn áp dụng (current_price, current_recipe so valid_to > ngày).
--    Lấy ngày sau lần cuối món còn xuất hiện ở đơn, mẻ nấu, ghi cuối ngày, đối chiếu, để mọi ngày cũ
--    (sửa đơn cũ, ghi bù, tính lại giá vốn) vẫn tìm được giá và công thức như trước.
with last_use as (
  select p.id,
         greatest(
           (select max(o.business_date) from public.order_lines l join public.orders o on o.id = l.order_id where l.product_id = p.id),
           (select max(c.business_date) from public.cook_run_lines l join public.cook_runs c on c.id = l.cook_run_id where l.product_id = p.id),
           (select max(d.business_date) from public.day_end_lines l join public.day_ends d on d.id = l.day_end_id where l.product_id = p.id),
           (select max(d.business_date) from public.day_close_lines l join public.day_closes d on d.id = l.day_close_id where l.product_id = p.id)
         ) as d
    from public.products p
   where p.status = 'retired'
)
update public.product_prices pp
   set valid_to = greatest(coalesce(u.d, pp.valid_from), pp.valid_from) + 1
  from last_use u
 where pp.product_id = u.id and pp.valid_to is null;

with last_use as (
  select p.id,
         greatest(
           (select max(o.business_date) from public.order_lines l join public.orders o on o.id = l.order_id where l.product_id = p.id),
           (select max(c.business_date) from public.cook_run_lines l join public.cook_runs c on c.id = l.cook_run_id where l.product_id = p.id),
           (select max(d.business_date) from public.day_end_lines l join public.day_ends d on d.id = l.day_end_id where l.product_id = p.id),
           (select max(d.business_date) from public.day_close_lines l join public.day_closes d on d.id = l.day_close_id where l.product_id = p.id)
         ) as d
    from public.products p
   where p.status = 'retired'
)
update public.recipes r
   set valid_to = greatest(coalesce(u.d, r.valid_from), r.valid_from) + 1
  from last_use u
 where r.product_id = u.id and r.valid_to is null;

-- 3) Lãi gộp theo món: chi phí một chai tính theo công thức ngày bán cuối cùng của món trong kỳ (không quá p_to),
--    để món đã đóng công thức ở mục 2 vẫn hiện được chi phí khi xem kỳ dài hơn ngày ngừng bán. Món còn bán tới ngày
--    cuối kỳ không đổi; xem một ngày (Lãi gộp từng món) không đổi. Phần còn lại giữ nguyên như 0068.
create or replace function public.fn_profit_report(p_outlet uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $fn$
declare r jsonb;
begin
  if not public.can_manage_outlet(p_outlet) then raise exception 'Bạn không có quyền xem báo cáo lãi của cơ sở này' using errcode = '42501'; end if;
  with o as (
    select id, business_date, total_vnd, is_gift, public._order_bag_cost(id) bag from orders
     where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to
  ), l as (
    select o.business_date, o.is_gift, x.product_id, coalesce(x.container, 'chai') as container, x.qty, x.line_total_vnd - x.discount_qty * x.discount_unit_vnd as line_total_vnd, x.unit_cost_vnd
      from order_lines x join o on o.id = x.order_id
  ), w as (
    select dc.business_date, dl.product_id, dl.waste_qty
      from day_closes dc join day_close_lines dl on dl.day_close_id = dc.id
     where dc.outlet_id = p_outlet and dc.is_current and dc.business_date between p_from and p_to and coalesce(dl.waste_qty, 0) > 0
    union all
    select de.business_date, el.product_id, el.waste_qty
      from day_ends de join day_end_lines el on el.day_end_id = de.id
     where de.outlet_id = p_outlet and de.status = 'active' and de.business_date between p_from and p_to and el.waste_qty > 0
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'revenue', (select coalesce(sum(total_vnd), 0) from o),
    'orders', (select count(*) from o),
    'parts', (select coalesce(sum(qty), 0) from l where not is_gift),
    'cogs', (select coalesce(sum(qty * unit_cost_vnd), 0) from l where not is_gift) + (select coalesce(sum(bag), 0) from o where not is_gift),
    'bag_cost', (select coalesce(sum(bag), 0) from o where not is_gift),
    'parts_no_cost', (select coalesce(sum(qty), 0) from l where not is_gift and unit_cost_vnd is null),
    'gift_qty', (select coalesce(sum(qty), 0) from l where is_gift),
    'gift_cost', (select coalesce(sum(qty * unit_cost_vnd), 0) from l where is_gift) + (select coalesce(sum(bag), 0) from o where is_gift),
    'waste_qty', (select coalesce(sum(waste_qty), 0) from w),
    'waste_cost', (select coalesce(sum(waste_qty * public.fn_unit_cost(product_id, 'chai', business_date)), 0) from w),
    'by_day', coalesce((select jsonb_agg(jsonb_build_object('d', d, 'revenue', rev, 'parts', parts, 'cogs', cogs) order by d) from (
        select o.business_date d, sum(o.total_vnd) rev,
               (select coalesce(sum(qty), 0) from l where l.business_date = o.business_date and not l.is_gift) parts,
               (select coalesce(sum(qty * unit_cost_vnd), 0) from l where l.business_date = o.business_date and not l.is_gift)
                 + coalesce(sum(o.bag) filter (where not o.is_gift), 0) cogs
          from o group by o.business_date) t), '[]'::jsonb),
    'by_product', coalesce((select jsonb_agg(jsonb_build_object('product_id', product_id, 'container', container, 'qty', qty, 'revenue', rev, 'cogs', cogs,
                                     'detail', public.fn_unit_cost_detail(product_id, container, least(p_to, last_d))) order by (rev - coalesce(cogs, 0)) desc) from (
        select product_id, container, sum(qty) qty, sum(line_total_vnd) rev, sum(qty * unit_cost_vnd) cogs, max(business_date) last_d
          from l where not is_gift group by product_id, container) t), '[]'::jsonb)
  ) into r;
  return r;
end $fn$;
