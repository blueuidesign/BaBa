-- 0114 · Sửa Trang chủ Phan Văn Hớn lỗi (Tùng báo 09/12 13:00): view v_stock_balance chạy quá 8 giây và bị cắt (lỗi 500).
-- Nguyên nhân: database chạy lại phần tính tổng sổ kho cho từng mặt hàng (khoảng 49 lần), mỗi lần kiểm quyền RLS trên từng dòng
--   stock_movements (hơn 2.100 dòng ở Phan Văn Hớn), thành hàng trăm nghìn lần gọi can_access_outlet.
-- Cách sửa: giữ nguyên phép tính và các cột, chỉ đánh dấu hai CTE là MATERIALIZED để mỗi phần tính đúng một lần.
-- Đo trên production: từ hơn 13 giây xuống khoảng 0,35 giây. Không đổi nghĩa cột nào.
create or replace view public.v_stock_balance with (security_invoker = true) as
with mv as materialized (
  select outlet_id, ingredient_id,
         sum(qty_delta) as qty,
         sum(-qty_delta) filter (where qty_delta < 0
             and reason in ('cook','cook_packaging','batch_use','sale_packaging')
             and business_date > public.vn_today() - 14) as used14,
         min(business_date) as first_date
  from public.stock_movements group by outlet_id, ingredient_id
), lots as materialized (
  select m.outlet_id, m.ingredient_id, min(m.expires_at) as nearest_expiry
  from public.stock_movements m
  join public.ingredients i on i.id = m.ingredient_id
  where m.qty_delta > 0 and m.expires_at is not null
    and m.business_date > public.vn_today() - coalesce(i.shelf_days, 30)
  group by m.outlet_id, m.ingredient_id
)
select o.id as outlet_id, i.id as ingredient_id, i.code, i.name, i.grp, i.unit, i.kind,
       i.shelf_days, i.storage_note, i.purchase_unit, i.purchase_factor, i.sort_order,
       coalesce(s.min_qty, i.default_min_qty) as min_qty,
       case when s.outlet_id is null then i.default_lead_days else s.lead_days end as lead_days,
       s.supplier_id, sp.name as supplier_name, s.on_order_until,
       coalesce(s.notify_email, true) as notify_email,
       coalesce(s.enabled, true) as enabled,
       coalesce(mv.qty, 0) as qty_on_hand,
       least(14, greatest(1, public.vn_today() - mv.first_date + 1)) as use_days,
       case when mv.first_date is null then 0
            else coalesce(mv.used14, 0) / least(14, greatest(1, public.vn_today() - mv.first_date + 1)) end as avg_daily_use,
       case when coalesce(mv.used14, 0) > 0
            then round(coalesce(mv.qty, 0) / (mv.used14 / least(14, greatest(1, public.vn_today() - mv.first_date + 1))), 1) end as days_of_cover,
       lots.nearest_expiry
from public.outlets o
join public.ingredients i on i.org_id = o.org_id and i.status = 'active'
left join public.outlet_ingredient_settings s on s.outlet_id = o.id and s.ingredient_id = i.id
left join public.suppliers sp on sp.id = s.supplier_id
left join mv on mv.outlet_id = o.id and mv.ingredient_id = i.id
left join lots on lots.outlet_id = o.id and lots.ingredient_id = i.id;
