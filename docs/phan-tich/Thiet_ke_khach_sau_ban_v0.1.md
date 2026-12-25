# Ghi số điện thoại, ngày sinh khách cũ ở màn xác nhận sau khi lưu đơn · v0.1

25/12/2026 · **Tùng duyệt 25/12 09:22, đã code** · Màn KQ13–KQ17 (canvas thiết kế phần 2)

## Vì sao

Sáng 25/12 có 66 hồ sơ khách ở các chi nhánh thật, chưa hồ sơ nào có số điện thoại hay ngày sinh. Trong 14 ngày 11–24/12, 86 trên 203 đơn có gắn khách. Lúc vừa lưu đơn là lúc khách còn đứng đó để hỏi.

## Cách chạy

1. Lưu đơn có gắn khách mà hồ sơ thiếu số điện thoại hoặc ngày sinh: hộp "Đã lưu đơn" có thêm ô khách và nút thêm phần còn thiếu (KQ13, KQ17).
2. Đơn đã lưu trước đó, nên bỏ qua thì đơn không bị ảnh hưởng. Hộp này tự đóng sau 30 giây (Tùng 25/12 09:23; bình thường 5 giây); bấm nút thêm thì ngừng đếm.
3. Màn điền (KQ14): số điện thoại, ngày sinh, ô khách đồng ý. Quy tắc kiểm như màn sửa khách (0217).
4. Lưu xong quay lại hộp "Đã lưu đơn" với thông tin mới (KQ16).
5. Không hiện ô này: khách lẻ, khách đã đủ thông tin, đơn đang chờ gửi vì mất mạng, cờ `customers_on` tắt.

Nút thêm thông tin ở Rà soát đơn (trước khi lưu, đã có từ 0217) giữ nguyên.

## Đã duyệt

- **S1.** Hiện sau mỗi đơn của khách còn thiếu, cho tới khi đủ cả hai. Không có lựa chọn "đừng hỏi khách này nữa".
- **S2.** Số vừa gõ đã thuộc khách khác (KQ15): không lưu số đó, không tự chuyển đơn, không tự gộp. Cùng một người thì chủ gộp ở trang Khách hàng.

## Khi code

Không cần migration: dùng `fn_save_customer`, `fn_customer_by_phone`. Sửa `src/pages/Order.tsx` (hộp `saved`, bộ đếm giờ) và thêm kiểu gọn cho `src/components/CustomerSheet.tsx`. `fn_post_order` không trả mã khách, nên tên vừa gõ mới phải tìm lại hồ sơ theo tên sau khi tải lại danh sách.
