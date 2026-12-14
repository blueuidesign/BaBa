-- 0176 · Món Mè đen (mã mden, bán ở Phan Văn Hớn): giá 17.000 đ, công thức 30 g mè đen, từ 14/12/2026
-- Vì sao: Tùng 14/12/2026 11:08 "cập nhật lại món Mè đen đang bán ở Phan Văn Hớn: giá 17k, nguyên liệu 30g mè đen";
--   11:11 duyệt M1 (áp dụng từ 14/12, đơn cũ giữ 15K và 28 g), M2 (chai và ly cùng 17K), M3 (syrup giữ 30 ml, chỉ mè đen).
-- Cách làm (CLAUDE.md, Danh mục món): đóng phiên bản cũ bằng valid_to, thêm phiên bản mới valid_from 14/12; không sửa số cũ.
-- Kiểm thử: tests/db/t_80_me_den_17k.sql

update public.product_prices pp set valid_to = date '2026-12-14'
  from public.products p
 where p.id = pp.product_id and p.code = 'mden' and pp.valid_to is null and pp.valid_from < date '2026-12-14';

insert into public.product_prices (price_list_id, product_id, price_vnd, valid_from)
select pp.price_list_id, pp.product_id, 17000, date '2026-12-14'
  from public.product_prices pp join public.products p on p.id = pp.product_id
 where p.code = 'mden' and pp.valid_to = date '2026-12-14'
   and not exists (select 1 from public.product_prices x where x.product_id = pp.product_id and x.price_list_id = pp.price_list_id and x.valid_from = date '2026-12-14');

update public.recipes r set valid_to = date '2026-12-14'
  from public.products p
 where p.id = r.product_id and p.code = 'mden' and r.status = 'approved' and r.valid_to is null and r.valid_from < date '2026-12-14';

insert into public.recipes (product_id, version, valid_from, status)
select p.id, coalesce((select max(version) from public.recipes x where x.product_id = p.id), 0) + 1, date '2026-12-14', 'approved'
  from public.products p
 where p.code = 'mden'
   and not exists (select 1 from public.recipes x where x.product_id = p.id and x.valid_from = date '2026-12-14');

insert into public.recipe_items (recipe_id, ingredient_id, qty)
select r.id, i.id, 30
  from public.products p
  join public.recipes r on r.product_id = p.id and r.valid_from = date '2026-12-14' and r.status = 'approved'
  join public.ingredients i on i.org_id = p.org_id and i.code = 'me'
 where p.code = 'mden'
   and not exists (select 1 from public.recipe_items x where x.recipe_id = r.id and x.ingredient_id = i.id);
