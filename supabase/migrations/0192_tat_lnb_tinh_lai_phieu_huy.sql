-- 0192 · Tắt Mầm Lành Nhẹ Bụng; tính lại tiền phiếu hủy từ 01/11 theo tỷ lệ sẵn dùng/gốc
-- Nguồn: Tùng 14/12/2026 11:22 ("Lanh nhe bung thi tat. Nen tinh lai cac phieu huy hang cu"),
--        giả định H1–H5 Tùng duyệt (xem docs/Thong_tin_cung_cap.md).
--   H1: dòng phiếu hủy còn hiệu lực từ 01/11/2026 tính lại unit_cost, amount_vnd theo _waste_unit_cost
--       hiện hành (đã chia theo tỷ lệ ở 0174); số cũ giữ ở waste_record_lines.unit_cost_before_0192,
--       amount_before_0192; tổng phiếu waste_records.total_vnd cộng lại.
--   H2: chỉ đổi tiền, không đổi số gam đã trừ kho (stock_movements giữ nguyên).
--   H3: tính cả cơ sở thử.
--   H4: Mầm Lành Nhẹ Bụng (lnb) ngừng bán: products.status = 'retired', tắt mọi outlet_menu (0184 đã làm; giữ ở đây để chắc, chạy lại không đổi gì).
--       Không xóa; đơn cũ, chai tồn giữ nguyên.

-- H4
update public.products set status = 'retired' where code = 'lnb' and status <> 'retired';
update public.outlet_menu om set enabled = false
  from public.products p
 where p.id = om.product_id and p.code = 'lnb' and om.enabled;

-- H1
alter table public.waste_record_lines add column if not exists unit_cost_before_0192 numeric;
alter table public.waste_record_lines add column if not exists amount_before_0192 integer;
comment on column public.waste_record_lines.unit_cost_before_0192 is
  'Đơn giá trước khi 0192 tính lại theo tỷ lệ sẵn dùng/gốc (null = dòng không bị tính lại)';
comment on column public.waste_record_lines.amount_before_0192 is
  'Thành tiền trước khi 0192 tính lại (null = dòng không bị tính lại)';

with x as (
  select l.id, c.u
    from public.waste_record_lines l
    join public.waste_records w on w.id = l.waste_id
    join public.outlets o on o.id = w.outlet_id
   cross join lateral (select public._waste_unit_cost(o.org_id, l.ingredient_id, w.business_date) u) c
   where w.business_date >= date '2026-11-01' and w.status = 'active'
     and c.u is not null and round(c.u, 4) <> round(coalesce(l.unit_cost, 0), 4)
     and l.unit_cost_before_0192 is null
)
update public.waste_record_lines l
   set unit_cost_before_0192 = l.unit_cost,
       amount_before_0192 = l.amount_vnd,
       unit_cost = x.u,
       amount_vnd = round(l.qty * x.u)::int
  from x where x.id = l.id;

update public.waste_records w
   set total_vnd = s.t
  from (select waste_id, coalesce(sum(amount_vnd), 0)::int t
          from public.waste_record_lines
         where waste_id in (select waste_id from public.waste_record_lines where unit_cost_before_0192 is not null)
         group by waste_id) s
 where s.waste_id = w.id and w.total_vnd is distinct from s.t;
