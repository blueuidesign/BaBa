# Rà soát: ghi vào app muộn hơn lúc việc xảy ra · v0.1 · 23/12/2026 · việc 1–5: từ 24/12 không hỏi nhân viên, chủ tự đổi, xem Thiet_ke_chu_doi_truoc_khi_kiem_v0.1.md

Tùng 23/12 17:00 (việc 24): "nghĩ lại một lượt xem còn trường hợp nào tương tự như vậy không?"

## Gốc chung

App lấy giờ **ghi** làm giờ việc **xảy ra**. Đếm két lúc 12:37, khoản chi làm lúc 9:00 nhưng ghi 12:38 thì app tưởng tiền ra khỏi két sau khi đếm. Kết quả: két báo thiếu oan, và bị trừ thêm một lần nữa.

Khoản chi và nhập hàng đã sửa ở 0206. Các việc dưới đây còn cùng gốc.

## Còn lại, nguy hiểm trước

| Việc ghi sau khi đếm | App hiện nay sai thế nào | Bằng chứng |
|---|---|---|
| 1. Đánh dấu tiền mặt cho đơn khách đã trả trước khi đếm | Két báo thừa oan, rồi cộng tiền đó vào két lần nữa | Có thật: Gò Dầu 10/12 báo thừa 32.000 đ, trong đó 27.000 đ là đơn #4 đánh dấu lúc 20:05 |
| 2. Ghi bù đơn đã bán trước khi đếm | Như trên | Suy từ cách tính, chưa thấy ca chắc chắn |
| 3. Đổi tiền mặt sang chuyển khoản, sửa, hủy đơn cũ | Kết quả lúc đếm giữ số sai, phần sửa nằm ở mục sau khi đếm | Có thật: Gò Dầu 14/12 đơn #12, −20.000 đ lúc 21:41 |
| 4. Quên ghi lần giao tiền cho chủ, ghi sau khi đã lưu cuối ngày | Két báo thiếu oan, trừ hai lần | Suy từ cách tính |
| 5. Chủ giao tiền cho chi nhánh nhưng ghi muộn | Két báo thừa oan, cộng hai lần | Suy từ cách tính |
| 6. Kho: nhập hàng, hủy hàng, nhận phiếu giao trước lúc cân, ghi sau | Có thể lệch sổ nguyên liệu (đơn bán đã xử lý ở 0196) | Nghi, chưa xác minh |

App không tự đoán được trước hay sau. Gò Dầu 11/12 có đơn 25.000 đ cũng đánh dấu tiền mặt sau khi đếm nhưng tiền vào két sau thật. Vì vậy phải hỏi người ghi.

## Đề xuất

Việc 1 tới 5 dùng đúng câu hỏi của 0206: "trước hay sau khi đếm két?", chỉ hiện khi két ngày đó đã đếm. Việc 1 tới 3 thay quyết định Tùng 12/12 20:35 (đơn đánh dấu sau khi đếm thì luôn coi là tiền vào két sau). Việc 6 xác minh trước rồi mới đề xuất.

## Đã rà, không cần làm thêm

- Sửa, hủy khoản chi ghi trước khi đếm: để ở phần sau khi đếm (S8, đã duyệt).
- Bù tiền lúc bàn giao rồi mới ghi cuối ngày: Kiểm tiền hiện thừa, không sai lặng lẽ.
- Ghi lại báo cáo mà không đếm lại: giờ đếm dời thành giờ sửa; chưa thấy sai thật.
- Khoản chi ghi sau bàn giao từng bị tính như trước bàn giao: đã sửa trong 0206.

## Kho: đã kiểm 24/12

Hủy hàng, nhập hàng, nhận phiếu ghi sau lần kiểm nguyên liệu có cùng gốc: sổ đã chỉnh về số cân, khoản ghi muộn cộng, trừ thêm một lần nữa, tới lần cân sau sổ mới về đúng. Riêng đơn bán đã xử lý ở 0196. Trên production từ 10/12 tới 22/12, 12 lần kiểm nguyên liệu ở Gò Dầu và Phan Văn Hớn chỉ có một khoản như vậy: hủy 10 g hạt điều ở Phan Văn Hớn 17/12, ghi sau khi lưu 1 phút. Đề xuất chưa làm gì.
