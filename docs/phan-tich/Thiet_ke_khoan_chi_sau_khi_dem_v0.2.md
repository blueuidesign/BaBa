# Khoản chi nhớ ra sau khi đếm két · v0.2 · 23/12/2026 · ĐÃ DUYỆT, đã code (0206)

Việc 24. Hà chuyển tin nhắn của Loan; Tùng 23/12 16:41: "tạo luồng xử lý đi". 16:52: "đồng ý với đề xuất của bạn, design nhé". Màn: SD01–SD14.

Bản 0.2 thêm SD09–SD14 cho ba điểm vừa duyệt: két thành thừa, chủ nhận thông báo, trả lại tiền bù dư; và màn Nhập hàng.

## Vấn đề
App lấy giờ **ghi** khoản chi làm giờ **lấy tiền**. Khoản lấy trước lúc đếm mà ghi sau thì bị tính sai hai lần: két vẫn báo thiếu, và số tiền trong két bị trừ thêm.

Phan Văn Hớn 21/12: két đầu 327.000 + bán 50.300 = 377.300; Loan đếm 317.000 lúc 12:37, báo thiếu 60.300. Dây gai 60.000 ghi lúc 12:38. Tính đúng: 377.300 − 60.000 = 317.300, chỉ thiếu 300.

Từ 14/12 tới 23/12 có 5 khoản chi từ két ở các chi nhánh, 1 khoản rơi vào lỗi này (kể cả khoản đã hủy).

## Cách làm
1. **Chặn từ đầu (SD01, SD02).** Kiểm tiền thấy thiếu thì hỏi ngay "Có khoản nào lấy từ két mà chưa ghi không?", ghi được tại chỗ, số đang nhập giữ nguyên. Khoản ghi trước khi lưu báo cáo thì cách tính hiện nay đã đúng.
2. **Đã lưu rồi mới nhớ (SD03–SD05).** Màn ghi chi hỏi "Lấy tiền ra trước hay sau khi đếm két?" và cho thấy kết quả của từng lựa chọn.
3. **Nói rõ việc sau khi kết ca (SD06, SD08).** Màn lưu xong và báo cáo ghi: bán hay chi thêm thì chỉ cần ghi đơn hoặc khoản chi, không làm lại báo cáo.

## Quy tắc (Tùng duyệt 23/12 16:52)
- **T1. Khi nào hỏi.** Chỉ hỏi khi khoản chi lấy từ két và ngày chi đó đã đếm két. Không chọn sẵn, phải chọn mới lưu được. Áp dụng cho nhân viên và chủ, cả Nhập hàng trả bằng tiền két (SD13). Ghi nhiều khoản một lần thì một câu trả lời dùng chung.
- **T2. Chọn Trước khi đếm.** Khoản chi được đưa vào kết quả lúc đếm, không trừ két lần nữa. Nhân viên tự chọn, không chờ chủ duyệt. Chủ nhận thông báo (SD10), báo cáo giữ cả số thiếu trước khi ghi bù. Hết thiếu (còn trong mức 1.000 đ) thì việc két lệch ra khỏi Cần xử lý.
- **T3. Chọn Sau khi đếm.** Như app đang chạy: kết quả lúc đếm giữ nguyên, trừ vào tiền đang có trong két.
- **T4. Đã bù tiền rồi mới nhớ khoản chi .** Chưa bàn giao thì nhân viên lấy lại phần bù dư từ két, app trừ khỏi két, báo cáo ghi cả lần bù và lần lấy lại (SD07, SD14). Đã bàn giao thì app báo chủ trả lại phần dư, nhân viên không tự lấy (SD11); chủ bấm Đã trả lại (SD12). Sửa hoặc hủy khoản chi trước khi chủ trả thì yêu cầu trả lại tự bỏ.
  - **Đã duyệt (Tùng 23/12 17:00):** chủ trả lại bằng tiền mặt của quỹ chủ cơ sở, két chi nhánh không đổi. Lý do: lúc nhận bàn giao, phần bù dư đã được cộng vào tiền mặt của quỹ (0204); không trừ ra thì lần kiểm quỹ sau sẽ thiếu đúng số đó.
- **T5. Chọn Trước mà két thành thừa hơn 1.000 đ.** App cảnh báo ngay lúc chọn; vẫn lưu thì phải ghi lý do và vào Cần xử lý, như quy tắc két thừa hiện có (SD09).
- **T6. Dữ liệu cũ giữ nguyên.** Khoản ghi trước khi có tính năng này vẫn tính là sau khi đếm.

Giữ quy tắc Tùng đã duyệt 13/12 (S8): khoản ghi trước lúc đếm mà sau đó mới sửa số hoặc hủy thì vẫn nằm ở phần Sau khi đếm.

## Lỗi tìm thấy trong lúc tra, sửa cùng lần này
Khoản chi từ két ghi sau lúc đếm hiện không mang giờ, app gom thành một dòng "Chi từ két tăng". Vì vậy khoản chi ghi **sau** khi đã bàn giao bị tính như trước bàn giao: báo cáo ghi nhầm "Đã gộp vào bàn giao", và Cần xử lý có thể báo oan nhân viên đưa chủ nhiều hơn két. Tìm ra khi đọc `_cash_after_count`, `_cash_after_until`; từ 14/12 chưa có ca thật nào. Cách sửa: liệt kê từng khoản kèm tên và giờ (SD06).

## Khi code
- DB: cột mới `before_count` (null = như cũ) ở `expenses` và `purchases`. Khoản `before_count` ghi sau giờ đếm được cộng vào kết quả lúc đếm theo cách của `_cash_fix_d` (0173), nên Cần xử lý, Hao hụt, Tổng quan chuỗi, Báo cáo nhân viên cùng đổi theo. `fn_edit_expense`, `fn_edit_purchase` phải giữ câu trả lời cũ. Tính theo két đã trả (`till_outlet_id`), vì chi phí bếp có thể lấy từ két chi nhánh.
- Máy chủ chặn khi thiếu câu trả lời, không chỉ chặn trên màn hình.
- Phần bù dư (T4) ghi thành bản ghi riêng, không sửa đè `cash_topup_vnd`. Lần chủ trả lại là một loại tiền ra mới của quỹ nên phải thêm vào `_fund_items`.
- Kiểm tra: ca 21/12 ra thiếu 300 và trong két 317.000; chọn Sau; két đang khớp mà chọn Trước; đã bù; đã bàn giao; ghi bù hôm sau; ghi lại báo cáo (không tính khoản chi hai lần); sửa rồi hủy khoản chi.
- Giới hạn: khoản chi sau khi đếm vẫn lấy giờ ghi để biết trước hay sau bàn giao.

## Câu hỏi còn treo (không chặn thiết kế)
60.000 đ dây gai ngày 21/12 là mua mới hay trả lại tiền Hà ứng ngày 18/12? Dữ liệu chỉ có hai khoản cùng tên, cùng số tiền, không ghi quan hệ giữa chúng. Nếu tiền có ra khỏi két thật: sau khi có tính năng, ghi lại khoản đó và chọn Trước khi đếm.
