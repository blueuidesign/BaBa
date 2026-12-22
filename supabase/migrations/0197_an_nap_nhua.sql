-- 0197 · Ẩn mặt hàng "Nắp nhựa" khỏi danh sách kho (Tùng 22/12 22:08 "nắp là đi kèm ly nhé", 22:17 chọn "Ẩn đi").
-- Mặt hàng tạo trong app ngày 14/12, chưa có dòng nhập, giao, chi phí hay sổ kho nào. Không xóa; bật lại: update ingredients set status = 'active' where code = 'u_6ddbbdae'.
update public.ingredients set status = 'retired' where code = 'u_6ddbbdae' and name = 'Nắp nhựa' and status = 'active';
