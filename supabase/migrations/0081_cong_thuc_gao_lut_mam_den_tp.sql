-- 0081 · Công thức 2 món Tân Phú (Tùng gửi 08/12/2026 08:36), cho 1 ly:
--   Gạo lứt - Hạt điều - Hạnh nhân (tp_gao_lut2): điều 13 g, hạnh nhân 10 g, gạo lứt 15 g, đường 40 ml
--   Mầm Đen Khỏe Mạnh 17K, Mè đen + Hạt điều (tp_mden): điều 20 g, mè đen 15 g, đường 40 ml (Tùng 08/12)
-- Hai món chưa có công thức nào nên tạo phiên bản 1, áp dụng từ 08/12.

update public.products set cost_syrup_ml = 40 where code in ('tp_gao_lut2', 'tp_mden') and cost_syrup_ml <> 40;

insert into public.recipes (product_id, version, valid_from, status)
select p.id, 1, date '2026-12-08', 'approved'
  from public.products p
 where p.code in ('tp_gao_lut2', 'tp_mden')
   and not exists (select 1 from public.recipes r where r.product_id = p.id);

insert into public.recipe_items (recipe_id, ingredient_id, qty)
select r.id, i.id, v.qty
  from (values ('tp_gao_lut2', 'dieu', 13), ('tp_gao_lut2', 'hanh_nhan', 10), ('tp_gao_lut2', 'gao_lut', 15),
               ('tp_mden', 'dieu', 20), ('tp_mden', 'me', 15)) v(pcode, icode, qty)
  join public.products p on p.code = v.pcode
  join public.recipes r on r.product_id = p.id and r.version = 1 and r.valid_from = date '2026-12-08'
  join public.ingredients i on i.org_id = p.org_id and i.code = v.icode
 where not exists (select 1 from public.recipe_items x where x.recipe_id = r.id and x.ingredient_id = i.id);
