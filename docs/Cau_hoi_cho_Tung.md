# Câu hỏi chờ Tùng duyệt

Tùng 08/12/2026 22:22: tự code và triển khai tới sáng 09/12, không hỏi lại, câu hỏi gom ở đây để duyệt sau.
Mỗi câu ghi: chuyện gì, app đang làm tạm thế nào, đổi thì sửa ở đâu. Cách làm tạm đều dễ đổi (số nằm ở Thiết lập hoặc một chỗ trong code).

| # | Câu hỏi | App đang làm tạm | Đổi ở đâu |
|---|---|---|---|
| 1 | Syrup đưa vào kế hoạch giao tính theo số nào? Công thức trong app không có syrup vì không ghi mức ngọt lúc bán. | Kế hoạch và Chia hàng chưa có syrup; phiếu lập tay thêm syrup được. | `fn_lock_delivery_plan` (0103) |
| 2 | Đồ cấp đông "để được cả tháng": có cần báo khi lô cấp đông quá 30 ngày không? | Chỉ ghi ngày cấp đông, chưa báo. | `fn_kitchen_stock` (0105) |
| 3 | Ai được sửa Thiết lập? Thiết kế BK12 ghi "admin và chủ cơ sở". | Admin và chủ cơ sở sửa được mọi số; bật, tắt chi nhánh dùng bếp chỉ admin. Mỗi lần sửa có lịch sử. | `_can_edit_org_settings`, `fn_set_org_setting` (0106) |
| 4 | Danh sách hộp thật (tên, khối lượng rỗng). | Chưa có hộp nào: nhân viên gõ khối lượng hộp. Anh hoặc Hà thêm ở Tài khoản → Bếp và chi nhánh → Danh sách hộp. | Màn Thiết lập |
| 5 | Cần xử lý có cần nút "Đã xem" cho từng việc như thiết kế BK02 ghi không? | Chưa có nút; việc tự hết khi xong (phiếu đã nhận, đã chốt). Két lệch, lệch cân, chấm trễ hiện theo ngày đang xem. | `fn_attention` (0108) |
| 6 | Ngưỡng tô đỏ ở bảng cộng dồn tháng (BK05) | Tô đỏ dòng có lệch dồn trên 5% lượng dùng, cùng mức với ngưỡng lệch hằng ngày. | `src/pages/OwnerReports.tsx` |
