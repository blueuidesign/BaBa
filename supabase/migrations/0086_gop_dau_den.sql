-- 0086 · Gộp nguyên liệu đậu đen (Tùng 08/12/2026 10:06: "đậu đen và đậu đen xanh lòng là một loại nguyên liệu").
-- Giữ "Đậu đen" (u_f07d2f0a: có tồn kho, phiếu nhập, công thức Tân Phú). Ngừng dùng "Đậu đen xanh lòng" (dau_den):
-- chưa có phiếu nhập, phát sinh kho, công thức hay khoản chi nào, chỉ có một dòng giá chuẩn, nên không phải chuyển số.
-- Không xóa, chỉ đổi status (ràng buộc danh mục: không xóa).
update public.ingredients i set status = 'retired'
 where i.code = 'dau_den' and i.status <> 'retired'
   and not exists (select 1 from public.stock_movements s where s.ingredient_id = i.id)
   and not exists (select 1 from public.recipe_items r where r.ingredient_id = i.id);
