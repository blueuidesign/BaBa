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
| 7 | Phan Văn Hớn có hai phiếu hủy nguyên liệu rất lớn: ngày 05/12 hủy 84.000 g hạnh nhân (15.120.000 đ), ngày 06/12 hủy 60.000 g hạt điều (8.400.000 đ), ghi lúc 21:14–21:15 ngày 07/12. Có phải gõ nhầm đơn vị (84 g, 60 g)? | Em không sửa dữ liệu. Hai phiếu này đang làm Hao hụt tháng 12 lên khoảng 23,5 triệu. | Chủ cơ sở hoàn tác phiếu ở Kho → Hủy hàng hỏng rồi ghi lại số đúng |
| 8 | Báo cáo nhân viên (CC05): "ca của một người" là ngày người đó có chấm vào. Két lệch, nguyên liệu lệch vượt mức, chai hủy tính theo bản ghi cuối ngày của những ngày đó, kể cả khi hôm đó có hai người cùng đứng. | Ngày có hai người chấm vào thì số được tính cho cả hai. | `fn_staff_month` (0111) |
| 9 | BK19: chọn "Cả chuỗi" ngay ở thanh chọn cơ sở trên cùng, để Trang chủ và tab Báo cáo đổi theo. | Chưa đổi thanh chọn cơ sở; Tổng quan chuỗi mở bằng link ở tab Báo cáo (khi quản lý từ 2 cơ sở). | `src/pages/ChainOverview.tsx`, thanh chọn cơ sở |
| 10 | CN14 sổ sữa lẻ (sữa đã xay còn dư, đổ thêm bán, hủy theo ml): ghi ở bước nào, ai ghi, có trừ kho không? | Chưa làm sổ sữa lẻ. | Cần thêm bảng và bước ở Ghi cuối ngày |
| 11 | Thông báo "Bếp gửi phiếu giao": thiết kế BK18 ghi chỉ nhân viên nhận, app đang báo cả cơ sở (chủ cũng nhận). Giữ hay chỉ báo nhân viên? | Báo cả cơ sở; bảng Thông báo (BK18) ghi đúng như app đang làm | `fn_send_transfer` (0095, 0104), audience `all` |
