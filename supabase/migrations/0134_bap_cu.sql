-- 0134 (Tùng 10/12/2026 08:48, trả lời 08:5x)
-- Món mã mv (Mầm Vàng Thơm Ngon 15K cũ) Tùng đã đổi tên "Bắp cũ" và đặt Đang bán ở Quản lý món,
-- nhưng Thực đơn chỉ bật ở Bếp chính 01 nên màn Bán các chi nhánh không có.
-- Bật ở Phan Văn Hớn và Gò Dầu, giữ bật ở Bếp chính 01; tên ngắn (dùng ở Kế hoạch giao) đổi thành "Bắp cũ".
-- Giá, công thức giữ phiên bản đang có (bắp Mỹ hạt, hạt điều). Không tạo card xanh riêng (Tùng không chọn): bán trừ card trắng như Buffet.
update public.products set short_name = 'Bắp cũ' where code = 'mv';
update public.outlet_menu om set enabled = true
  from public.outlets o, public.products p
 where om.outlet_id = o.id and om.product_id = p.id and p.code = 'mv'
   and o.name in ('Phan Văn Hớn', 'Gò Dầu', 'Bếp chính 01');
