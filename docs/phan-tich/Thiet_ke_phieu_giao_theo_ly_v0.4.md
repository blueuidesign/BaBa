# Phiếu giao theo ly, tồn tươi theo ngày giao, phiếu trả về bếp · thiết kế v0.4

23/12/2026 · việc 23 và việc 20 · màn PG03–PG22 · **đã code** (Tùng 16:47 "code đi nhé", 17:15 "xong thì đẩy lên app"), migration `0207`, PR 290 · thay bản v0.3

Lời Tùng (10:22, 11:25, 15:30, 16:39 ngày 23/12) ghi nguyên văn ở `docs/Thong_tin_cung_cap.md`.

## Tùng đã chốt

- Giao theo ly thì kho chi nhánh **cộng số ly**, không cộng gam. Kho bếp trừ theo R2.
- Chi nhánh bấm nhận thì tab Theo ly cộng ngay (P2). Đếm ra số ly khác thì chủ chốt (P3).
- Ngày làm không điền sẵn, bắt bấm Hôm nay, Hôm qua hoặc ngày khác (P4; hiểu "như vậy OK" là theo cách Claude khuyên).
- Chủ xem tồn thì thấy hàng tươi sắp hết hạn, tính theo giao trước bán trước. Từ đó yêu cầu cấp đông hoặc mang về bếp; có phiếu trả về bếp.

## Màn hình

| Mã | Nội dung |
| --- | --- |
| PG03–PG06 | Lập phiếu: 4 ô Đã chia theo ly, Đã chế biến, Gốc bột syrup, Vật tư. Phần tươi bắt chọn ngày làm |
| PG07, PG08 | Xem lại, đã gửi. Mở ra thấy kho bếp trừ bao nhiêu gam gốc, tính thế nào |
| PG09–PG11 | Chi nhánh nhận, đếm lại ly, tồn kho cộng theo ly |
| PG12, PG13, PG19 | Tồn kho: giữ bố cục đang chạy (Tổng quan, Theo ly, Đã chế biến), hạn ghi bằng chữ màu ngay dưới tên, không chia nhóm theo hạn (Tùng 16:39) |
| PG14 | Một món: phép tính ra số còn của từng đợt giao |
| PG15 | Mở từ Cần xử lý trên Trang chủ. Chủ chọn Bán nốt, Cấp đông hoặc Mang về bếp cho từng loại, gửi nhân viên |
| PG16 | Nhân viên nhận việc, làm xong thì xác nhận |
| PG17 | Phiếu trả về bếp: dùng lại 4 ô, chỉ hiện hàng chi nhánh còn. Lập được cả khi chủ không yêu cầu |
| PG18 | Bếp nhận hàng trả. Hàng tươi sẵn dùng chọn sẵn Kho cấp đông, đổi được sang Kho sẵn dùng |
| PG20, PG21, PG22 | Trang chủ chi nhánh, bếp, chủ: thẻ phiếu giao, phiếu trả đang chờ nằm trên cùng, nhận xong mới mất |

## Cách tính hàng còn thuộc đợt nào

Lấy số đang còn, xếp vào đợt giao mới nhất trước, dư thì lùi về đợt cũ hơn. Đúng với "giao trước bán trước" vì phần đã bán, hủy, đếm thiếu đều đã lấy từ đợt cũ. Ví dụ: giao 5 ly ngày 23/12 và 4 ly ngày 24/12, bán 3 ly thì còn 6 ly: 4 ly của 24/12 và 2 ly của 23/12. Số còn nhiều hơn tổng đã giao thì phần dư ghi "không rõ ngày giao". Hạn bán = ngày làm + `cooked_sell_days` (2). Áp dụng cho ly và đồ đã chế biến để chung.

## Quy tắc Tùng đã duyệt (23/12 16:39)

- **R1.** Bán thì trừ ly chia sẵn trước, không trừ thêm gam. Món đó hết ly mới trừ nguyên liệu để chung theo gam. Chai, ly giấy, card, dây, syrup vẫn trừ như cũ.
- **R2.** Mẻ nấu chưa dùng, nên lúc giao kho bếp trừ lần lượt: đúng loại đang có → bước liền trước → gốc. Ly: sẵn dùng → sơ chế → gốc. Đã chế biến: sẵn dùng → sơ chế → gốc. Sơ chế: sơ chế → gốc. Bước nào sổ đang 0 hoặc âm thì bỏ qua; gốc không đủ thì âm. Quy đổi: gam sẵn dùng ÷ `cook_ratio` = gam sơ chế hoặc gốc (sổ sơ chế tính theo gam gốc vì `soak_ratio` = 1). Phiếu ghi rõ đã trừ những gì.
- **R3.** Lúc kiểm cuối ngày, ly so với ly: thiếu ly là lệch, quy ra tiền theo công thức. Dư ly coi là chi nhánh tự chia từ nguyên liệu để chung, trừ gam phần đó.
- **R4.** Chủ gửi yêu cầu thì kho chưa đổi. Nhân viên làm xong và xác nhận thì kho mới đổi.
- **R5.** Trả về bếp: hàng khô vào kho gốc, hàng ngâm (sơ chế) vào kho sơ chế, hàng tươi sẵn dùng vào kho cấp đông và có lựa chọn trên màn hình. Ly vẫn giữ theo ly. Giao lại thì trừ đúng phần đó. Hạt điều, óc chó, hạnh nhân đã ngâm là sẵn dùng (0194) nên theo hàng tươi; đậu đỏ, đậu đen, gạo lứt đã ngâm là sơ chế.
- **R6.** Hàng đã cấp đông không tính hạn 2 ngày nữa, chuyển sang mốc nhắc 30 ngày đang có (`frozen_alert_days`).
- **R7.** Phiếu giao, phiếu trả hiện thông báo trên Trang chủ. Thẻ này thay quyết định 11/12 15:47 (bỏ dòng Nhận hàng riêng); bước Đối chiếu nguyên liệu trong thẻ Hôm nay giữ nguyên. Nơi gửi cũng thấy phiếu bên kia chưa nhận.

## Dữ kiện đã tra (23/12)

- Bếp chính 01 ghi mẻ nấu, mẻ ngâm lần cuối ngày 11/12, Tùng xác nhận hiện chưa dùng chức năng này (16:39).
- Số ly chia sẵn hiện chỉ lấy từ lần kiểm gần nhất (`day_end_weigh_parts.cups`), chưa có sổ ly.

## Đã làm trong code (0207)

- **Sổ ly** là mặt hàng ẩn trong `ingredients` (`cup_of` = món, `cup_state` = `fresh` hoặc `frozen`, đơn vị `ly`, `status = 'hidden'`), app tự tạo ở lần đầu cần. Số ly vì vậy đi chung sổ cái `stock_movements`, hoàn tác và truy vết như mọi hàng khác.
- **Phiếu** nhớ bếp đã trừ kho nào ở từng dòng (`draws`), nên hủy phiếu thì trả lại đúng từng kho. Màn Xem lại gọi `fn_transfer_preview`: chạy đúng hàm gửi rồi bỏ, nên số xem trước và số ghi thật luôn giống nhau.
- **Cuối ngày**: `day_end_cups` lưu lẽ ra còn, đếm được, thiếu, dư, lý do. Đơn ghi hoặc hủy muộn sau khi đong thì phần thiếu tự tính lại. Bước Hủy hàng hỏng có tab Theo ly; ly vừa ghi hủy trừ khỏi lẽ ra còn ngay trên máy.
- **Chủ nhờ việc**: bảng `stock_tasks`, `stock_freezes`; màn `/kho/het-han` (chủ), `/kho/viec-nho` (nhân viên), `/kho/con/:id` (một món còn của đợt giao nào).
- **Đối chiếu kho, Hao hụt, Giá trị tồn, Hạn dùng, Kiểm kho, Lịch sử bản ghi** đọc được ly. Dòng ly ở Đối chiếu kho chưa mở được màn Vì sao lệch.
- `fn_transfer_cup_lines` không dùng nữa. Lỗi thanh long hụt 32,3 g mỗi ly (giao 60 g, bán trừ 92,3 g) hết theo: bếp trừ gốc 60 ÷ 0,65, chi nhánh chỉ cộng ly.
- `fn_attention` trong 0207 bỏ một đoạn bị lặp do bản 0205 trong repo (trên production không có đoạn lặp này).
- Giới hạn: Chia hàng theo kế hoạch (`/bep/chia-hang`) vẫn giao theo gam như trước; muốn giao theo ly thì dùng phiếu giao.

Kiểm thử: `tests/db/t_207_phieu_giao_theo_ly.sql`, `src/lib/__tests__/transfers.test.ts`, `dueStock.test.ts`.
