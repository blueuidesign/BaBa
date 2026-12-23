# Phiếu giao theo ly, tồn tươi theo ngày giao, phiếu trả về bếp · thiết kế v0.2

23/12/2026 · việc 23 và việc 20 · màn PG03–PG18 · **chờ Tùng duyệt R1–R6, chưa code** · thay bản v0.1

Lời Tùng (10:22, 11:25, 15:30 ngày 23/12) ghi nguyên văn ở `docs/Thong_tin_cung_cap.md`.

## Tùng đã chốt

- Giao theo ly thì kho chi nhánh **cộng số ly**, không cộng gam. Kho bếp **trừ gam gốc** = gam trong ly ÷ tỷ lệ sẵn dùng/gốc (15:30).
- Chi nhánh bấm nhận thì tab Theo ly cộng ngay (P2). Đếm ra số ly khác thì chủ chốt (P3).
- Ngày làm không điền sẵn, bắt bấm Hôm nay, Hôm qua hoặc ngày khác (P4; hiểu "như vậy OK" là theo cách Claude khuyên).
- Chủ xem tồn thì thấy hàng tươi sắp hết hạn, tính theo giao trước bán trước. Từ đó yêu cầu cấp đông hoặc mang về bếp; có phiếu trả về bếp.

## Màn hình

| Mã | Nội dung |
| --- | --- |
| PG03–PG06 | Lập phiếu: 4 ô Đã chia theo ly, Đã chế biến, Gốc bột syrup, Vật tư. Phần tươi bắt chọn ngày làm |
| PG07, PG08 | Xem lại, đã gửi. Mở ra thấy kho bếp trừ bao nhiêu gam gốc, tính thế nào |
| PG09–PG11 | Chi nhánh nhận, đếm lại ly, tồn kho cộng theo ly |
| PG12 | Tồn kho (chủ xem), Tổng quan: nhóm Hết hạn hôm nay, Hết hạn ngày mai, Cấp đông |
| PG13 | Tab Theo ly: mỗi món tách theo ngày giao |
| PG14 | Một món: phép tính ra số còn của từng đợt giao |
| PG15 | Chủ chọn Bán nốt, Cấp đông hoặc Mang về bếp cho từng loại, gửi nhân viên |
| PG16 | Nhân viên nhận việc, làm xong thì xác nhận |
| PG17 | Phiếu trả về bếp: dùng lại 4 ô, chỉ hiện hàng chi nhánh còn. Lập được cả khi chủ không yêu cầu |
| PG18 | Bếp nhận hàng trả |

## Cách tính hàng còn thuộc đợt nào

Lấy số đang còn, xếp vào đợt giao mới nhất trước, dư thì lùi về đợt cũ hơn. Đúng với "giao trước bán trước" vì phần đã bán, hủy, đếm thiếu đều đã lấy từ đợt cũ. Ví dụ: giao 5 ly ngày 23/12 và 4 ly ngày 24/12, bán 3 ly thì còn 6 ly: 4 ly của 24/12 và 2 ly của 23/12. Số còn nhiều hơn tổng đã giao thì phần dư ghi "không rõ ngày giao". Hạn bán = ngày làm + `cooked_sell_days` (2). Áp dụng cho ly và đồ đã chế biến để chung.

## Chờ Tùng duyệt

- **R1.** Bán thì trừ ly chia sẵn trước, không trừ thêm gam. Món đó hết ly mới trừ nguyên liệu để chung theo gam. Chai, ly giấy, card, dây, syrup vẫn trừ như cũ.
- **R2.** Bếp đã ghi mẻ nấu thì hàng gốc đã bị trừ lúc nấu. Vì vậy khi giao, app lấy đồ đã chế biến có trong sổ bếp trước, phần thiếu mới trừ gốc. Áp dụng cho cả ly và Đã chế biến.
- **R3.** Lúc kiểm cuối ngày, ly so với ly: thiếu ly là lệch, quy ra tiền theo công thức. Dư ly coi là chi nhánh tự chia từ nguyên liệu để chung, trừ gam phần đó.
- **R4.** Chủ gửi yêu cầu thì kho chưa đổi. Nhân viên làm xong và xác nhận thì kho mới đổi.
- **R5.** Hàng tươi trả về bếp thì vào kho cấp đông của bếp, ly vẫn giữ theo ly. Không cộng lại hàng gốc. Giao lại thì trừ đúng phần đó.
- **R6.** Hàng đã cấp đông không tính hạn 2 ngày nữa, chuyển sang mốc nhắc 30 ngày đang có (`frozen_alert_days`).

## Dữ kiện đã tra (23/12)

- Bếp chính 01 ghi mẻ nấu, mẻ ngâm lần cuối ngày 11/12, nên hiện nay trừ thẳng gốc lúc giao là hợp lý; R2 chỉ để khi bếp ghi mẻ lại thì không trừ hai lần.
- Số ly chia sẵn hiện chỉ lấy từ lần kiểm gần nhất (`day_end_weigh_parts.cups`), chưa có sổ ly.

## Ảnh hưởng khi code

- DB: sổ ly theo món và trạng thái (sẵn dùng, cấp đông), dòng ly của phiếu, yêu cầu xử lý; sửa `fn_send_transfer`, `fn_receive_transfer`, `fn_resolve_transfer_line`, `fn_stock_transfers`, `fn_stock_overview`, chỗ trừ kho lúc bán, hủy, tặng, sửa và hủy đơn, `_weigh_calc`, `fn_post_count`.
- `fn_transfer_cup_lines` bỏ. Lỗi thanh long hụt 32,3 g mỗi ly (giao 60 g, bán trừ 92,3 g) hết theo: bếp trừ gốc 60 ÷ 0,65, chi nhánh chỉ cộng ly.
- App: `src/pages/Transfers.tsx`, `src/lib/transfers.ts`, `src/pages/Stock.tsx`, `src/components/WeighStep.tsx`, Trang chủ chi nhánh.
- Kiểm: giao 5 ly bán 6 (ly thứ 6 trừ gam); hủy đơn trả lại đúng ly; bếp có sẵn một phần đồ đã nấu; giao lại ly trả về không trừ gốc; giá vốn một chai không đổi.

Số trên hình là số mẫu vì sổ kho sáng 23/12 đang là 0.
