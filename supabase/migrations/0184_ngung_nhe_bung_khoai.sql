-- 0184 · Ngừng bán Mầm Lành Nhẹ Bụng (mã lnb) và ngừng dùng Khoai lang mật (Tùng 18/12 09:00 chọn "Tắt món và ngừng khoai"; 14/12 đã nói món ngừng).
update public.products set status = 'retired' where code = 'lnb' and status <> 'retired';
update public.outlet_menu set enabled = false where product_id = (select id from public.products where code = 'lnb') and enabled;
update public.ingredients set status = 'retired' where code = 'khoai' and status = 'active';
