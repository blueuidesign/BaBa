# Kiểm tiền lên đầu Ghi cuối ngày · v0.3 · 24/12/2026

Nguồn: Tùng 24/12 09:43, 09:58, 10:03 (việc 26). Trạng thái: **Tùng duyệt 24/12 10:07, đã code (0210, PR 302), lên app 24/12 theo lời Tùng 10:39**. Màn KF01–KF07.

## Tùng đã chốt (24/12 09:58)

- **Thứ tự:** Kiểm tiền → Chai tồn → Chai hủy → Hủy hàng hỏng → Kiểm nguyên liệu tồn (ngày phải kiểm) → Xác nhận.
- **Không lưu tạm phần kiểm tiền.** Mỗi lần thoát màn Ghi cuối ngày đều phải kiểm lại tiền, không giữ số cũ.

- **Ô nhắc nền vàng ở màn Kiểm tiền** (24/12 10:03), hỏi: "Bạn đã ghi đủ chi phí chưa?" và "Bạn đã đánh dấu đủ tiền mặt đã nhận cho từng đơn chưa?".

## Ô nhắc vàng (KF01, KF06, KF07)

- Nằm trên cùng, trước ô gõ số tiền, luôn hiện. Mỗi câu kèm số thật trong ngày (đã ghi mấy khoản chi, còn mấy đơn chưa đánh dấu) để không thành câu chữ đọc lướt. Không hiện số tiền trước khi đếm.
- Nút mở bảng ngay tại chỗ (`ExpenseSheet` có sẵn; bảng đánh dấu đơn làm mới), không thoát màn nên số đã đếm không mất. Các link sang Hóa đơn ở phần "Không khớp thì làm lần lượt" cũng đổi sang bảng này.
- Chỉ nhắc, không khóa nút Tiếp theo, vì có đơn khách chưa trả tiền thật.

## Dữ kiện (production, chỉ đọc; Gò Dầu và Phan Văn Hớn, 09–23/12, 20 lần lưu cùng ngày)

- 5/20 lần lúc đếm còn đơn chưa đánh dấu.
- 6/20 lần có đơn tiền mặt ghi trong 30 phút trước khi lưu: ở thứ tự mới có thể phải đếm lại.
- 4/20 lần có đơn tiền mặt mới ghi sau khi lưu: vẫn xử lý bằng danh sách "thay đổi sau khi đếm" (0171).

## Bỏ so với v0.1

Bỏ việc lưu giờ đếm két riêng (cột `cash_counted_at`) và quy tắc tự cộng đơn bán sau khi đếm. Thoát ra là đếm lại, nên trên cùng một máy không còn cảnh đếm xong đi bán rồi quay lại lưu số cũ.

## Máy khác ghi vào két (duyệt 24/12 10:07)

- **Máy khác ghi vào két giữa lúc đếm và lúc lưu** (vd chủ đánh dấu tiền mặt cho một đơn): app chưa cho lưu, chỉ rõ khoản nào, bắt đếm lại tiền. Các phần khác giữ nguyên.

## Cách hiểu đã báo Tùng

- Lưu tạm của các phần khác (chai, hàng hỏng, nguyên liệu) giữ như cũ (Tùng 22/12 14:47, 20:51).
- Bấm sang màn Hóa đơn là thoát, quay lại phải đếm lại; vì vậy v0.3 cho đánh dấu đơn ngay trong màn Kiểm tiền.
- Chuyển sang app khác (nghe máy, Zalo) mà màn còn mở thì không tính là thoát; điện thoại tự tải lại app thì phải đếm lại.
- Báo cáo đã lưu mà mở ra sửa thì vẫn hiện số tiền đã lưu, vì đó không phải số lưu tạm.
- Sữa lẻ hôm trước chuyển từ bước Chai hủy sang bước Chai tồn, vì chọn "Tồn sang ngày mai" thì phần đó điền sang Sữa lẻ hôm nay, mà Chai tồn nay đứng trước.

## Cách làm

- App: `partOrder`, thanh bước, nút quay lại và Tiếp, `DayEndView`, màn Xác nhận theo thứ tự mới. `DayDraftForm` bỏ `cash`, `cashReason`, `way`, `topupRaw`, `countDone`, `note`; đọc bản tạm thì bước 4 luôn chưa xong, bản tạm cũ cũng bỏ các số này.
- Máy chủ (migration chỉ thêm): app gửi số lẽ ra trong hộp đã thấy lúc đếm; `fn_post_day_end`, `fn_edit_day_end` so với số hiện tại, khác thì từ chối kèm lời báo. App cũ không gửi thì chạy như trước.

## Kiểm tra

Chỉ ở Bếp test, Test - Hạ Long, Hồng Gai: thoát bằng nút X, quay lại, mở link đơn, tắt app thì tiền phải trống, phần khác còn; máy khác ghi đơn, khoản chi, giao tiền giữa chừng thì không lưu được cho tới khi đếm lại; sửa báo cáo cũ; ghi bù; ngày không kiểm nguyên liệu.
