# Chủ đổi một khoản thành "trước khi kiểm tiền" · v0.1 · 24/12/2026 · ĐÃ DUYỆT 24/12 11:06, ĐÃ CODE (0212, PR 298)

Việc 24. Tùng 24/12 10:38: "đối với chủ thì nên có tính năng linh hoạt cho đánh dấu là trước khi kiểm tiền, đối với cả mấy trường hợp". Màn SD27–SD36.

## Vấn đề

App lấy giờ ghi làm giờ tiền vào, ra két. Nhân viên ghi muộn thì két lúc kiểm bị báo thừa hoặc thiếu. Nhân viên không bị hỏi và cũng không được chọn "trước khi kiểm" (Tùng 24/12 10:38, 10:46), vì màn Kiểm tiền đã nhắc trước khi đếm. Chủ cần sửa lại được khi biết rõ.

## Cách dùng

Nút nằm ở màn sửa của từng loại (Tùng 24/12 10:40: "phải ở từng chỗ sửa thông tin của từng loại"). Thẻ ghi "Sau khi kiểm tiền · Đổi", bấm vào chọn Trước hoặc Sau, thấy ngay kết quả két, rồi Lưu. Thẻ chỉ hiện khi khoản là tiền mặt trong két và được ghi, đổi sau lúc kiểm của ngày đó.

| Loại | Chỗ sửa | Tình trạng | Màn |
|---|---|---|---|
| Đơn đánh dấu tiền mặt muộn, đơn ghi bù | Chi tiết đơn | Thêm | SD27, SD28 |
| Sửa đơn làm tiền mặt đổi | Sửa đơn, và Chi tiết đơn sau khi sửa | Thêm | SD29 |
| Hủy đơn tiền mặt | Chi tiết đơn đã hủy | Thêm | SD30 |
| Nhân viên giao tiền chủ | Chi tiết bản ghi ở Lịch sử tiền mặt | Thêm | SD31 |
| Chủ giao tiền chi nhánh | Chi tiết bản ghi ở Lịch sử tiền mặt | Thêm | SD32 |
| Khoản chi từ két | Sửa khoản chi | Đã có từ 0206, nay chỉ chủ | SD33 |
| Nhập hàng từ két | Sửa phiếu nhập | Đã có từ 0206, nay chỉ chủ | SD33 |

Đơn chuyển sang ngày khác: mở Chi tiết đơn đổi như loại đầu.

Báo cáo ngày (SD34) liệt kê khoản ghi sau khi kiểm, chạm một dòng thì mở đúng màn sửa của khoản đó.

- Đổi thành Trước: khoản đó vào số lẽ ra lúc kiểm, không cộng, trừ vào két thêm lần nữa.
- Đổi mà két lệch nhiều hơn thì bảng báo trước số lệch mới, vẫn cho lưu.
- Két hết lệch thì việc két lệch ở Cần xử lý tự mất.

Không có nút: Bàn giao tiền cuối ca (làm trên tiền đang có trong két), két đầu ngày (luôn trước), tiền nhân viên bù (gắn với lần đếm), chuyển khoản, đơn tặng, chi không lấy từ két. Nhân viên bù thành dư thì trả lại như 0206.

Ở màn Sửa đơn, Sửa khoản chi, Sửa phiếu nhập (Tùng 24/12 10:49): chủ đổi riêng trước/sau rồi lưu được, không cần đổi số tiền hay món. Khoản cũ chưa có câu trả lời (`before_count` null) mà ghi sau lúc kiểm, còn trong 7 ngày, cũng đổi được.

## Nhân viên (SD35, SD36)

- Ghi khoản chi, nhập hàng từ két sau khi kiểm: không còn câu hỏi, app tính là sau khi kiểm. Màn ghi rõ két đã kiểm lúc mấy giờ và nhờ chủ sửa nếu đã chi từ trước.
- Xem đơn: thấy đang tính là trước hay sau, ai đổi, không có nút Đổi.
- Sửa khoản mà chủ đã đổi thành Trước, cùng két, cùng ngày: giữ dấu của chủ.
- Câu trả lời nhân viên đã chọn trước khi lên bản này giữ nguyên.

## Quy tắc

- **C1.** Chỉ chủ cơ sở và admin chọn được "trước khi kiểm" (Tùng 10:46). Máy chủ chặn.
- **C2.** Đổi được trong 7 ngày, không bắt ghi lý do (đề xuất 10:42, Tùng không ý kiến).

## Cách làm

- Bảng chỉ thêm `cash_timing_marks`: loại bản ghi, id, cơ sở, ngày, `before_count`, người đổi, giờ đổi; dòng mới nhất có hiệu lực. Hàm `fn_mark_cash_timing` tự kiểm quyền và hạn.
- `_before_pick`: người gọi không quản lý được cơ sở thì luôn trả `false`, không báo lỗi, để máy còn bản app cũ vẫn lưu được. `_before_edit`: nhân viên sửa thì giữ `before_count` cũ.
- `fn_before_count_info` trả thêm quyền, `BeforeCountAsk` hiện câu hỏi cho chủ, hiện dòng nhắc cho nhân viên.
- Cộng vào kết quả lúc kiểm qua `_cash_diff_count`, `_cash_calc`, bỏ khỏi danh sách sau khi kiểm ở `_cash_after_count`; `_cash_after_count` phải trả từng lần giao tiền thay vì gộp một số.
- Phần tiền của đơn: số tiền mặt đổi sau lúc kiểm, tính lại từ đơn, không lưu số cứng. Sửa đơn sinh đơn mới thì dấu chuyển theo.
- Bàn giao và két đầu hôm sau dùng cùng cách tính. PR 299 cùng sửa các hàm này: bản nào lên sau phải viết lại từ hàm của bản lên trước.

## Khác lúc thiết kế

- Đơn đã đổi thành Trước thì không còn nằm ở dòng "Chưa nhận tiền lúc đếm" của báo cáo ngày.
- Khoản chi ở báo cáo ngày mở chi tiết khoản chi, có nút "Sửa, hủy khoản chi" mở thẳng bảng sửa (trước đây về danh sách Chi phí).
- Giới hạn: lần giao chủ lớn hơn tiền đang có trong két vẫn bị chặn lúc ghi, nên chưa có gì để đổi; phải Đếm lại rồi Thêm lần giao.

## Kiểm tra

Mỗi loại khoản với cả hai chiều đổi, đổi rồi đổi lại, đổi sau khi đã bàn giao, có tiền bù, nhân viên gọi hàm bị chặn, quá 7 ngày bị chặn, ngày không ai đổi giữ nguyên số. Dựng lại Gò Dầu 10/12 trên DB kiểm thử: thừa 32.000 thành thừa 5.000.
