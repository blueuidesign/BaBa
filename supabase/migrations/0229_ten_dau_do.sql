-- 0229 · Đổi tên "Đậu đỏ khô" thành "Đậu đỏ"
-- Nguồn: Tùng 28/12/2026 08:23 (màn Buffet ghi "đậu đỏ khô" trong khi trừ đậu đã nấu), 08:32 chọn "Đổi tên trong danh mục".
-- Chỉ đổi chữ hiển thị của hàng gốc và các mặt hàng suy ra từ nó. Không đổi mã, sổ kho, tỷ lệ, giá.
update public.ingredients i
   set name = replace(i.name, 'Đậu đỏ khô', 'Đậu đỏ')
 where i.name like 'Đậu đỏ khô%'
   and (i.code = 'dau_do'
        or exists (select 1 from public.ingredients g
                    where g.code = 'dau_do' and g.id in (i.cooked_of, i.soaked_of))
        or exists (select 1 from public.ingredients c join public.ingredients g on g.id = c.cooked_of
                    where g.code = 'dau_do' and c.id = i.frozen_of));
