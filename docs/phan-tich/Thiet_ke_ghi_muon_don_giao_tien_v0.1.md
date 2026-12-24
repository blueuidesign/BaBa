# Hỏi trước hay sau khi đếm két: đơn bán, giao tiền · v0.1 · 23/12/2026 · KHÔNG LÀM (Tùng 24/12)

> Tùng 24/12 09:13 thấy cách này làm quy trình phức tạp; 10:38 chốt nhân viên giữ như hiện nay. Thay bằng `Thiet_ke_chu_doi_truoc_khi_kiem_v0.1.md`: chỉ chủ đổi khi cần. Bản vẽ SD15–SD26 đã gỡ khỏi canvas, còn trong lịch sử git.

Việc 24, đợt 2. Tùng 23/12 22:28: "ok áp dụng cho cả 5 trường hợp trên". Đợt 1 (khoản chi, nhập hàng) đã chạy ở 0206, xem `Thiet_ke_khoan_chi_sau_khi_dem_v0.2.md`. Màn SD15–SD26.

## Vấn đề gốc

App chỉ biết giờ ghi. Ghi sau khi đếm két thì app tưởng tiền vào, ra két sau khi đếm. Gò Dầu 10/12: đếm lúc 18:51 thừa 32.000 đ, trong đó 27.000 đ là đơn #4, tới 20:05 mới đánh dấu tiền mặt. Nhưng không thể tự coi mọi đơn như vậy là "trước": Gò Dầu 11/12 có đơn 25.000 đ mà tiền vào két sau khi đếm thật. Vì vậy phải hỏi.

## Quy tắc chung (giữ như đợt 1)

- Chỉ hỏi khi két của ngày đó đã đếm và có tiền mặt thay đổi. App không chọn sẵn. Chưa chọn thì chưa lưu được, máy chủ cũng chặn.
- **Trước khi đếm:** tiền vào kết quả lúc đếm, không cộng, trừ vào két thêm lần nữa.
- **Sau khi đếm:** kết quả lúc đếm giữ nguyên, tiền trong két cộng, trừ như bình thường.
- Chọn Trước mà két lệch nhiều hơn và vượt mức bỏ qua (1.000 đ): báo có thể chọn nhầm, bắt buộc lý do, chủ thấy ở Cần xử lý (SD19).
- Nhân viên đã bù tiền thiếu mà nay thành bù dư: trả lại như đợt 1.
- Chọn Trước thì chủ nhận thông báo. Báo cáo ghi rõ khoản nào ghi bù, lúc mấy giờ (SD26).
- Dữ liệu đã ghi trước khi bật giữ nguyên cách tính cũ. Có cờ để tắt.

## Từng việc

| Việc | Câu hỏi | Màn |
|---|---|---|
| 1. Đánh dấu tiền mặt (Hóa đơn, Chi tiết đơn) | Khách trả tiền trước hay sau khi đếm két? | SD15–SD17 |
| 2. Ghi đơn mới, chọn Tiền mặt | Đơn này bán lúc nào? Vừa bán xong / Đã bán trước khi đếm. Lưu mà chưa chọn cách nhận tiền thì chưa hỏi, tới lúc đánh dấu mới hỏi | SD18, SD19 |
| 3a. Sửa đơn làm tiền mặt đổi (đổi món, giảm giá, tiền mặt ↔ chuyển khoản, đơn tặng) | Vì sao tiền mặt đổi? Ghi sai từ đầu (= trước) / Vừa trả lại khách, Vừa thu thêm (= sau) | SD20 |
| 3b. Hủy đơn tiền mặt | Tiền của đơn này ra sao? Lúc đếm không có tiền này (= trước) / Vừa trả lại khách (= sau) | SD21 |
| 3c. Đổi ngày bán | Hỏi theo két của ngày chuyển tới. Ngày cũ: đơn vốn không thuộc ngày đó nên tự tính như ghi sai từ đầu. Chọn nhiều đơn thì trả lời một lần cho tất cả | SD25 |
| 4. Giao tiền cho chủ | Đưa chủ trước hay sau khi đếm két? Thêm ô Đưa ngày nào | SD22 |
| 5. Chủ giao tiền cho chi nhánh | Đưa chi nhánh trước hay sau khi đếm két? Thêm ô Đưa ngày nào. Chủ trả lời; nhân viên thấy câu trả lời lúc xác nhận, sai thì chủ hủy phiếu ghi lại | SD23, SD24 |

**Không hỏi:**
- Bàn giao tiền cuối ca (`/giao-tien-chu`): luôn làm trên tiền đang có trong két.
- Sửa, hủy một đơn mà tiền của nó vốn đã tính là vào sau khi đếm: phần đổi cũng tính sau.
- Đơn chuyển khoản, đơn tặng, sửa đơn mà tiền mặt không đổi.

## Cần Tùng duyệt

- **U1. Nhân viên được ghi bù lần đưa tiền cho chủ của ngày trước**, trong 7 ngày. Hiện máy chủ chỉ cho nhân viên ghi của hôm nay khi ngày đó đã ghi cuối ngày. Lần ghi bù vẫn chờ chủ bấm đã nhận.
- **U2. Phiếu chủ giao tiền chọn được ngày trước**, trong 7 ngày. Hiện luôn là hôm nay.
- **U3. Đổi ngày bán cũng hỏi** (3c). Tùng nói "sửa, hủy đơn", đổi ngày là một kiểu sửa.
- Tùng 12/12 20:35 "đơn đánh dấu sau khi đếm luôn là tiền vào két sau" được thay bằng câu trả lời của người ghi (đã duyệt 22:28).

## Cách làm (dự kiến)

- Bảng mới chỉ thêm `order_count_answers`: đơn, cơ sở, ngày, số tiền mặt đổi, `before_count`, lý do, người ghi. Sửa, hủy, đổi ngày mỗi lần thêm một dòng. Tổng các dòng Trước cộng vào lẽ ra lúc đếm và trừ khỏi danh sách sau khi đếm (`_cash_after_count`, `_cash_calc`, `_cash_bu`).
- `cash_handovers.before_count`, `cash_gives.before_count` (dữ liệu cũ null), `cash_gives.business_date` nhận từ app.
- Lần đưa chủ ghi Trước không được tính là lần giao sau lúc đếm (`_handover_avail`, bàn giao, két đầu hôm sau).
- Đơn đang chờ gửi vì mất mạng (`src/lib/queue.ts`) giữ câu trả lời trong payload. Két vừa được đếm trong lúc chờ gửi thì không để đơn kẹt: lưu đơn, rồi hỏi lại trên máy.
- Quỹ chủ cơ sở (0204): giờ tiền vào, ra quỹ không đổi.

## Cách kiểm tra

Kiểm thử DB cho từng việc với cả hai câu trả lời, thiếu câu trả lời bị chặn, đơn sửa nhiều lần, hủy sau khi đã trả lời, bù dư, ngày cũ giữ nguyên số. Dựng lại Gò Dầu 10/12: chọn Trước thì còn thừa 5.000 đ.
