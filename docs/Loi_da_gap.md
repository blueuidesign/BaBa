# Lỗi Claude đã gặp, và cách tránh

Tùng 25/12/2026 15:59: "ghi mọi lỗi của bạn vào một file nào đó nhé, như vấn đề này, để lần sau phòng tránh".

**Dùng file này thế nào**

- Trước khi thiết kế hoặc code: đọc mục "Tự hỏi trước khi giao" ngay dưới.
- Khi có lỗi do Claude làm ra (Tùng, Hà báo, hoặc test tìm ra): ghi một dòng vào bảng, lỗi mới lên đầu, trong cùng lượt sửa lỗi. Ghi cả lỗi làm việc (hiểu sai, quên bước), không chỉ lỗi code.
- Cột "Cách tránh" phải là việc làm được và kiểm được, không ghi "cẩn thận hơn". Lỗi cùng kiểu xảy ra lần hai thì thêm một câu vào danh sách tự hỏi, hoặc thêm kiểm thử tự động.
- Chỉ ghi nguyên nhân đã kiểm chứng. Chưa chắc thì ghi "chưa rõ".

## Tự hỏi trước khi giao

1. **Ít hoặc không có dữ liệu thì màn hiện gì?** Thử với 0, 1 và nhiều chi nhánh, món, phiếu. Ẩn thứ gì thì phải nói vì sao ẩn và bấm vào đâu để đổi. (L01)
2. **Người mở màn lần đầu có biết đang nhập cho nơi nào, ngày nào không?** (L01)
3. **Dữ liệu cũ còn sót thì sao?** Thử với hàng quá hạn, sổ âm, bản ghi kiểu cũ, không chỉ với kho sạch. (L02, L03)
4. **Bấm hai lần, rớt mạng, hai máy cùng làm thì có ghi hai lần không?** (L05, L06, L07)
5. **Sửa, hủy hay ghi bù thì giờ xảy ra có còn đúng không?** Đơn và phiếu cũ có lấy nhầm số liệu của ngày sau không? (L04, L08)
6. **Câu báo lỗi có đúng chuyện vừa xảy ra không?** Phải tạo lỗi thật rồi đọc lại câu báo trên màn. (L05)
7. **Đã chạy đủ trên production chưa?** So danh sách migration trong repo với production sau mỗi lần đưa lên. (L09)
8. **Điều sắp khuyên hay mô tả đã được chốt khác đi, hoặc đã bỏ khỏi app chưa?** Tìm trong quyết định cũ và code trước khi nói. Nói về một con số thì kiểm mọi màn hiện số đó. (L12, L13, L19)
9. **Người dùng rời màn giữa chừng rồi quay lại thì số đang nhập còn không?** (L16)
10. **Cơ sở chưa cài gì bật tính năng lên thì có biết phải làm gì tiếp không?** (L15)
11. **Nhắc nhở, giới hạn này Tùng có yêu cầu không, hay tôi tự suy ra?** (L14)
12. **Đổi cách trừ kho hay đơn vị cân thì chữ trên màn còn đúng nghĩa không?** Mở từng màn có tên mặt hàng đó, đọc tên và số gam như nhân viên đang đọc. (L17)
13. **Một việc có mấy lối vào? Mỗi lối có ra cùng một màn không?** (L20)
14. **Một màn có hai câu nói cùng một chuyện không?** Giữ một câu. (Tùng 28/12 11:17)
15. **App đã đủ số để tự tính chưa mà vẫn bắt người dùng gõ?** Đếm số lần chạm, số ô phải gõ của đường đi thường gặp. (L22)
16. **Con số trên màn gộp từ mấy nguồn? Người xem có thấy từng nguồn không?** Dòng bị ẩn thì có chỗ nào nói vì sao không? (L26)
17. **Hai bước dùng cùng một đơn vị có thật là cùng một việc không?** (L25)
18. **Sổ dài gấp mười lần thì màn này còn nhanh không?** Đo thời gian trên số dòng như thật, nhất là thứ chạy ở Trang chủ. (L28)
19. **Đã mở màn đó trên app thật, vài lần liền nhau, chưa?** Màn gửi bao nhiêu lệnh cùng lúc? (L29)

## Các lỗi

| Mã | Ngày | Chuyện gì xảy ra | Vì sao | Cách tránh | Tình trạng |
| --- | --- | --- | --- | --- | --- |
| L30 | 30/12/2026 | Rà soát đơn: đơn vừa có chai, ly giấy, ít đường, vừa có card thì số tổng tiền tràn ra mép phải, mất chữ đ (Claude thấy khi quay clip hướng dẫn) | Lúc thu gọn màn ở 0235, phần ghi số món không cho co lại, nên ba phần trên một hàng cộng lại rộng hơn màn 390 px | Hàng có nhiều phần co giãn thì thử với chữ dài nhất từng phần cùng lúc | Đã sửa ở `Order.tsx`, chờ đưa lên app |
| L28 | 30/12/2026 | Trang chủ mở mất 3–5 giây, có lúc quá giờ và thẻ Cần xử lý biến mất không báo (Tùng 30/12 14:49) | Quyền đọc sổ kho gọi hàm kiểm quyền cho từng dòng nên sổ dài ra thì chậm dần; `fn_stock_overview` (0194) tính lại từ đầu cho từng vật tư, rồi `fn_attention` (0207) gọi lại nguyên hàm đó cho từng chi nhánh; Trang chủ chờ đủ mọi phần mới hiện | Bảng nhiều dòng thì quyền viết `outlet_id in (select my_access_outlets())`, đừng gọi `can_access_outlet` theo dòng. Hàm tính cho cả danh sách thì tính một lần, đừng gọi hàm con cho từng mặt hàng. Phần tính lâu của Trang chủ tải riêng, lỗi thì nói ra | Đã sửa, 0236 |
| L29 | 30/12/2026 | Báo đã sửa Trang chủ chậm (0236) nhưng Tùng mở vẫn chờ 10 giây (Tùng 30/12 15:31) | Chỉ đo từng phép tính một mình trong database, không mở app thật; không thấy màn này gửi khoảng 30 lệnh cùng lúc, máy chủ bị hãm khi dồn lệnh nên lệnh nhẹ cũng chờ | Báo màn nào nhanh hơn thì phải mở màn đó trên app thật, mở vài lần liền nhau rồi mới báo. Một màn cần nhiều số liệu thì gom vào một hàm đọc, đừng gửi mỗi thứ một lệnh |
| L27 | 30/12/2026 | Đẩy lên nhánh một bản `canvas.json` rỗng (commit 544fc2e), Tùng chưa thấy | Đoạn lệnh mở file để ghi rồi mới đọc chính file đó, và lệnh commit vẫn chạy dù bước trước báo lỗi | Đọc xong vào biến rồi mới mở để ghi; nối các bước bằng `&&`; xem `git diff --stat` trước khi đẩy | Đã khôi phục ở commit ngay sau, bản trên canvas thiết kế không bị ảnh hưởng |
| L26 | 28/12/2026 | Bảng ở phiếu giao ghi Hạ Long 4/4 ly Mầm Đỏ Hồng Hào trong khi phiếu không giao đậu đỏ, Tùng tưởng số sai (16:18) | Bảng cộng cả ly pha được từ hàng chi nhánh đang có, nhưng màn không nói phần nào có sẵn; loại không phải giao thì ẩn hẳn khỏi phiếu, không ghi lý do | Con số gộp từ nhiều nguồn phải ghi tách từng nguồn ngay cạnh nó; dòng không phải giao vẫn hiện, kèm lý do | Đã sửa (PG41, PG42) |
| L25 | 28/12/2026 | Bước Chia ly điền sẵn số ly của kế hoạch, báo "thiếu N ly" và đòi chia đủ (Tùng báo 16:14) | Tôi hiểu số ly kế hoạch là số ly phải đong, trong khi kế hoạch chỉ đếm ly để tính nguyên liệu, còn chia ly là đong sẵn vào lọ nhỏ, muốn đong bao nhiêu cũng được. Hai việc cùng dùng chữ "ly" nên tôi gộp làm một mà không hỏi | Hai bước dùng chung một đơn vị thì viết ra mỗi bước đo cái gì, rồi hỏi Tùng hai số có phải là một không | Đã sửa (KG35, KG36, CT42–CT44) |
| L23 | 28/12/2026 | Chia ly bắt giảm số ly vì thiếu thanh long, đậu phộng, bột, dù các loại này không nằm trong phần chế biến; màn Chế biến được cũng báo đỏ chúng (Tùng báo 14:29, 14:31). Nút lập phiếu giao bột và cài đặt nguồn nằm lẫn trong màn kế hoạch (14:08, 14:16) | Áp một luật chặn cho mọi loại trong công thức, không hỏi người ở bước đó có làm gì được với loại đó không | Mỗi bước chỉ báo và chặn loại người dùng xử lý được ngay ở bước đó; loại khác đưa sang bước quyết định nó | Đã sửa trên nhánh, chờ duyệt (CT37, CT38, PG32) |
| L24 | 28/12/2026 | Phiếu theo kế hoạch gần như chỉ có ly đong sẵn, phần ly chưa đong không ra nguyên liệu, và không gõ được số lượng (Tùng báo 14:36). Nút Tạo phiếu giao mới ở màn Giao hàng lại mở phiếu theo kế hoạch | Claude tự đặt luật "đủ mọi loại cho cả ly mới giao nguyên liệu", nên thiếu một loại (kể cả thanh long, bột) là cả ly biến mất khỏi phiếu mà màn không nói; gộp hai việc khác nhau vào một nút | Luật tự đặt làm mất dòng khỏi phiếu thì phải hỏi trước; dòng cần mà không giao được vẫn phải hiện, kèm lý do. Tên nút nói gì thì màn mở ra đúng việc đó |
| L22 | 28/12/2026 | Phiếu giao Theo kế hoạch vẫn bắt người dùng xem và gõ gam từng loại, chọn chi nhánh trước rồi mới chọn cách giao (Tùng báo 11:49) | Tôi ghép phần đối chiếu kế hoạch vào màn giao tự do có sẵn, nên người dùng phải tự làm phép tính app đã biết đáp số | Màn nào app đã đủ số để tính thì hiện kết quả trước, chỉ cho chỉnh theo đơn vị người dùng nghĩ (số ly); ô gõ tay chỉ dành cho số app không biết | Đã sửa: phiếu theo kế hoạch tự chia, chỉnh theo ly (PG27–PG29) |
| L21 | 28/12/2026 | Bảng Tổng hợp nguyên liệu ở chi nhánh tự nấu cộng phần đã nấu hai lần (tôi tự thấy khi đọc lại; chỉ Hồng Gai, Hạ Long đang mở màn này) | Coi hàng đã nấu là đã lấy ra khỏi kho, trong khi nó vẫn nằm trong kho | Số "có" phải so với sổ kho thật ở cả bếp và chi nhánh | Sửa ở PR 322, đã lên app 28/12 |
| L20 | 28/12/2026 | Bấm Soạn hàng, giao ra màn khác hẳn Tạo phiếu giao mới và chỉ chia được theo ly (Tùng báo 11:21, 11:23) | Tôi giữ màn Chia cho chi nhánh từ bản đầu, khi đã có màn phiếu đầy đủ | Một việc chỉ có một màn. Thêm lối vào thì đi thử từng lối xem có ra cùng một chỗ | Sửa ở PR 322, đã lên app 28/12 |
| L19 | 28/12/2026 | Trả lời Tùng rằng tiền mua đồ làm quà "không bị trừ vào lãi ở đâu cả", trong khi màn Lãi lỗ từng cơ sở có trừ (Tùng phản bác 08:46) | Chỉ kiểm báo cáo Ngày, Tuần, Tháng rồi nói cho cả app. Hai nhóm màn tính lãi khác nhau: theo giá vốn hàng đã bán và theo tiền đã chi | Nói về cách tính một con số thì tìm hết các màn hiện số đó (`grep` hàm, view) rồi ghi rõ đang nói màn nào | Đã đính chính với Tùng |
| L18 | 28/12/2026 | Nhận việc tính tiền quà vào lãi thì viết code ngay, chưa gửi thiết kế (Tùng nhắc 08:33) | Coi là chỉ đổi số nên bỏ bước thiết kế, dù báo cáo có thêm dòng mới | Thay đổi nào thêm hoặc đổi dòng người dùng nhìn thấy thì gửi ảnh màn trước, kể cả khi phần chính là cách tính | Đã dừng code, vẽ TQ07–TQ10, code sau khi duyệt |
| L17 | 28/12/2026 | Màn Buffet, chi tiết đơn và danh sách đơn ghi "Đậu đỏ khô", trong khi nhân viên cân đậu đã hấp và kho trừ đậu đã nấu (Tùng báo 08:23) | Màn Buffet lấy thẳng tên mặt hàng gốc. Lúc làm màn này, đơn còn trừ hàng gốc nên tên đúng. Từ 0097 (Gò Dầu có hiệu lực từ 09/12, Phan Văn Hớn từ chiều 09/12) đơn chuyển sang trừ hàng đã nấu, nhưng tên trên màn không đổi theo. Ô báo hết hàng và bước Hủy hàng đã bỏ chữ "khô" ở từng chỗ, không sửa từ gốc nên sót Buffet | Đổi mặt hàng bị trừ thì tìm mọi màn hiện tên mặt hàng đó và sửa tên ở một chỗ dùng chung. Có kiểm thử: tên nguyên liệu ở màn bán không chứa "khô" | Đã sửa ở 0229: đổi tên trong danh mục thành "Đậu đỏ", kiểm thử `t_229`. Số kho và giá vốn không sai |
| L16 | 25/12/2026 | Ở Kế hoạch nấu-giao, bấm Nhập hàng rồi quay lại thì mất hết số đã gõ (Tùng báo 16:06) | Số chỉ nằm trong màn đang mở. Màn có nút sang màn khác nhưng không ai thử quay lại | Màn nhập liệu có nút sang màn khác thì phải giữ số trên máy và quay về đúng chỗ; thử đi rồi về, và thử tải lại trang | Đã sửa (`src/lib/planDraft.ts`) |
| L15 | 25/12/2026 | Bật công tắc xong mà kế hoạch vẫn trống, vì còn phải chọn loại nhận từ bếp ở chỗ khác. Tôi chỉ dẫn cũng chưa rõ hai chỗ khác nhau (Tùng báo 16:05) | Bật tính năng cần hai bước mà màn không nói bước còn lại | Bật tính năng xong phải báo việc tiếp theo. Thử từ đầu với cơ sở chưa cài gì, không dùng dữ liệu đã cài sẵn | Đã sửa |
| L14 | 25/12/2026 | App cảnh báo giờ ngâm muộn nhất theo mốc 8 tiếng, Tùng không cần (16:06) | Tùng nói hạt thường ngâm 8 tiếng để giải thích quy trình; tôi biến thành quy tắc nhắc nhở | Kinh nghiệm làm việc không tự thành quy tắc trong app. Muốn nhắc hay chặn thì hỏi trước | Đã bỏ, chỉ ghi đã ngâm bao lâu |
| L13 | 25/12/2026 | Đề xuất video hướng dẫn có bước dán tem, trong khi app đã bỏ bước này từ 21/12 (PR 261) | Dựa vào ghi chú quy trình ca đã cũ | Trước khi mô tả app, đối chiếu với code hoặc các việc vừa xong gần đây | Khung chat dự án tự báo |
| L12 | 25/12/2026 | Khuyên cân lại bắp, trong khi Tùng và Hà đã chốt ngày 14/12 (1 trái = 150 g hạt, tỷ lệ 1) | Không xem quyết định cũ trước khi khuyên | Trước khi nói về định lượng, đọc `Quyet_dinh.md` và ghi chú tỷ lệ sơ chế | Khung chat dự án tự báo |
| L01 | 25/12/2026 | Kế hoạch nấu-giao trông như không nhập được theo chi nhánh (Tùng báo 15:58) | Màn ẩn tab tên khi chỉ có một chi nhánh, và bỏ chi nhánh tự nấu hết ra ngoài mà không nói. Lúc thử, dữ liệu luôn có hai chi nhánh nên không thấy | Không ẩn tên nơi đang nhập. Danh sách bị lọc thì ghi rõ nơi nào bị bỏ ra, vì sao, kèm nút đổi. Thử với 0, 1, nhiều | Đã sửa, PR 318 |
| L02 | 25/12/2026 | Ly mới chia và phiếu giao theo gam lấy hạn bán của hàng cũ đã quá hạn | Bộ thử dựng kho sạch, không có hàng quá hạn còn sót. Kho Bếp test thật thì có | Mọi bộ thử kho phải có một lô quá hạn còn sót | Chưa sửa, chờ Tùng chọn cách tính |
| L03 | 25/12/2026 | Kế hoạch coi hàng quá hạn ở chi nhánh là đang có, nên giao thiếu | Cùng gốc với L02: cộng tồn mà không xét hạn | Chỗ nào cộng tồn để quyết định nấu, giao thì phải xét hạn bán | Chưa sửa, đi cùng L02 |
| L04 | 25/12/2026 | Đơn ghi bù cho ngày cũ lại trừ ly nhận sau ngày bán | Hàm trừ ly không so ngày nhận ly với ngày bán | Tính năng ghi bù phải thử với hàng nhận sau ngày được ghi bù | Luồng test sửa ở 0225, PR 319 |
| L05 | 25/12/2026 | Rớt mạng lúc lưu ở Kế hoạch nấu-giao thì màn báo "Chưa lưu được", trong khi có thể đã lưu | Gộp lỗi mạng với lỗi bị máy chủ từ chối. Rớt mạng thì app không biết máy chủ đã ghi hay chưa | Tách hai loại lỗi. Rớt mạng thì báo chưa rõ đã lưu hay chưa (`flowErrorText`) | Đã sửa, PR 318 |
| L06 | 25/12/2026 | Rớt mạng rồi bấm lại thì ghi hai lần | Mỗi lần bấm app tạo `client_id` mới nên máy chủ không nhận ra là bấm lại | Bấm lại cùng nội dung thì dùng lại `client_id` cũ (`src/lib/retryId.ts`) | Đã sửa, PR 316 |
| L07 | 25/12/2026 | Hai máy cùng bàn giao tiền thì ghi hai lần | Máy chủ không biết số trên màn của máy thứ hai đã cũ | Gửi kèm số đang thấy trên màn; số đã đổi thì từ chối và tải lại | Đã sửa, 0223 |
| L08 | 25/12/2026 | Sửa báo cáo cuối ngày làm giờ đếm nhảy sang lúc sửa, kéo theo số két và kho | Sửa bằng cách hủy rồi ghi lại nhưng không chép giờ gốc | Hàm nào hủy rồi ghi lại phải chép giờ gốc, người ghi và các dấu đi kèm | Đã sửa, 0222 |
| L09 | 23/12/2026 | Migration 0179 duyệt 16/12 nhưng tới 23/12 mới chạy trên production | Quên chạy sau khi merge, không có bước so lại | Sau mỗi lần đưa lên, so danh sách migration của repo với production | Đã chạy bù (sau đó gỡ theo ý Tùng, 0209) |
| L10 | 12/12/2026 | Nhân viên chấm công trong phút 06:10 bị máy chủ đòi lý do nhưng màn không có ô nhập | Màn hình và máy chủ dùng hai cách so giờ khác nhau | Quy tắc theo giờ chỉ tính ở máy chủ, màn dùng giờ máy chủ; thử đúng phút mốc và trước, sau một phút | Đã sửa, 0169, 0170 |
| L11 | 09/12/2026 | Tồn kho Phan Văn Hớn không tải được vì chạy quá 8 giây | View tính lại phần tổng hợp cho từng dòng | View có phần tổng hợp trên sổ kho thì đánh dấu `materialized`; thử với lượng dữ liệu như cơ sở thật | Đã sửa, 0114 |

Các lỗi trước 25/12 lấy từ `CLAUDE.md`, sổ `Thong_tin_cung_cap.md` và ghi chú dự án, nên có thể còn thiếu. Gặp lại thì bổ sung.

## Vì sao bộ test không bắt được

Tùng 28/12/2026 08:25: "Nhớ ghi tất cả các lỗi này để sau phân tích tại sao lại có sự sai sót đó để bổ sung và cải thiện quy trình tést". Từ L17, mỗi lỗi ghi thêm một dòng ở đây. Lỗi trước đó chưa được phân tích theo cách này.

| Mã | Test đã có gì | Vì sao vẫn lọt | Bổ sung vào quy trình test |
| --- | --- | --- | --- |
| L30 | Không | Bộ kiểm thử không đo chiều rộng màn; lúc bấm thử chỉ dùng đơn ngắn | Khi bấm thử Rà soát đơn, thêm một đơn có cả chai, ly giấy, ít đường và card ở màn 390 px |
| L28 | Có, các hàm này đều có kiểm thử và ra số đúng | Kiểm thử chỉ so số, không đo thời gian; kho thử chỉ vài chục dòng nên chậm không lộ ra | `t_236` chặn chính sách đọc kiểm quyền theo từng dòng ở bốn bảng nhiều dòng. Thêm hàm chạy ở Trang chủ thì đo thời gian trên số dòng như thật |
| L29 | Không | Kiểm thử chạy từng hàm một, không có bước mở màn thật với nhiều lệnh cùng lúc | Sau khi đưa lên app: mở màn bằng trình duyệt ở cơ sở test, đếm số lệnh và đo thời gian, lặp ít nhất 5 lần liền |
| L26 | Có test số ly làm được, và số đúng | Test chỉ xét con số, không đọc màn xem người dùng có biết số đó từ đâu ra; dữ liệu thử lúc bấm màn không có chi nhánh nào còn sẵn hàng | Thêm ca chi nhánh đang có đủ hàng vào `flow.test.ts` và script bấm màn |
| L25 | Có case điền sẵn số ly theo kế hoạch, và đạt | Kết quả mong đợi viết theo đúng cách hiểu sai, nên test chỉ xác nhận lại cái sai | Bỏ ca đó, thay bằng ca đong sẵn không liên quan số ly kế hoạch. Quy tắc trong case phải dẫn về lời Tùng hoặc Hà; không dẫn được thì đưa duyệt |
| L23 | Có case thiếu kho khi chia ly, và đạt vì app chặn đúng luật | Dữ liệu thử luôn có đủ bột, thanh long ở bếp nên màn chưa từng hiện cảnh này; case chỉ hỏi "có chặn không", không hỏi "có nên chặn không" | Thêm ca kho bếp hết từng nhóm hàng (đã có trong `t_224` và `flow.test.ts`) |
| L24 | Có case ly chưa đong thì giao bằng nguyên liệu, và đạt | Case luôn có đủ mọi loại ở kho; ca thiếu một loại thì kết quả mong đợi chép theo luật tự đặt (phiếu rỗng), nên test xác nhận luôn cái sai | `flow.test.ts`: thiếu một loại vẫn giao loại kia, ly đong một phần, ly đong cho nơi định giao nguyên liệu. Ca nào kết quả là "không có gì" thì phải hỏi người dùng có thấy hợp lý không |
| L22 | Có bấm thử trọn luồng lập phiếu theo kế hoạch, số kho đúng | Script chỉ xét số đúng hay sai, không đếm người dùng phải chạm và gõ bao nhiêu lần | Mỗi màn chính ghi số lần chạm, số ô phải gõ của đường đi thường gặp; có ô app tự tính được mà bắt gõ thì là lỗi |
| L20 | Có bấm thử cả hai màn, mỗi màn đều gửi phiếu và số kho đúng | Test từng màn riêng, không case nào so hai lối vào của cùng một việc | Với mỗi việc trên Trang chủ, mở từ mọi lối vào và so màn hiện ra |
| L21 | Có test bảng tổng hợp ở bếp | Chi nhánh dùng chung hàm nhưng không có test riêng; lúc bấm thử ở chi nhánh chưa cân mẻ nào nên số vẫn là 0 | Hàm dùng cho cả bếp và chi nhánh thì test cả hai, với kho đã có mẻ cân xong |
| L17 | Bộ test số liệu có nhiều đơn Buffet dùng đậu đỏ, so tiền, kho, doanh thu, và đều đạt. Có cả kiểm thử thứ tự nguyên liệu Buffet | Test chỉ so số, mà số thì đúng. Không case nào đọc chữ trên màn. Kiểm thử thứ tự (`buffetOrder.test.ts`) còn lấy sẵn "Đậu đỏ khô" làm kết quả đúng, vì chép tên từ dữ liệu mà không hỏi tên đó có hợp lý không | Đã có `t_229`: tên nguyên liệu Buffet, nguyên liệu qua bếp không kèm trạng thái (khô, đã nấu…). Còn thiếu: nhóm case "chữ trên màn": với mỗi màn bán, hủy, cân, so tên và đơn vị đang hiện với mặt hàng thật sự bị trừ trong sổ kho. Kết quả đúng phải lấy từ nghiệp vụ, không chép từ màn đang chạy |
| L18 | Không áp dụng, lỗi bước làm việc | Không có bước kiểm "đã có ảnh thiết kế được duyệt chưa" trước khi viết code | Không cần test, làm theo cột Cách tránh |
| L19 | Không áp dụng, lỗi trả lời | Câu trả lời chỉ dựa trên hai hàm báo cáo đang sửa | Khi test tiền chi, so cả báo cáo Tháng lẫn Lãi lỗ từng cơ sở và ghi rõ vì sao hai số khác nhau |
