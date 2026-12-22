# Tồn kho, Kiểm kho, Kiểm nguyên liệu tồn · v0.4 · 22/12/2026

**Trạng thái:** D1–D7 Tùng đã trả lời 22/12 21:07; Tùng cho code 21:13, đã code ở migration `0194` (PR 278). Việc 16 trên bảng Việc Hà nhắn. Màn TK07, TK10–TK19 (Tồn kho), KO01–KO06 (Kiểm kho), KM01–KM06 (Kiểm nguyên liệu tồn). Bản trước: v0.2 (TK09 nay bỏ).

## Tùng đã chốt
- Có hai loại **Sẵn dùng** và **Cấp đông**, nằm trong nhóm **Đã chế biến** (viết tắt "Đã c.biến"). Bỏ chữ Tươi (22/12 20:46).
- Dây gai nhập theo mét, mỗi lần dùng trừ 0,6 m (20:46).
- Chỉ còn một loại card là Card mới. Bỏ card trắng và card theo vị (20:46).
- Kiểm kho: chủ cơ sở chọn có ghi Hao hụt không, có giải thích và popup xác nhận (20:46).
- Kiểm nguyên liệu tồn 2 ngày một lần; ngày giữa bỏ qua cả phần, ngày thứ hai bắt buộc; từng loại cũng bỏ qua được (20:46).
- Hạt ở chi nhánh "sắp thiếu" khi mọi trạng thái cộng lại không đủ bán 2 ngày, theo trung bình 14 ngày gần nhất (15:00).
- Bản 2 "như vậy là ổn" (20:46): lần đếm đầu tiên của một loại không tính thừa thiếu; bán thì hiển thị trừ ly chia sẵn trước, rồi Sẵn dùng, rồi Cấp đông.

## Tồn kho (TK)
- 5 tab chung cho chi nhánh và bếp: Tổng quan · Gốc (Chưa chế biến, Sơ chế) · Đã c.biến (Sẵn dùng, Cấp đông) · Theo ly · Vật tư.
- Vật tư từ 24 loại còn 11: chai, ly giấy, Card mới, dây gai (m), tem, nắp, ống hút, lót ly, túi 1 ly, túi 2 ly, túi giữ nhiệt.
- Danh sách dài hiện 5 dòng, có "Hiện thêm N" và "Thu gọn".

- **Ghi rõ từng loại đã được làm gì** (Tùng 21:07): Tổng quan có chữ nhỏ dưới số ở cột Sơ chế, Sẵn dùng; tab Đã c.biến ghi cạnh tên; tab Gốc ghi việc cần làm; tab nhỏ Sơ chế (TK19) ghi đã làm gì và còn phải làm gì.

| Loại | Sơ chế | Sẵn dùng |
| --- | --- | --- |
| Đậu đỏ, đậu đen | đã ngâm | đã hấp |
| Gạo lứt | đã ngâm | đã rang |
| Bắp Mỹ | đã luộc cả trái | đã tách hạt |
| Hạt điều, óc chó, hạnh nhân | không có | đã ngâm |
| Mè đen | không có | đã rang |
| Bí đỏ | không có | gọt vỏ, bỏ ruột, đã hấp |
| Thanh long đỏ | không có | đã gọt vỏ, dùng sống |
| Đậu phộng, bột cacao, bột Matcha | không có | mua về dùng ngay |

Nguồn: tab Tỷ lệ sơ chế của artifact giá vốn; Tùng 10/12 13:57, 14:46; 14/12 09:42, 10:19. Bắp: Hà nhắn 22/12 "hấp bí đỏ, bắp", còn Tùng 14/12 09:07 nói luộc; Tùng xác nhận **luộc** 22/12 21:13. Khi code: `ready_label` trong database đang ghi đậu "đã nấu", bắp "đã nấu", sửa theo bảng này và thêm nhãn sơ chế.

## Kiểm kho (KO)
1. **KO01:** chủ cơ sở chọn "Có ghi Hao hụt" hoặc "Không ghi, kiểm lại từ đầu". Mỗi lựa chọn có ví dụ bằng số.
2. **KO02, KO03:** popup nói rõ hậu quả, bấm Đồng ý mới đếm được.
3. **KO04:** đếm. Loại để trống thì giữ số cũ. Tab Nguyên liệu dùng lại cách cân của KM02.
4. **KO05, KO06:** xem lại số mới hoặc số tiền hao hụt rồi mới lưu.

"Không ghi" lưu thành phiếu đặt lại tồn (`stock_counts.kind = 'reset'`, có từ 0142): sổ kho nhận số mới, không vào Lệch kho, Hao hụt, Lãi ròng. Hao hụt đã ghi trước đó giữ nguyên. Cách này thay đề xuất Reset kho RK01–RK04.

## Kiểm nguyên liệu tồn (KM)
- 13 loại: 9 hạt, 2 củ quả, bột cacao, bột Matcha. Nước đường, đường thốt nốt, hoa nhài kiểm khi nấu nước đường; muối hồng bỏ (Tùng 14:31, 14:54).
- **Ngày kiểm (KM01–KM04):** mỗi loại phải cân, bấm Hết hoặc bấm Bỏ qua. Lẽ ra còn = số lần kiểm trước + nhập − dùng của cả khoảng. Mức cho phép lệch 10% tính trên lượng dùng cả khoảng.
- **Ngày giữa (KM05, KM06):** không hiện bước kiểm; màn Xác nhận ghi "Hôm nay không kiểm", ngày kiểm tới, và lối "Kiểm luôn hôm nay". Đã mở mà đổi ý thì bấm Bỏ qua cả phần.
- **Bỏ qua (Tùng 21:07):** nhân viên ước tính còn như hôm qua. App lấy số cuối ngày hôm qua, cộng phần nhận thêm hôm nay nếu có, làm số ước tính (hiện "≈ 210 g"). Màn Đối chiếu so số ước tính với lẽ ra còn như số cân, xếp vào nhóm "Ước tính, chưa cân", tự ghi lý do "Chưa cân, ước tính như hôm qua", chủ cơ sở vẫn thấy. Sổ kho nhận số ước tính; lần cân thật sau bù lại phần lệch.

## Tùng trả lời D1–D7 (22/12 21:07)
- **D1.** Bỏ qua là nhân viên ước tính như hôm qua; sai sót hiện ở Đối chiếu, chủ sẽ biết.
- **D2.** Ít nhất 2 ngày một lần. Ngày không bắt buộc vẫn kiểm được, khi đó ngày kế tiếp thành ngày không cần kiểm. Theo lịch, riêng từng chi nhánh; đúng ngày kiểm mà nghỉ thì kiểm ở ngày bán kế tiếp.
- **D3.** Một loại bỏ qua nhiều lần liên tiếp được; từ lần thứ hai ghi ngày cân gần nhất.
- **D4.** Chỉ chủ cơ sở và admin chọn không ghi Hao hụt.
- **D5.** Chai và ly đều trừ 0,6 m dây và 1 card.
- **D6.** Dây **570 đ/m** (Tùng 21:13; bảng giá 13/11 ghi 57.000 đ / 100 m), mỗi phần 0,6 m = 342 đ. Card mới 220 đ là tạm, xem lại sau.
- **D7.** Kế hoạch giao mặc định 2 ngày.

Câu của Tùng "Ngoài ra màn kiểm nguyên liệu tồn đang kiểm cả" bị cắt giữa chừng; Tùng 21:13: không nhớ nữa, bỏ qua.

## Ảnh hưởng tới chức năng khác
| Chức năng | Hiện nay | Phải sửa |
| --- | --- | --- |
| Đối chiếu, mức cho phép lệch | `_weigh_calc` chỉ tính lượng dùng trong đúng một ngày | Tính từ lần cân gần nhất của từng loại, không thì kiểm 2 ngày sẽ báo vượt mức oan |
| Lưu Ghi cuối ngày | Máy chủ chặn khi thiếu số cân | Máy chủ tự biết hôm đó có bắt buộc không, và nhận dấu Bỏ qua kèm số ước tính |
| Trả hàng quá hạn về bếp | Lập phiếu từ số vừa cân | Ngày không kiểm thì không lập phiếu; loại bỏ qua cũng không, vì số chưa cân (làm cùng việc 17) |
| Cần xử lý, Đối chiếu kho, Hao hụt, Tổng quan, Báo cáo nhân viên | Lệch tính theo ngày | Lệch của 2 ngày dồn vào ngày kiểm, ghi rõ khoảng; ngày giữa ghi "Không kiểm" |
| Thẻ kho, Báo cáo bếp | Chưa tách phiếu kiểm lại từ đầu | Tách riêng, không tính thành chênh lệch |
| Kế hoạch giao, nhãn "Hết nguyên liệu" ở màn Bán | Dùng số trên sổ | Không đổi cách tính; ngày giữa số chỉ là ước lượng theo đơn bán |
| Bán, hủy chai trừ card, dây | Chai trừ card xanh theo vị và 1 dây; ly trừ card trắng | Chai và ly đều trừ 1 Card mới và 0,6 m dây (`_parts_stock_need`) |
| Hủy, sửa đơn cũ | Đảo đúng dòng sổ đã ghi | Không phải sửa: đơn cũ trả về card và dây cũ, không lẫn số mới |
| Nhập hàng, Chi phí, Phiếu giao, Hủy hàng hỏng, mức tối thiểu | Đơn vị chỉ có g, ml, cái | Thêm mét. Dây gai là mặt hàng mới tính mét, mặt hàng cũ tính cái ngừng dùng; mức tối thiểu 150 cái thành 90 m |
| Giá vốn | Bao bì chai gồm card 242 đ, dây 285 đ; bao bì ly chưa có card, dây | Theo D6: bao bì chai 3.177 thành 3.212 đ, bao bì ly 1.949 thành 2.511 đ, từ ngày lên production, không tính lại đơn cũ |
| Chụp ảnh cơ sở, Lịch sử bản ghi | Ghi "Card xanh và card trắng" | Đổi thành "Card" |
| Tên gọi | "Tươi" ở cân cuối ngày, phiếu giao; "Sẵn dùng" ở nhập hàng, hủy hàng, chế biến | Dùng chung bộ tên mới; mã trong database giữ nguyên |
| Lưu tạm Ghi cuối ngày (việc 8) | Lưu số cân | Lưu cả dấu Bỏ qua |
| Khách đưa card giảm 2.000 đ | Đếm số card trên đơn | Không ảnh hưởng |
| Kiểm thử | t_02, t_47, t_67 theo card cũ | Sửa theo một card; thêm kiểm thử kiểm 2 ngày, bỏ qua, kiểm lại từ đầu |

## Phụ thuộc
- Việc 17 giữ giờ đong, trả bếp; việc 8 giữ lưu tạm; PR 279 bỏ 4 loại khỏi bước kiểm. Ai code trước báo hai bên còn lại vì cùng sửa `_weigh_calc`, `_post_day_end_weighs`, `_weigh_items`.
- Việc 1 (bếp nhập tồn theo ly) chưa giao, tab Theo ly ở bếp chừa sẵn.

## Dữ kiện đã tra (database 22/12/2026)
- Tồn vật tư đặt về 0 ngày 09/12, chi nhánh chưa nhập số đầu nên âm: chai Gò Dầu −163, Phan Văn Hớn −142.
- Phần chia theo ly không nằm trong sổ, chỉ có trong lần cân cuối ngày (`day_end_weigh_parts.cups`).
- `fn_post_count` chỉ kiểm quyền vào cơ sở, chưa có lựa chọn ghi hay không ghi hao hụt.
- Thiết lập: đồ đã nấu bán trong 2 ngày, kế hoạch giao 3 ngày, lệch cho phép 10% và 3 g.

## Số mẫu trong ảnh
Vật tư của chi nhánh, phần chia theo ly và mọi số trên màn KO, KM là số mẫu. Nguyên liệu ở TK là số cân thật Phan Văn Hớn 22/12 lúc 11:04; số của bếp là sổ thật.
