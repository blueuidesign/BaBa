# Xem các đơn của từng khách · thiết kế v0.1 (31/12/2026)

Trạng thái: **Tùng duyệt 31/12/2026 21:30, đã code (0238, PR 339).** Màn KQ18–KQ21 ở canvas phần 2. Tên khách, số trên hình là số mẫu.

## Yêu cầu gốc (Tùng 31/12/2026 21:07, kèm ảnh thẻ Khách mua nhiều đơn nhất)

> Cho xem chi tiết từng dòng này trong app nhé xem mua những đơn gì

## App đang có gì

- Chạm đúng vào tên khách ở thẻ này thì mở được trang khách (`/khach-hang/:id`), nhưng dòng không có dấu hiệu bấm được.
- Trang khách chỉ hiện 20 đơn gần nhất, không cộng theo món, không có tổng tiền, và gộp mọi thời gian nên không khớp số đơn trong kỳ của báo cáo.

## Màn

| Mã | Nội dung |
|---|---|
| KQ18 | Thẻ Khách mua nhiều đơn nhất: cả dòng bấm được, có mũi tên |
| KQ19 | Trang khách, mở từ báo cáo: chọn sẵn đúng kỳ và chi nhánh đang xem. Số đơn, số phần, tổng tiền; món đã mua; từng đơn, chạm vào mở chi tiết đơn |
| KQ20 | Từ trước tới nay; khách chung thì lọc được theo chi nhánh; đơn nhóm theo tháng |
| KQ21 | Kỳ đang chọn chưa có đơn |

## Quy tắc

- Số đơn, số phần trong kỳ phải bằng đúng số ở dòng báo cáo vừa chạm: cùng chi nhánh, cùng kỳ, bỏ đơn hủy và đơn tặng.
- Đơn tặng vẫn hiện trong danh sách, ghi rõ là không tính vào số trên (giống Đơn gần đây hiện nay).
- Tổng tiền = cộng `total_vnd` (đã trừ giảm giá).
- Mở từ trang Khách hàng thì mặc định Từ trước tới nay.
- Đơn của chi nhánh khác chi nhánh đang chọn chưa mở được chi tiết, vẫn thấy món và tiền (như hiện nay).
- Phần Đã gộp từ, nút Gộp với khách khác, ngày khách đồng ý cho lưu: giữ, nằm dưới danh sách đơn.

## Đã chốt

- Đ1. Nhân viên có thấy Tổng tiền của khách không. Nhân viên hiện đã thấy tiền từng đơn của khách ở chi nhánh mình, chưa thấy con số cộng lại. Tùng 31/12 21:30: có ("Code đi, nhân viên cũng thấy"), chỉ tính chi nhánh mình.
