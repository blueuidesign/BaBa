-- 0107 · Đổi tên cơ sở "Tân Phú" thành "Gò Dầu" (Tùng 08/12/2026 22:26: "Tân phú đổi tên thành Gò Dầu")
-- Chỉ đổi tên hiển thị; mã cơ sở, sổ kho, đơn, phiếu, cờ dùng bếp giữ nguyên.
update public.outlets set name = 'Gò Dầu' where id = '8ce4e78d-9694-4a92-b415-72514e1da9e0' and name = 'Tân Phú';
