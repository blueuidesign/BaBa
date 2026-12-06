-- 0067 · Giá vốn mới từ 06/12/2026 (Tùng 06/12): Đậu đen 70.000 đ/kg, Gạo lứt 25.000 đ/kg, Đậu phộng 60.000 đ/kg
-- Giá cũ giữ nguyên cho quá khứ: thêm dòng ingredient_std_costs có valid_from = 2026-12-06, không sửa dòng cũ.
-- Đơn đã bán giữ giá vốn đã lưu lúc bán (order_lines.unit_cost_vnd).
-- Đậu đen có 2 nguyên liệu ('Đậu đen' u_f07d2f0a đang nhập hàng, 'Đậu đen xanh lòng' dau_den chưa dùng): đặt giá cho cả hai.
-- Đậu phộng chưa có: thêm nguyên liệu chính, đơn vị g, nhập theo đơn vị của gạo lứt (kg), không có trong Buffet.

insert into public.ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, sort_order)
select g.org_id, 'dau_phong', 'Đậu phộng', 'main', 'g', g.purchase_unit, g.purchase_factor, 'purchased', 21
  from public.ingredients g where g.code = 'gao_lut'
on conflict do nothing;

insert into public.ingredient_std_costs (org_id, ingredient_id, cost_per_unit, valid_from, note)
select i.org_id, i.id, v.cost, date '2026-12-06', v.note
  from public.ingredients i
  join (values ('u_f07d2f0a', 70, 'Tùng 06/12: 70.000 đ/kg'), ('dau_den', 70, 'Tùng 06/12: 70.000 đ/kg'),
               ('gao_lut', 25, 'Tùng 06/12: 25.000 đ/kg'), ('dau_phong', 60, 'Tùng 06/12: 60.000 đ/kg')) v(code, cost, note)
    on v.code = i.code
 where not exists (select 1 from public.ingredient_std_costs s where s.ingredient_id = i.id and s.valid_from = date '2026-12-06');
