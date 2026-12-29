# Tặng quà mỗi đơn · thiết kế v0.1 (23/12/2026)

Trạng thái: **Tùng duyệt 23/12/2026 22:36, đã code ở 0208 (PR 297).** Số phần quà mỗi chi nhánh và giá vốn một phần: Tùng chưa cho. Màn TQ01–TQ06, canvas https://claude.ai/artifact/GDzCYTyrA1Zi2VkVFJDWYa. Số trên hình là số mẫu.

Từ 29/12/2026 (0234, Tùng 21:20, 21:32): mỗi đơn chọn được số phần quà từ 0 tới 99 bằng nút −, + ở Rà soát đơn và Sửa đơn, mặc định 1. Chỗ nào dưới đây ghi công tắc bật, tắt thì theo dòng này (TQ14–TQ15).

## Yêu cầu gốc (Tùng, 23/12/2026 22:24)

> làm chương trình tặng quà cho mỗi đơn, mỗi đơn sẽ được một phần quà này. hiện ra ở màn review lại đơn trước khi lưu, ô nhỏ thôi, design trước, có hiện ảnh này nhưng nhỏ thôi, và trong báo cáo tháng hiện đã tặng bao nhiêu phần quà. Bắt dầu chạy chương trình từ mai, có thể thiết lập ngày kết thúc và ngày bắt đầu.

## Màn

| Mã | Màn | Nội dung |
|---|---|---|
| TQ01 | Rà soát đơn | Một ô nhỏ có ảnh túi quà, bật sẵn, nằm trên Nhận tiền |
| TQ02 | Rà soát đơn, gạt tắt | Đơn này không tặng quà, không tính vào số quà |
| TQ03 | Chi tiết đơn | Dòng "1 phần quà · Tặng kèm" (Sửa đơn có cùng ô như TQ01) |
| TQ04 | Báo cáo › Tháng | Thẻ Quà đã tặng: số phần, từ ngày nào, bao nhiêu đơn không tặng |
| TQ05 | Thiết lập › Bếp và chi nhánh | Thẻ Tặng quà mỗi đơn: trạng thái, ngày bắt đầu, ngày kết thúc |
| TQ06 | Sheet đặt ngày | Hai ngày, đều tính cả ngày đó; ngày kết thúc để trống được |

## Quy tắc (đã duyệt)

- **Q1 Kho.** Tạo mặt hàng vật tư "Phần quà" (cái). Mỗi đơn có quà trừ 1, hủy đơn thì cộng lại. Lý do: quy tắc Tùng 07/12 "không để trường hợp nào không trừ kho". Đã tra: kho chưa có mặt hàng quà nào, nên số phần quà đã làm và giá vốn một phần phải do Tùng cho. Giá vốn cộng vào giá vốn của đơn, như túi đựng. Chưa có hai số này thì vẫn chạy được: tồn âm, giá vốn 0 đ.
- **Q2 Được tắt quà cho từng đơn.** Nhân viên gạt tắt khi hết quà hoặc khách không lấy. Báo cáo đếm phần quà thật sự đã tặng, không đếm số đơn.
- **Q3 Đơn nào được quà.** Mỗi đơn đúng một phần, không theo số chai, kể cả đơn đánh dấu Tặng. Đơn bổ sung cuối ngày không có quà vì là số gộp.
- **Q4 Phạm vi.** Mọi chi nhánh, chung một khoảng ngày. Chủ cơ sở và admin đặt ngày, giống chương trình card.
- **Q5 Ngày.** Bắt đầu 24/12/2026, chưa có ngày kết thúc: chạy tới khi đặt. Tính theo ngày bán của đơn.
- **Q6 Đơn 24/12 ghi trước khi app có tính năng.** Tự tính mỗi đơn một phần quà.

## Bảng, hàm bị ảnh hưởng khi code

- `orders`: cột mới số phần quà (null = đơn cũ, ngoài chương trình). `org_cash_settings` hoặc bảng thiết lập tương ứng: ngày bắt đầu, ngày kết thúc.
- `ingredients`: mặt hàng "Phần quà". Sổ kho đi qua đường trừ kho của đơn sẵn có; sửa, hủy, đổi ngày đơn thì kho theo.
- Màn: `Order.tsx`, `OrderEdit.tsx`, `OrderDetail.tsx`, `Revenue.tsx`, `Settings.tsx`.
- Số migration: xem lại `main` ngay trước khi code (0207 đang thuộc PR 290).

## Cách kiểm tra

1. Đơn trong khoảng ngày: ô quà bật sẵn, lưu xong kho giảm 1, báo cáo tháng tăng 1.
2. Gạt tắt rồi lưu: kho và báo cáo không đổi.
3. Hủy đơn có quà: kho cộng lại 1, báo cáo giảm 1.
4. Đơn ngày 23/12 hoặc sau ngày kết thúc: không có ô quà.
5. Gửi lại cùng đơn khi rớt mạng: chỉ trừ một phần quà.
