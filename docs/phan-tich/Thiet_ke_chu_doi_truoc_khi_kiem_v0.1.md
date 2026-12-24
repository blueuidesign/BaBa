# Chủ đổi một khoản thành "trước khi kiểm tiền" · v0.1 · 24/12/2026 · CHỜ DUYỆT, CHƯA CODE

Việc 24. Tùng 24/12 10:38: "đối với chủ thì nên có tính năng linh hoạt cho đánh dấu là trước khi kiểm tiền, đối với cả mấy trường hợp". Màn SD27–SD34.

## Vấn đề

App lấy giờ ghi làm giờ tiền vào, ra két. Nhân viên ghi muộn thì két lúc kiểm bị báo thừa hoặc thiếu. Nhân viên không bị hỏi thêm (Tùng 24/12 10:38), nên chủ cần sửa lại được khi biết rõ.

## Cách dùng

Nút nằm ở màn sửa của từng loại (Tùng 24/12 10:40: "phải ở từng chỗ sửa thông tin của từng loại"). Thẻ ghi "Sau khi kiểm tiền · Đổi", bấm vào chọn Trước hoặc Sau, thấy ngay kết quả két, rồi Lưu. Thẻ chỉ hiện khi khoản là tiền mặt trong két và được ghi, đổi sau lúc kiểm của ngày đó.

| Loại | Chỗ sửa | Tình trạng | Màn |
|---|---|---|---|
| Đơn đánh dấu tiền mặt muộn, đơn ghi bù | Chi tiết đơn | Thêm | SD27, SD28 |
| Sửa đơn làm tiền mặt đổi | Sửa đơn, và Chi tiết đơn sau khi sửa | Thêm | SD29 |
| Hủy đơn tiền mặt | Chi tiết đơn đã hủy | Thêm | SD30 |
| Nhân viên giao tiền chủ | Chi tiết bản ghi ở Lịch sử tiền mặt | Thêm | SD31 |
| Chủ giao tiền chi nhánh | Chi tiết bản ghi ở Lịch sử tiền mặt | Thêm | SD32 |
| Khoản chi từ két | Sửa khoản chi | Đã có từ 0206 | SD33 |
| Nhập hàng từ két | Sửa phiếu nhập | Đã có từ 0206 | SD33 |

Đơn chuyển sang ngày khác: mở Chi tiết đơn đổi như loại đầu.

Báo cáo ngày (SD34) liệt kê khoản ghi sau khi kiểm, chạm một dòng thì mở đúng màn sửa của khoản đó.

- Đổi thành Trước: khoản đó vào số lẽ ra lúc kiểm, không cộng, trừ vào két thêm lần nữa.
- Đổi mà két lệch nhiều hơn thì bảng báo trước số lệch mới, vẫn cho lưu.
- Két hết lệch thì việc két lệch ở Cần xử lý tự mất.

Không có nút: Bàn giao tiền cuối ca (làm trên tiền đang có trong két), két đầu ngày (luôn trước), tiền nhân viên bù (gắn với lần đếm), chuyển khoản, đơn tặng, chi không lấy từ két. Nhân viên bù thành dư thì trả lại như 0206.

## Cần Tùng duyệt

- **C1.** Chỉ chủ cơ sở và admin đổi được. Nhân viên nhìn thấy khoản nào đã đổi, ai đổi, nhưng không bấm được.
- **C2.** Đổi được trong 7 ngày, giống hạn chủ sửa các bản ghi khác. Không bắt ghi lý do.

## Cách làm (dự kiến)

- Bảng chỉ thêm `cash_timing_marks`: loại bản ghi, id, cơ sở, ngày, `before_count`, người đổi, giờ đổi; dòng mới nhất có hiệu lực. Hàm `fn_mark_cash_timing` tự kiểm quyền và hạn.
- Cộng vào kết quả lúc kiểm qua `_cash_diff_count`, `_cash_calc`, bỏ khỏi danh sách sau khi kiểm ở `_cash_after_count`; `_cash_after_count` phải trả từng lần giao tiền thay vì gộp một số.
- Phần tiền của đơn: số tiền mặt đổi sau lúc kiểm, tính lại từ đơn, không lưu số cứng. Sửa đơn sinh đơn mới thì dấu chuyển theo.
- Bàn giao và két đầu hôm sau dùng cùng cách tính. Làm sau khi PR 299, 302 đã lên vì cùng sửa phần két.

## Kiểm tra

Mỗi loại khoản với cả hai chiều đổi, đổi rồi đổi lại, đổi sau khi đã bàn giao, có tiền bù, nhân viên gọi hàm bị chặn, quá 7 ngày bị chặn, ngày không ai đổi giữ nguyên số. Dựng lại Gò Dầu 10/12 trên DB kiểm thử: thừa 32.000 thành thừa 5.000.
