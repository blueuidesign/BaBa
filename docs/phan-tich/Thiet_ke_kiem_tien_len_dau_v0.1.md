# Kiểm tiền lên đầu Ghi cuối ngày · v0.1 · 24/12/2026

Nguồn: Tùng 24/12 09:43 (việc 26). Trạng thái: **chờ duyệt, chưa code**. Màn KF01–KF04.

## Kết luận

Đổi thứ tự thôi thì chưa đủ. App đang lấy giờ bấm Lưu làm giờ đếm két. Kiểm tiền lên đầu thì hai giờ này cách xa nhau, đơn tiền mặt bán ở giữa sẽ làm két báo thiếu oan. Phải lưu thêm giờ đếm.

Dữ kiện (Gò Dầu, Phan Văn Hớn, 09–23/12, 20 lần ghi cuối ngày ngay trong ngày): 6 lần có đơn tiền mặt ghi trong 30 phút trước khi lưu; 2 lần có giao tiền; 0 lần có khoản chi từ két. App chưa lưu giờ đếm nên không biết chính xác bao nhiêu đơn nằm sau lúc đếm.

## Quy tắc chờ duyệt

- **Đ1. Thứ tự:** Kiểm tiền → Chai hủy → Chai tồn → Hủy hàng hỏng → Kiểm nguyên liệu tồn (ngày phải kiểm) → Xác nhận. Áp dụng mọi chi nhánh, cả khi ghi bù, sửa, xem lại.
- **Đ2. Giờ đếm:** app nhớ giờ đếm. Đơn tiền mặt ghi sau giờ đó không làm lệch kết quả đếm, tự cộng vào két, không phải đếm lại.
- **Đ3. Chi từ két, giao tiền ghi giữa lúc đếm và lúc lưu:** app nhắc xem lại Kiểm tiền, vì tiền có thể đã rời két trước hoặc sau lúc đếm. Người ghi đếm lại thì lấy giờ đếm mới.

Không đổi: giờ mở Ghi cuối ngày, cách đếm, bù tiền, lý do lệch, bước Bàn giao tiền.

## Cách làm khi được duyệt

- Migration (chỉ thêm): `day_ends.cash_counted_at timestamptz`, null = bản cũ, coi như đếm lúc lưu. Số chụp tiền mặt lấy tại giờ đếm. Các hàm đang dùng `created_at` làm giờ đếm (`_cash_after_count`, `_count_of`, `_late_expenses`, `fn_before_count_info`, `fn_cash_record`, bàn giao…) chuyển sang `coalesce(cash_counted_at, created_at)`; máy chủ chặn giờ đếm ở tương lai hoặc khác ngày.
- App: `partOrder`, thanh bước, nút quay lại và Tiếp, `DayEndView`, bản lưu tạm giữ giờ đếm; bản tạm cũ vẫn mở được.
- Dùng chung hàm với đợt 2 của việc 24 (ghi muộn đơn, giao tiền): việc nào code sau phải gộp `main` trước.

## Kiểm tra

Chỉ ở Bếp test, Test - Hạ Long, Hồng Gai. Đếm 390.000 lúc 10:24, bán tiền mặt 27.000 lúc 10:31, lưu 10:41: kết quả phải là khớp, két 417.000. Thêm ca: đánh dấu tiền mặt, hủy đơn ở giữa; khoản chi ở giữa; ghi bù; bản ghi cũ giữ nguyên số.
