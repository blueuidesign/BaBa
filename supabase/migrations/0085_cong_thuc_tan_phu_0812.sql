-- 0085 · Công thức 1 ly, 3 món Tân Phú (Tùng gửi 08/12/2026 09:26). Chỉ món riêng Tân Phú (mã tp_*),
-- Phan Văn Hớn giữ menu tháng 11, không đổi.
--   Đậu đen (tp_dau_den): đậu đen 50 g, đường 50 ml
--   Matcha - Hạt điều - Đậu phộng (tp_matcha2): đậu phộng 20 g, điều 12 g, matcha 3 g, đường 50 ml
--   Mè đen - Hạt điều, Mầm Đen (tp_mden): điều 20 g, mè đen 15 g (như 0081), đường đổi 40 → 30 ml
-- Đậu đen dùng nguyên liệu "Đậu đen" (u_f07d2f0a), loại Tân Phú đang nhập kho và món Mè đen - Đậu đen - Hạt điều đang dùng;
-- không dùng "Đậu đen xanh lòng" (dau_den, chưa có phát sinh kho nào).
-- tp_dau_den, tp_matcha2 chưa có công thức nào nên tạo phiên bản 1 từ 08/12. tp_mden chỉ đổi đường (cột cost_syrup_ml).

update public.products set cost_syrup_ml = 50 where code in ('tp_dau_den', 'tp_matcha2') and cost_syrup_ml <> 50;
update public.products set cost_syrup_ml = 30 where code = 'tp_mden' and cost_syrup_ml <> 30;

insert into public.recipes (product_id, version, valid_from, status)
select p.id, 1, date '2026-12-08', 'approved'
  from public.products p
 where p.code in ('tp_dau_den', 'tp_matcha2')
   and not exists (select 1 from public.recipes r where r.product_id = p.id);

insert into public.recipe_items (recipe_id, ingredient_id, qty)
select r.id, i.id, v.qty
  from (values ('tp_dau_den', 'u_f07d2f0a', 50),
               ('tp_matcha2', 'dau_phong', 20), ('tp_matcha2', 'dieu', 12), ('tp_matcha2', 'matcha', 3)) v(pcode, icode, qty)
  join public.products p on p.code = v.pcode
  join public.recipes r on r.product_id = p.id and r.version = 1 and r.valid_from = date '2026-12-08'
  join public.ingredients i on i.org_id = p.org_id and i.code = v.icode
 where not exists (select 1 from public.recipe_items x where x.recipe_id = r.id and x.ingredient_id = i.id);
