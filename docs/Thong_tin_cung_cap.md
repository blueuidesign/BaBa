# Thông tin Tùng, Hà cung cấp

Sổ ghi thông tin gốc, theo quy tắc trong `CLAUDE.md` (Tùng 07/12/2026): không tự suy đoán; thông tin được cung cấp ghi vào đây; làm theo file này, không theo trí nhớ; chỗ chưa chắc thì hỏi.

- Mỗi dòng ghi: ngày, ai nói, nội dung theo đúng ý người nói.
- Tài liệu, migration hay artifact do Claude viết **không** phải nguồn. Số nào chỉ có trong đó thì để ở mục "Chưa có nguồn gốc", chờ xác nhận.
- Quyết định đã chốt vẫn ghi ở `docs/Quyet_dinh.md` và biên bản; file này giữ lời gốc.

## Đã cung cấp

| Ngày | Ai | Nội dung |
| --- | --- | --- |
| 07/12/2026 | Tùng | "Matcha" và "Bột matcha" là một, thống nhất tên **Bột Matcha** (migration 0075) |
| 07/12/2026 | Tùng | "Tem" và "Nhãn dán" là một, thống nhất tên **Nhãn dán** (migration 0075) |
| 07/12/2026 | Tùng | Túi 1 ly và túi 2 ly có giá giống nhau. Số túi mỗi kg chưa đếm, cần Hà đếm; tạm để như hiện tại nhưng phải hỏi lại |
| 07/12/2026 | Tùng | Hàng hỏng: ưu tiên hủy nguyên liệu tươi trước |
| 07/12/2026 | Tùng | Nguyên liệu tươi bao gồm cả các loại hạt, tất cả nguyên liệu; đặt tên là **Hủy nguyên liệu**; đưa phần hủy nguyên liệu lên trước nhóm vật tư (PR #107) |
| 07/12/2026 | Tùng | Buffet tối đa 99 chai một dòng: không vấn đề |
| 07/12/2026 | Tùng | Cọc mặt bằng: sau khi hết thuê, chủ nhà trả lại tiền cọc. Tùng nghĩ chỉ chia cho những tháng có thuê, chưa biết tính thế nào |
| 07/12/2026 | Tùng | Cọc mặt bằng: không tính vào lãi tháng nào; là tiền đầu tư ban đầu nhưng không chia cho các tháng; sau này được nhận lại. Tân Phú: cọc mặt bằng 2.500k và cọc giữ chỗ 500k đều là cọc mặt bằng, tổng 3 triệu, phải chuyển trước 500k. Đưa vào chi phí cọc (migration 0076) |
| 07/12/2026 | Tùng | Hủy nguyên liệu có thể là khô hoặc tươi, chia 2 mục riêng. Khô cũng có thể hủy nếu làm đổ. Tươi thường hủy vì hết hạn. Thiết kế trước |
| 07/12/2026 | Tùng | Sửa lại: không phải tươi hay khô mà là **nguyên liệu đã nấu** và **nguyên liệu gốc** (chia 2 mục) |
| 07/12/2026 | Tùng | Hủy nguyên liệu đã nấu: tạm thời nhập theo gam đã nấu; hệ số quy đổi tính sau vì Hà cần xem khối lượng có chênh lệch không |
| 07/12/2026 | Tùng | Nguyên liệu đã nấu đặt trước nguyên liệu gốc. Chia **tab** trong 1 trang, không đặt trên dưới. Lý do riêng cho từng nhóm |
| 07/12/2026 | Tùng | Tạm thời coi như quy đổi 1-1 (gam đã nấu = gam gốc), vẫn trừ kho. Tuyệt đối tránh các trường hợp không trừ kho, áp dụng cho cả các tính năng khác, vì như vậy báo cáo sẽ sai. Thiếu số liệu thì hỏi lại Tùng ngay. Ghi vào quy tắc |
| 07/12/2026 | Tùng | Lý do hủy: Đã nấu gồm Quá hạn, Hỏng, Đổ/rơi. Gốc gồm Hỏng, Đổ/rơi. Có thêm ô để nhập chi tiết hơn |
| 07/12/2026 | Tùng | Gốc cũng có Quá hạn (Gốc: Quá hạn, Hỏng, Đổ/rơi). Lý do ghi cho từng nguyên liệu, vật tư, không ghi chung cả nhóm |
| 07/12/2026 | Tùng | Không được tự dự đoán (nhắc lại sau lỗi gán giá đậu đen cho cả hai mục) |
| 07/12/2026 | Tùng | Ghi cuối ngày thêm bước Hàng hỏng (vật tư hỏng, quan trọng nhất là chai, ly chưa có sữa; nguyên liệu tươi), đặt thành bước riêng ngay trước Xác nhận; Xác nhận chỉ để xác nhận. Không viền xanh ở dòng đang chọn |
| 07/12/2026 | Tùng | Buffet: chọn số lượng chai; ô số chai gọn; bỏ nút "Thêm chai Buffet khác", muốn chai khác thì bấm ô Buffet ở màn chính lần nữa |
| 07/12/2026 | Tùng | Cọc mặt bằng cần tính thành tiền đầu tư ban đầu; chuyển sang mục Đầu tư ban đầu; thêm loại "Cọc mặt bằng" vào Đầu tư ban đầu. Không khấu hao, chỉ chia đều chi phí cho các tháng |
| 07/12/2026 | Hà (qua Tùng) | Công thức Tân Phú, số cho 5 ly: mè đen 140 g + 150 ml đường; đậu đỏ 300 g + 150 ml; thanh long 300 g, đậu đỏ 250 g, điều 100 g + 150 ml; óc chó 75 g, điều 100 g, bí đỏ 300 g + 150 ml; điều 75 g, đậu đen 75 g, mè đen 50 g + 150 ml; điều 65 g, óc chó 50 g, gạo lứt 75 g + 200 ml; điều 75 g, óc chó 60 g, matcha 15 g + 200 ml; đậu phộng 100 g, điều 60 g, cacao 25 g + 200 ml |
| 07/12/2026 | Tùng | Mầm Vàng giữ công thức cũ; thêm lại Mầm Sáng Hồng Hào (món thanh long) ở Tân Phú; "15 matcha" là 15 g matcha cho 5 ly |
| 06/12/2026 | Tùng | Đơn giá chuẩn từ 06/12: đậu đen 70.000 đ/kg, gạo lứt 25.000 đ/kg, đậu phộng 60.000 đ/kg; giá cũ giữ cho quá khứ |

## Chưa có nguồn gốc hoặc chưa rõ (chờ xác nhận)

| Nội dung | Hiện trạng trong app | Chờ ai | Câu hỏi |
| --- | --- | --- | --- |
| Tem (nay là Nhãn dán) | Bao bì chai ghi "Tem 2 mặt" 650 đ, cốc "Tem 1 mặt" 325 đ (cùng "650.000 đ / 2.000 tem"); chỉ thấy trong migration `0052` và artifact do Claude viết | Tùng | Nhãn dán giá bao nhiêu một cái? Chai dán mấy nhãn, cốc dán mấy nhãn? |
| Giá vật tư | Ly 1.400 đ, ống hút 140 đ, card 242 đ, dây 285 đ, lót ly 84 đ, chai 2.000 đ; nguồn như trên | Tùng | Các giá này đúng không? Đúng thì ghi thành giá chuẩn từng vật tư |
| Đậu đen | Migration `0067` gán 70.000 đ/kg cho **cả** "Đậu đen" và "Đậu đen xanh lòng" (Claude tự gán, sai quy tắc). Công thức Tân Phú dùng mục "Đậu đen" (Claude tự chọn) | Tùng hỏi Hà | Hai mục là một hay hai loại? 70.000 đ/kg là giá của loại nào? Món "Mè đen, điều, đậu đen" dùng loại nào? |
| Số túi mỗi kg | Túi 1 ly, 2 ly đều tính 350 đ/túi | Hà đếm | Một kg túi 1 ly và túi 2 ly có bao nhiêu túi? |
| Giá chuẩn còn trống | Hạt sen, đá, cà phê rang xay, đường phèn, sốt Manine, cốt cold brew, túi giữ nhiệt lớn: hủy tính 0 đ | Tùng | Giá từng loại |
| Cọc mặt bằng: Phan Văn Hớn | Khoản 29/10 "Cọc mặt bằng" 5.000.000 đ cũng được chuyển sang loại Cọc mặt bằng trong 0076 (theo yêu cầu chung "phần cọc mặt bằng chuyển sang đầu tư ban đầu") | Tùng | Xác nhận khoản này đúng là cọc |
| Tên nhóm "Đầu tư thiết bị" | App gọi nhóm là "Đầu tư thiết bị"; Tùng gọi "Đầu tư ban đầu" | Tùng | Có đổi tên nhóm thành "Đầu tư ban đầu" không? |
| Nhận lại cọc | Chưa có thao tác ghi khi chủ nhà trả cọc | Tùng | Khi nào cần làm? |
| Cọc xe | 630.000 đ (Tân Phú 01/12), loại đầu tư "Xe, quầy, kệ, bàn" | Tùng | Cọc xe có được trả lại không? |
| Hệ số quy đổi gam đã nấu ↔ gam gốc | Chưa có | Hà | Hệ số từng loại sau khi cân thử |
| Ô nhập chi tiết khi hủy | Chưa rõ bắt buộc hay không; đề xuất mỗi dòng một ô | Tùng | Ô chi tiết là tùy chọn hay bắt buộc? |
| Lý do cho vật tư hỏng | Đang dùng: Vỡ/nứt, Móp/méo, Bẩn, Ướt, Nắp hỏng, Khác (Claude tự chọn) | Tùng | Giữ hay đổi? |
| Món "Đậu đỏ, óc chó, điều" | Chưa từng có công thức. Bật ở Phan Văn Hớn, Quầy Hồng Gai, Test - Hạ Long. Chỉ bán 1 ly ngày 17/11 ở Test - Hạ Long (không trừ nguyên liệu, giá vốn trống) | Tùng | Xin công thức, tắt món, hay chặn bán món chưa có công thức? |
| Vật tư hỏng trong bước Hàng hỏng | Chưa rõ vị trí khi chia tab | Tùng | Thành tab thứ ba hay giữ phần riêng dưới hai tab? |
| Hàng hỏng: lý do vật tư, bước gam | Lý do: vỡ/nứt, móp/méo, bẩn, ướt, nắp hỏng, khác; nguyên liệu bấm Thêm = 100 g, ±50 g (Claude tự chọn) | Tùng | Giữ hay đổi? |
| Công thức Tân Phú | Số Hà gửi chia 5 ra 1 ly (dựa trên 3 món cũ khớp khi chia 5) | Tùng | Xác nhận số Hà gửi là cho 5 ly |
| Tân Phú | Tên 4 món mới đặt theo nguyên liệu; món "Đậu đỏ, óc chó, điều" chưa có công thức | Hà | Tên chính thức; công thức |
| Tân Phú nấu | — | Hà | Nấu từng ly hay nấu cả mẻ đầu ca? |
| Chia % cổ đông, Bếp chính, chấm công | Chưa làm | Tùng, Hà | Xem `docs/Quyet_dinh.md` mục Đang chờ chốt |
