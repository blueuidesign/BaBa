# Túi đựng theo đơn (túi 1 ly, túi 2 ly, túi giữ nhiệt) · thiết kế v0.3 (30/12/2026)

Trạng thái: **chờ Tùng duyệt, chưa code.** Màn GN01–GN08, canvas https://claude.ai/artifact/GDzCYTyrA1Zi2VkVFJDWYa. Số trên hình là số mẫu.

## Yêu cầu gốc (Tùng, 30/12/2026 11:05)

> cần thêm vào màn hình bán hàng cho chọn có dùng túi giữ nhiệt hay không, cùng một kiểu với chọn quà tặng, chọn số lượng cho túi giữ nhiệt, mặc định là 0 túi. Tự thiết kế ra icon túi giữ nhiệt nhé. mỗi túi là 10 sẽ tính vào chi phí của đơn, không phải chi phí của món, giống như là túi 1/2 ly ấy. Sau đó hiển thị cả trong báo cáo tháng nhé.

Bổ sung (Tùng, 30/12/2026 13:05):

> sẽ thêm cả tuỳ chọn túi vào nữa nhé, hãy thiết kế cho tôi. chọn được cả túi 1 ly hay 2 ly, nếu chỉ mua 1 ly thì luôn là túi 1 ly, túi 2 ly chỉ xuất hiện khi từ 2 ly trở lên, nhưng vẫn có thể tuỳ chỉnh

## Màn

| Mã | Màn | Nội dung |
|---|---|---|
| GN01 | Rà soát đơn, 1 ly | Ô "Túi đựng" có túi 1 ly (sẵn 1) và túi giữ nhiệt (sẵn 0). Không có dòng túi 2 ly |
| GN07, GN08 | Rà soát đơn, 2 ly và 3 ly | Có thêm dòng túi 2 ly. 2 ly: sẵn một túi 2 ly. 3 ly: một túi 2 ly, một túi 1 ly |
| GN02 | Rà soát đơn, đã đổi tay | Đổi số túi bằng −, +; đơn có giảm giá |
| GN03 | Sửa đơn | Cùng ô, giữ số đã lưu |
| GN04 | Chi tiết đơn | Dòng "Túi đựng"; phần Giá vốn, lãi gộp của chủ có tiền túi (trước đây thiếu cả túi 1, 2 ly) |
| GN05 | Báo cáo › Tháng | Thẻ số túi giữ nhiệt; dòng "Gồm túi giữ nhiệt" ngay dưới Giá vốn hàng đã bán. Kỳ không dùng thì ẩn cả hai |
| GN06 | Chi tiết giá vốn | Nhóm Túi đựng, tính theo đơn: đủ ba loại túi |

## Thu gọn chiều dọc (Tùng, 30/12/2026 13:57)

> tôi thấy đang thiếu không gian chiều dọc, có xem phần nào thu gọn được không? Phần thêm giảm giá có thể thiết kế như nào đó để gọn hơn. các dòng túi đựng cũng thế

Áp dụng cho Rà soát đơn và Sửa đơn:

- Giảm giá: nút nhỏ nằm cùng hàng với số chai và tổng tiền. Có giảm thì nút ghi "Giảm 10%", bên dưới có dòng tạm tính và số tiền giảm.
- Túi đựng: ba loại trên một hàng, mỗi loại một cột có tên và nút −, + (40 px). Bỏ tiêu đề và nút "Chọn lại tự động".
- Ngày bán (chỉ chủ và admin thấy): bỏ thẻ riêng, đưa lên dòng dưới tiêu đề, bấm "Đổi ›". Ghi bù ngày cũ thì vẫn hiện băng vàng như hiện nay.
- Nhận tiền: câu ghi chú rút lại còn một dòng ngắn cạnh tiêu đề. Các câu quan trọng (đơn tặng, chuyển khoản ghi bù) vẫn hiện khi chọn.
- Khách hàng: bỏ tiêu đề và câu "Để trống nếu là khách lẻ", đưa ý đó vào chữ gợi ý trong ô; khách quen nằm trên một hàng, vuốt ngang.

## Đã tra trong app và dữ liệu (30/12/2026)

- Túi 1 ly, 2 ly: 350 đ một túi, trừ kho theo đơn (`_apply_sale_stock`), tiền nằm trong Giá vốn hàng đã bán (`_order_bag_cost`), không chia vào món. Túi của đơn Tặng vào Hao hụt.
- Đã có vật tư "Túi giữ nhiệt lớn" (`u_071dfe75`), chưa có giá chuẩn. Phan Văn Hớn mua 30 cái hết 260.000 đ ngày 30/11 (khoảng 8.700 đ một cái); sổ đã về 0 ở lần đặt lại kho 09/12. Các chi nhánh thật đang là 0 trên sổ.

## Quy tắc

- **T1** "10" là 10.000 đ một túi, là chi phí của quán, không cộng vào tiền khách trả. (Claude hiểu từ câu của Tùng)
- **T2** Theo cách của túi 1, 2 ly: nằm trong Giá vốn hàng đã bán; đơn Tặng thì vào Hao hụt; hủy, sửa đơn thì kho theo.
- **T3** Dùng mặt hàng "Túi giữ nhiệt lớn" có sẵn. Đơn cũ không tính lại.
- **T4** Số có sẵn giữ như app đang tự trừ: số túi 2 ly = số ly chia 2, lẻ một ly thì thêm một túi 1 ly. Túi giữ nhiệt không tự làm giảm túi 1, 2 ly; người bán tự bớt nếu không dùng. (Thay câu hỏi T4 của bản 0.1)
- **T5** Đơn 1 ly không có túi 2 ly. Số túi thì đơn nào cũng đổi được, kể cả đơn 1 ly, về 0 khi khách không lấy túi. (Claude hiểu từ câu của Tùng, chờ duyệt)
- **T6** Đổi số ly của đơn thì túi 1, 2 ly tính lại theo số ly mới; số túi giữ nhiệt giữ nguyên. (chờ duyệt)
- **T7** Đơn cũ không đổi: vẫn hiện số túi app đã trừ lúc bán.
