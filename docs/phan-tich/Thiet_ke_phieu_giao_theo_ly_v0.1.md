# Phiếu giao từ bếp tới chi nhánh · thiết kế v0.1

23/12/2026 · việc 23 · màn PG03–PG11 · **chờ Tùng duyệt, chưa code**

Yêu cầu (Tùng 23/12 10:22): "Phiếu giao từ bếp đến chi nhánh cần sủa lại, cần có chọn Đã chia theo ly nhé. ngoài ra có thể giao vật tư nữa. Design đi nhé."

## Vì sao phải sửa

- App đã có tab Theo ly và Vật tư (0181), nhưng 7 tab nằm trên một hàng vuốt ngang. Mở màn chỉ thấy 4 tab đầu, hai tab này bị khuất.
- Gửi xong, phần theo ly bị tách thành từng nguyên liệu. Số ly chỉ còn trong ô ghi chú, và màn Nhận hàng của chi nhánh không hiện ghi chú, nên người nhận không biết có bao nhiêu ly để đếm.

## Màn hình

| Mã | Nội dung |
| --- | --- |
| PG03 | Lập phiếu: 4 nhóm thành 4 ô luôn hiện đủ, mỗi ô ghi đã chọn bao nhiêu. Đã chia theo ly đứng đầu |
| PG04 | Đã chế biến (Sẵn dùng, Cấp đông); ghi phần đã nằm trong ly để không giao trùng |
| PG05 | Gốc (Chưa chế biến, Sơ chế), bột, đường, syrup |
| PG06 | Vật tư: hiện chi nhánh còn và bếp còn; giao nhiều hơn bếp có thì báo cam, vẫn gửi được như hiện nay |
| PG07 | Xem lại cả phiếu trước khi gửi |
| PG08 | Phiếu đã gửi: số ly là một mục riêng, mở ra xem kho bếp trừ gì |
| PG09, PG10 | Chi nhánh nhận: đếm ly, đếm vật tư; khác thì bấm vào dòng để ghi số đếm được |
| PG11 | Tồn kho chi nhánh, tab Theo ly, ngay sau khi nhận |

## Chờ Tùng duyệt

- **P1.** Phiếu lưu riêng món nào, mấy ly, sẵn dùng hay cấp đông. Sổ kho vẫn trừ và cộng theo gam như hiện nay.
- **P2 (Tùng duyệt 23/12 11:25).** Chi nhánh bấm nhận thì tab Theo ly cộng ngay số ly đó. Hiện nay phải chờ tới lần kiểm nguyên liệu kế tiếp.
- **P3 (Tùng duyệt 23/12 11:25).** Chi nhánh đếm ra số ly khác thì chờ chủ chốt, giống dòng cân lại hiện nay. Ly thiếu quy ra gam theo công thức.
- **P4.** Ngày làm điền sẵn hôm nay cho cả nhóm, có nút Đổi. Hiện nay đồ đã nấu phải chọn ngày từng dòng; ly thì luôn tính là hôm nay, không đổi được. Cách khác, Claude khuyên dùng: để trống, bắt bấm Hôm nay, Hôm qua hoặc ngày khác, để không sai hạn bán vì quên đổi.

## Lỗi sửa kèm khi code

Giao theo ly món Mầm Sáng Hồng Hào chỉ chuyển 60 g thanh long mỗi ly, trong khi chi nhánh bán một ly trừ 92,3 g trái (60 ÷ 0,65, quy tắc 0174). Mỗi ly làm sổ chi nhánh thiếu 32,3 g. `fn_transfer_cup_lines` cần chia theo tỷ lệ như lúc bán.

## Ảnh hưởng khi code

- DB: thêm bảng dòng ly của phiếu; sửa `fn_transfer_cup_lines`, `fn_send_transfer`, `fn_receive_transfer`, `fn_resolve_transfer_line`, `fn_stock_transfers`, `fn_stock_overview`.
- App: `src/pages/Transfers.tsx`, `src/lib/transfers.ts`, `src/pages/Stock.tsx`.
- Kiểm: giao 5 ly, nhận 4, chủ chốt theo từng hướng; tổng gam kho bếp trừ bằng chi nhánh cộng; phiếu cũ vẫn mở được.

## Chừa chỗ, chưa làm

Trả hàng về bếp (việc 20) dùng lại được 4 ô nhóm này. Số trên hình là số mẫu vì sổ kho sáng 23/12 đang là 0.
