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
| 07/12/2026 | Tùng | Hàng hỏng: ô chi tiết mỗi dòng là tùy chọn, không hiện sẵn, có nút nhỏ để bấm mở, không làm tăng chiều cao chung. Vật tư hỏng là tab thứ ba (Đã nấu · Gốc · Vật tư). Lý do vật tư giữ: Vỡ/nứt, Móp/méo, Bẩn, Ướt, Nắp hỏng, Khác |
| 07/12/2026 | Tùng | Báo cáo cuối ngày cho nhân viên: sinh ra sau khi Ghi cuối ngày, từ số liệu đã nhập; copy được để gửi Zalo cho chủ cơ sở; xem lại được ngày cũ; chủ cơ sở cũng xem được. Nhân viên: tích hợp vào màn Báo cáo ngày. Báo cáo là bản chụp: giữ bản đã gửi, có cảnh báo khi số liệu đã thay đổi sau đó. Mẫu báo cáo theo mẫu Hà muốn (báo cáo ngắn gọn cho vận hành), xem dòng mẫu bên dưới. Chủ nhiều cơ sở: màn quản trị thay luôn trang chủ; tiêu đề tên chi nhánh trên đầu mặc định là "N chi nhánh", chọn được chi nhánh cụ thể để xem như hiện nay; bên trong format khác nhau |
| 07/12/2026 | Tùng (tối) | Báo cáo của chủ nhiều cơ sở: xem được Ngày, Tuần, Tháng, Tất cả (chọn được thời gian), có các tính năng như các màn báo cáo hiện tại, Claude gợi ý chỗ cần sửa cho hợp chủ nhiều cơ sở; xem tổng quan trên danh sách chi nhánh, bấm vào xem chi tiết từng cơ sở như báo cáo một cơ sở. Báo cáo cuối ngày gửi chủ không lấy y hệt mẫu chị Hà, cần phân cấp, nhóm thông tin như các trang báo cáo, đủ thông tin trong Ghi cuối ngày. Trang Báo cáo ngày: giữ cách chọn ngày như hiện tại; thêm đủ thông tin như báo cáo gửi chủ (báo cáo gửi chủ là bản tóm tắt, trang báo cáo hiển thị khoa học như đang làm); có chỗ xem bản đã gửi chủ; chỉ cảnh báo khi bản đã gửi không khớp số liệu cuối cùng. Sao lưu: đã tìm thấy file ở tài khoản Drive khác |
| 07/12/2026 | Tùng | Tiền chi luôn lấy từ tiền mặt trong két; chuyển khoản là chuyển thẳng vào tài khoản của chủ, nhân viên không lấy ra dùng. Két thiếu thì nhân viên lấy tiền của mình, két lúc đó âm, chủ phải trả lại cho nhân viên. (Các câu: tiền mặt cuối ca lấy số nào, lý do hủy chai, chỗ đặt ô vấn đề trong ca: Tùng chưa trả lời, Claude giả định theo đề xuất, chờ duyệt thiết kế) |
| 07/12/2026 | Hà (mẫu, qua Tùng) | Mẫu báo cáo cuối ngày (ví dụ ngày 7/12): 1. Tiền két đầu ca: 200k · 2. Tiền chi: 40k (10 quả bắp nhỏ) · 3. Tiền két còn lại sau chi: 160k · 4. Tiền bán hàng: 161k, Tiền mặt: 131k, Chuyển khoản: 30k · 5. Tổng tiền mặt cuối ca: 291k · 6. Số chai/ly bán ra: 9 · 7. Số chai sữa đã xay còn tồn (cập nhật trên app): 2 · 8. Số chai sữa huỷ do hư, ruồi, hoặc lí do khác (cập nhật app): 0 · 9. Nguyên liệu huỷ (lí do): 0 · 10. Chai, ly huỷ (lí do): 0 · 11. Cập nhật thực tế vấn đề trong ca từ khách hoặc từ chính mình để được hỗ trợ kịp thời |
| 07/12/2026 | Hà và Thầy (Kanta Nguyễn), tin nhắn 11:40–12:36, qua Tùng | Menu chốt (Hà 12:36): MẦM XANH: Mầm đen khoẻ mạnh 17K (Mè đen + Hạt điều); Đậu đen 15k; Mầm vàng thơm ngon 17K (Bắp + Hạt điều); Mầm đỏ hồng hào 15K (Đậu đỏ). MẦM SÁNG: Thanh long đỏ - Đậu đỏ - Hạt điều 20k; Mè đen - Đậu đen - Hạt điều 20k. MẦM LÀNH: Bí đỏ - Hạt điều - Óc chó 25k; Gạo lứt - Hạt điều - Hạnh Nhân 25k. MẦM TRẺ: Matcha - Hạt Điều - Đậu Phộng 30k; Cacao - Hạt Điều - Đậu phộng 30k. Thầy: dùng đậu phộng thì cho cả 2 món Mầm Trẻ, không dùng cho có 1 món; còn buffet nên khách vẫn mix được; "2 món đậu 15K thôi", "Mè đen 17K dc". Hà: nguyên liệu chính để đầu tên món. Hà: Mầm vàng cost 9,6k/1 chai, 8,8k/1 ly. Chưa có số gam cho các món đổi; chưa rõ áp dụng cơ sở nào |
| 07/12/2026 | Tùng (chiều) | Bếp chính: bắt buộc ghi tồn cuối ca khi áp dụng bếp chính. Cần tỷ lệ quy đổi (Hà xem); hoặc ghi lượng dùng khi nấu, cân lại khi đã nấu rồi giao chi nhánh, chi nhánh tính công thức theo hạt đã nấu; vẫn cần biết 1 chai cần bao nhiêu hạt gốc để tính giá vốn (có thể 2 loại công thức: theo hạt chưa nấu để tính chi phí, theo hạt đã nấu để pha chế). Chai tồn cuối ngày cần để đối chiếu. Tân Phú nấu cả mẻ, nấu cho từng loại nguyên liệu, không nấu từng ly. Hạt do bếp nấu sẵn, quầy chỉ xay. Bàn giao bếp → nhân viên phải có biên bản: cân lại, xác nhận ngay lúc đó, ghi vào app luôn. Ngưỡng 2 mức: loại dùng nhiều và loại dùng ít, loại dùng ít % cao hơn. Một nguyên liệu đã nấu dùng cho nhiều món, để chung 1 khay; lượng còn lại có thể không vừa khít chai nguyên. Cần báo cáo chung, đối chiếu chung cho chủ nhiều chi nhánh, gồm chênh lệch, hao hụt. Chai có thể không đối chiếu theo ngày, cuối tháng đối chiếu; có thể giao theo tuần |
| 07/12/2026 | Tùng (chiều) | Trả lời câu hỏi bếp chính: cơ sở mới có thể chung hoặc không chung bếp, cơ sở hiện nay có thể thành chung bếp (quyết định sau), khi đó có thể chuyển ngược nguyên liệu về kho/bếp chính. Chi phí vận hành của bếp tính riêng; đầu tư của bếp tính riêng. Hạt cần nấu, syrup cần nấu; các loại bột không cần nấu, dùng luôn để pha chế. Chia túi: Tùng sẽ hỏi Hà, không chắc. Tỷ lệ quy đổi: trao đổi thêm. Sữa dư: hỏi lại sau. Đồ đã nấu giữ 4 ngày ngăn mát, thành phẩm 2 ngày; đồ đã nấu đến ngày thứ 3 thì bếp lấy về ngăn đá để dồn nấu thành chai bán sớm (cách giao chai đó cho chi nhánh cần trao đổi với Hà). 3 chỗ sửa chính tả ghi chú thoại của Hà là đúng |
| 07/12/2026 | Tùng | Mô hình bếp chính: bếp chính nấu nguyên liệu thành nguyên liệu đã nấu, phân phối cho các chi nhánh (quầy) do nhân viên bán; quản lý giao bao nhiêu, bán bao nhiêu, hôm sau giao thêm. Mục đích: chi nhánh không phải tự nấu (đỡ công, thời gian, mặt bằng, lương), một người nấu cho nhiều chi nhánh. Một vài cơ sở có thể chung một bếp chính, không phải tất cả; có thể có nhiều bếp chính |
| 07/12/2026 | Hà (ghi chú thoại, qua Tùng) | Mỗi chi nhánh định mức theo món (vd 10 món × 5 ly = 50 ly), app ra lượng nguyên liệu cho 50 ly. Đầu ca nhân viên nhập nguyên liệu nhận từ bếp, cuối ca nhập tồn thực; app hiện chênh lệch từng loại trong ca, dưới 5% thì không sao, thỉnh thoảng đổ một chút thì du di. Tồn chuyển hôm sau, app tính bếp cần gửi thêm bao nhiêu để đủ 50 ly. Chai có chai rỗng, chai tồn (nguyên chai sữa) và chai đựng sữa dư (10–20 ml dư khi xay một ly); ghi sữa dư lên app; đối chiếu chai mang đi − bán = chai rỗng + chai tồn + chai sữa dư. Chai giao hằng ngày cùng nguyên liệu, chi nhánh chỉ dán tem. Card giao theo tháng (vd 300), cuối tháng kiểm số còn = giao − đã bán, lệch ít thì du di. Bản sửa chính tả: tài liệu "Bếp chính và chi nhánh" (07/12); 3 chỗ sửa chờ Hà xác nhận: "mỗi món năm ly", "chai nguyên còn 15", "du di" |
| 07/12/2026 | Tùng | Duyệt thiết kế Z16 bản 2 (3 tab Hàng hỏng), chữ "hiện tất cả". Lý do "Khác" chỉ có ở vật tư. Món "Đậu đỏ, óc chó, điều" vẫn bật mà chưa cần công thức |
| 07/12/2026 | Tùng | Món "Đậu đỏ, óc chó, điều": không cần công thức nữa, để như hiện tại; ly bán ở Test - Hạ Long không thành vấn đề |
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
| Hàng hỏng: bước gam | Nguyên liệu bấm Thêm = 100 g, ±50 g (Claude tự chọn) | Tùng | Giữ hay đổi? |
| Công thức Tân Phú | Số Hà gửi chia 5 ra 1 ly (dựa trên 3 món cũ khớp khi chia 5) | Tùng | Xác nhận số Hà gửi là cho 5 ly |
| Tân Phú | Tên 4 món mới đặt theo nguyên liệu | Hà | Tên chính thức |
| Tân Phú nấu | — | Hà | Nấu từng ly hay nấu cả mẻ đầu ca? |
| Bếp chính | Chưa làm; tài liệu "Bếp chính và chi nhánh" (07/12) mục Còn mở | Tùng, Hà | Hệ số nấu; chia túi; số % hai mức ngưỡng và nhóm dùng ít; sữa dư; chai bán sớm từ đồ đông lạnh; đồ đông lạnh có là mặt hàng riêng |
| Chia % cổ đông, chấm công | Chưa làm | Tùng, Hà | Xem `docs/Quyet_dinh.md` mục Đang chờ chốt |
