# Kiểm tiền lên đầu Ghi cuối ngày · v0.2 · 24/12/2026

Nguồn: Tùng 24/12 09:43 và 09:58 (việc 26). Trạng thái: **chờ duyệt bản 2, chưa code**. Màn KF01–KF05.

## Tùng đã chốt (24/12 09:58)

- **Thứ tự:** Kiểm tiền → Chai tồn → Chai hủy → Hủy hàng hỏng → Kiểm nguyên liệu tồn (ngày phải kiểm) → Xác nhận.
- **Không lưu tạm phần kiểm tiền.** Mỗi lần thoát màn Ghi cuối ngày đều phải kiểm lại tiền, không giữ số cũ.

## Bỏ so với v0.1

Bỏ việc lưu giờ đếm két riêng (cột `cash_counted_at`) và quy tắc tự cộng đơn bán sau khi đếm. Thoát ra là đếm lại, nên trên cùng một máy không còn cảnh đếm xong đi bán rồi quay lại lưu số cũ.

## Chờ Tùng duyệt

- **Máy khác ghi vào két giữa lúc đếm và lúc lưu** (vd chủ đánh dấu tiền mặt cho một đơn): app chưa cho lưu, chỉ rõ khoản nào, bắt đếm lại tiền. Các phần khác giữ nguyên.

## Cách hiểu đã báo Tùng

- Lưu tạm của các phần khác (chai, hàng hỏng, nguyên liệu) giữ như cũ (Tùng 22/12 14:47, 20:51).
- Mở đơn từ link trong màn Kiểm tiền cũng là thoát, quay lại phải đếm lại.
- Báo cáo đã lưu mà mở ra sửa thì vẫn hiện số tiền đã lưu, vì đó không phải số lưu tạm.
- Sữa lẻ hôm trước chuyển từ bước Chai hủy sang bước Chai tồn, vì chọn "Tồn sang ngày mai" thì phần đó điền sang Sữa lẻ hôm nay, mà Chai tồn nay đứng trước.

## Cách làm khi được duyệt

- App: `partOrder`, thanh bước, nút quay lại và Tiếp, `DayEndView`, màn Xác nhận theo thứ tự mới. `DayDraftForm` bỏ `cash`, `cashReason`, `way`, `topupRaw`, `countDone`, `note`; đọc bản tạm thì bước 4 luôn chưa xong, bản tạm cũ cũng bỏ các số này.
- Máy chủ (migration chỉ thêm): app gửi số lẽ ra trong hộp đã thấy lúc đếm; `fn_post_day_end`, `fn_edit_day_end` so với số hiện tại, khác thì từ chối kèm lời báo. App cũ không gửi thì chạy như trước.

## Kiểm tra

Chỉ ở Bếp test, Test - Hạ Long, Hồng Gai: thoát bằng nút X, quay lại, mở link đơn, tắt app thì tiền phải trống, phần khác còn; máy khác ghi đơn, khoản chi, giao tiền giữa chừng thì không lưu được cho tới khi đếm lại; sửa báo cáo cũ; ghi bù; ngày không kiểm nguyên liệu.
