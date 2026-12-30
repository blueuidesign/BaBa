# Túi giữ nhiệt theo đơn · thiết kế v0.1 (30/12/2026)

Trạng thái: **chờ Tùng duyệt, chưa code.** Màn GN01–GN06, canvas https://claude.ai/artifact/GDzCYTyrA1Zi2VkVFJDWYa. Số trên hình là số mẫu.

## Yêu cầu gốc (Tùng, 30/12/2026 11:05)

> cần thêm vào màn hình bán hàng cho chọn có dùng túi giữ nhiệt hay không, cùng một kiểu với chọn quà tặng, chọn số lượng cho túi giữ nhiệt, mặc định là 0 túi. Tự thiết kế ra icon túi giữ nhiệt nhé. mỗi túi là 10 sẽ tính vào chi phí của đơn, không phải chi phí của món, giống như là túi 1/2 ly ấy. Sau đó hiển thị cả trong báo cáo tháng nhé.

## Màn

| Mã | Màn | Nội dung |
|---|---|---|
| GN01, GN02 | Rà soát đơn | Ô nằm dưới ô quà, có sẵn 0, bấm −, + để chọn số túi |
| GN03 | Sửa đơn | Cùng ô, giữ số đã lưu |
| GN04 | Chi tiết đơn | Dòng "1 túi giữ nhiệt"; phần Giá vốn, lãi gộp của chủ có dòng tiền túi giữ nhiệt |
| GN05 | Báo cáo › Tháng | Thẻ số túi đã dùng; dòng "Gồm túi giữ nhiệt" ngay dưới Giá vốn hàng đã bán. Kỳ không dùng thì ẩn cả hai |
| GN06 | Chi tiết giá vốn | Nằm trong nhóm Túi đựng, tính theo đơn, cùng túi 1 ly, 2 ly |

## Đã tra trong app và dữ liệu (30/12/2026)

- Túi 1 ly, 2 ly: 350 đ một túi, trừ kho theo đơn (`_apply_sale_stock`), tiền nằm trong Giá vốn hàng đã bán (`_order_bag_cost`), không chia vào món. Túi của đơn Tặng vào Hao hụt.
- Đã có vật tư "Túi giữ nhiệt lớn" (`u_071dfe75`), chưa có giá chuẩn. Phan Văn Hớn mua 30 cái hết 260.000 đ ngày 30/11 (khoảng 8.700 đ một cái); sổ đã về 0 ở lần đặt lại kho 09/12. Các chi nhánh thật đang là 0 trên sổ.

## Quy tắc

- **T1** "10" là 10.000 đ một túi, là chi phí của quán, không cộng vào tiền khách trả. (Claude hiểu từ câu của Tùng)
- **T2** Theo cách của túi 1, 2 ly: nằm trong Giá vốn hàng đã bán; đơn Tặng thì vào Hao hụt; hủy, sửa đơn thì kho theo.
- **T3** Dùng mặt hàng "Túi giữ nhiệt lớn" có sẵn. Đơn cũ không tính lại.
- **T4** Chờ Tùng chọn: đơn đã dùng túi giữ nhiệt có trừ thêm túi 1, 2 ly như bình thường không. Dữ liệu không trả lời được vì app chưa từng ghi đơn nào dùng túi giữ nhiệt.
