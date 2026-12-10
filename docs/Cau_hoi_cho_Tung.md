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

## Tùng trả lời 09/12/2026 16:36

Đánh số theo danh sách em gửi lúc 16:17 (18 câu).

| # | Câu hỏi | Tùng trả lời | Việc làm |
|---|---|---|---|
| 1 | Thông báo chấm vào trễ gửi ai | "Thông báo chấm vào trễ gửi bếp chính." | Gửi cho chủ của bếp mà chi nhánh thuộc về (`outlets.kitchen_id`); chi nhánh chưa gắn bếp thì gửi chủ chi nhánh như cũ |
| 2 | PVH hủy 84.000 g hạnh nhân, 60.000 g hạt điều | "tạm thời để 84 và 60, sẽ hỏi lại Hà"; 10/12 08:37 chốt 84 g và 60 g, sửa phiếu | Đã sửa 10/12: hoàn tác 2 phiếu cũ, ghi lại 84 g, 60 g cùng ngày |
| 3 | Giá card xanh, card trắng | "Hà trả lời sau" | Chờ |
| 4 | Ngừng dùng Card xanh (chai) cũ | "ok" | Đã đúng |
| 5 | Mẻ nấu điền sẵn số cân sau | "số cân sau để trống để cân thật, không điền thì không cho lưu, tuy nhiên đã điền vào rồi thì lưu tạm luôn. Nếu điền đầy đủ thì cho lưu." | Hạt gốc vẫn điền sẵn; số cân sau để trống. Dòng chỉ có hạt gốc thì lưu thành mẻ đang nấu; có đủ hai số thì lưu Xong; dòng trống không lưu |
| 6 | Ai sửa tỷ lệ nấu | "Admin có thể thiết lập được." | Chỉ admin sửa tỷ lệ nấu |
| 7 | Bước Báo cáo cuối ngày khi nào xong | "Bấm copy thì đánh dấu là xong." | Bấm Sao chép ở Báo cáo của tôi thì bước này xong |
| 8 | Chụp ảnh trước 07:00 | "lúc nào cũng được tính, nhưng chỉ sau 7h15 mới cảnh báo cho chủ." | Đã đúng như app đang làm |
| 9 | Cấp đông quá 30 ngày | "Có cần báo." | Thêm vào Cần xử lý của bếp và báo chủ bếp |
| 10 | Ai sửa Thiết lập | "Admin và chủ cơ sở được sửa. Cần tạo ra ma trận phân quyền để check lại." | Giữ; viết `docs/phan-tich/Ma_tran_phan_quyen.md` |
| 11 | Danh sách hộp thật | "Sẽ nhập sau." | Chờ |
| 12 | Nút "Đã xem" ở Cần xử lý | Tùng hỏi lại: "Nút đã xem ở đâu?" | App chưa có nút này; em giải thích lại, chờ Tùng chọn |
| 13 | Ngưỡng tô đỏ bảng tháng | "tạm thời 5%" | Giữ |
| 14 | Ngày có 2 người chấm công | "sẽ không thể có 2 người cùng chấm công được, chỉ có 1 người được chấm, chấm xong là hoàn thành." | Mỗi cơ sở mỗi ngày chỉ một người chấm vào |
| 15 | "Cả chuỗi" ở thanh chọn cơ sở (BK19) | "Hãy làm như thiết kế." | Làm theo BK19 |
| 16 | Sổ sữa lẻ ghi ở bước nào | "Ghi ở chỗ ghi hàng tồn cuối ngày." | Ghi ở bước Chai tồn. Còn hỏi: đơn vị, trừ kho thế nào |
| 17 | Báo "Bếp gửi phiếu giao" cho ai | "Hiện tại bếp là chủ, nhưng có thể có nhân viên bếp sau này, tính sau nhé." | Giữ như hiện nay |
| 18 | Tính lương | "Lương là lương tính theo giờ, tạm thời để 30k/ giờ, không có các loại thưởng, tạm ứng, nghỉ gì khác. Khi tính bảng lương thì hiện 30k và cho setup lại sau." | Lương = giờ công × 30.000 − tiền trừ; số 30.000 sửa ở Thiết lập |

Câu 1 bảng trên (syrup) đã trả lời 15:57–16:11 và đã làm (0120).
