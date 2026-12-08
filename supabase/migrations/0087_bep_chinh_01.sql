-- 0087 · Bếp chính 01 (Tùng 08/12/2026 13:49: "tạo ra một Bếp chính 01 nhé, để sử dụng luôn").
-- Thêm loại cơ sở KITCHEN: bếp chính mua hàng, nấu và giao cho chi nhánh, không bán.
-- Chưa có tính năng riêng cho bếp (phiếu giao, mẻ nấu… đang ở bước thiết kế). Trước mắt bếp dùng các chức năng sẵn có:
-- nhập hàng, chi phí, tồn kho, kiểm kê, hủy hàng hỏng. Menu để trống nên màn Bán không có món.
-- Chưa gán thành viên: admin thấy mọi cơ sở; chủ cơ sở và người làm ở bếp do admin mời ở màn Nhân viên.
alter table public.outlets drop constraint if exists outlets_model_check;
alter table public.outlets add constraint outlets_model_check
  check (model = any (array['M1_cart', 'M2_street', 'M2_shop', 'M3_seat', 'M3_experience', 'GARDEN', 'KITCHEN']));

insert into public.outlets (org_id, name, model, price_list_id)
select o.id, 'Bếp chính 01', 'KITCHEN',
       (select pl.id from public.price_lists pl where pl.org_id = o.id and pl.code = 'default')
  from public.orgs o
 where not exists (select 1 from public.outlets x where x.org_id = o.id and lower(x.name) = lower('Bếp chính 01'));

insert into public.notification_settings (outlet_id)
select x.id from public.outlets x
 where x.name = 'Bếp chính 01'
   and not exists (select 1 from public.notification_settings n where n.outlet_id = x.id);
