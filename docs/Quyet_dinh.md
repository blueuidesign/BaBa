# Quyết định đã chốt · Kho BaBa

Phiên bản 1.0 · 06/12/2026 · Người quyết định: Tùng (nghiệp vụ hỏi Hà) · Người ghi: Claude

File này gom các quyết định **đang còn hiệu lực**, xếp theo chủ đề, để không phải lục lại từng biên bản. Mỗi dòng ghi ngày chốt. Quyết định nào đã bị thay thì ghi ở cột "Thay cho".

**Thứ tự ưu tiên khi tài liệu mâu thuẫn:** quyết định mới nhất trong chat → `docs/bien-ban/` → file này → User Stories → Thiết kế DB. Chốt quyết định mới thì sửa file này trong cùng PR.

---

## 1. Nguyên tắc chung

| Quyết định | Ngày | Thay cho |
| --- | --- | --- |
| Sổ cái chỉ thêm: sai thì tạo bản ghi đảo hoặc điều chỉnh kèm lý do, không sửa đè, không xóa nghiệp vụ. Ngoại lệ có chủ ý: đánh dấu tặng, cách nhận tiền, tên khách sửa thẳng trên đơn (giữ số đơn), ghi `audit_log` | 09/11, 15/11 | — |
| App chỉ dùng khi có mạng. Mất mạng thì hiện màn "Mất mạng" chặn app | 18/11 | Hàng đợi ngoại tuyến |
| Chưa có bản thử trước khi phát hành. Khi nhiều người dùng thì phải test kỹ trước mỗi lần phát hành | 18/11 | — |
| Thiết kế màn mới trước, Tùng duyệt rồi mới code (khi Tùng yêu cầu thiết kế trước) | 09/11 | — |
| Claude được tự merge PR khi CI xanh. Chạy migration trên production phải hỏi Tùng trước | 17/11 | Tùng tự merge |
| Không xóa cơ sở Tùng không chỉ định. Dữ liệu test được xóa hẳn | 16/11 | — |
| Repo công khai: không đưa bí mật (khóa, mật khẩu, chuỗi kết nối) vào repo hay chat | 17/11 | — |

## 2. Cơ sở, người dùng, phân quyền

| Quyết định | Ngày | Thay cho |
| --- | --- | --- |
| Đa cơ sở, đổi cơ sở một chạm. Ba tầng quyền: admin (mọi cơ sở), chủ cơ sở, nhân viên | 09/11 | — |
| Chỉ admin tạo cơ sở mới | 12/11 | — |
| **Admin chọn món bán ở từng cơ sở** từ danh sách đầy đủ, có chép thực đơn từ cơ sở khác (`/quan-tri/thuc-don`) | 06/12 | Thực đơn mặc định theo mô hình, sửa trong DB |
| **Cọc mặt bằng** (loại mới trong nhóm đầu tư, 0076): tính vào tiền đầu tư ban đầu, không khấu hao, không trừ vào lãi tháng nào, nhận lại khi hết thuê | 07/12 | Cọc ghi ở loại vận hành Mặt bằng |
| Tân Phú: mô hình Takeaway vỉa hè. Thực đơn riêng (0072, 0073): Mầm Đỏ, Mầm Đen, Mầm Vàng, Mầm Sáng Hồng Hào (bật lại 06/12), Mầm Sáng Trí Tuệ, Buffet + 4 món mới chỉ bật ở Tân Phú (Mè đen điều đậu đen 20k, Điều óc chó gạo lứt 25k, Matcha óc chó 30k, Cacao đậu phộng 30k). Món đổi công thức thì tạo món mới, món cũ ở Phan Văn Hớn giữ nguyên. **Từ 08/12 (0079, menu chị Hà chốt 07/12):** Mầm Xanh: Mầm Đen Khỏe Mạnh 17K (mè đen + điều), Đậu đen 15K, Mầm Vàng 17K, Mầm Đỏ 15K · Mầm Sáng: Mầm Sáng Hồng Hào 20K, Mè đen - Đậu đen - Hạt điều 20K · Mầm Lành: Mầm Sáng Trí Tuệ 25K, Gạo lứt - Hạt điều - Hạnh nhân 25K · Mầm Trẻ: Matcha - Hạt điều - Đậu phộng 30K, Cacao - Hạt điều - Đậu phộng 30K · Buffet. Chỉ Tân Phú; giá, dòng khác cơ sở khác nên dùng món riêng. Món chưa có tên chính thức đặt theo nguyên liệu. 4 món chưa có số gam vẫn bán, chỉ trừ chai, nhãn, túi, syrup. **Từ 08/12 (0080):** màn Ghi đơn Tân Phú chỉ hiện tên dạng công thức (short_name), tên chính thức giữ ở name, chốt tên chính thức thì đổi lại; Mầm Đỏ, Mầm Sáng Hồng Hào có bản riêng cho Tân Phú. Buffet thuộc dòng Mầm Trẻ ở mọi cơ sở. **Từ 08/12 (0085):** công thức 1 ly Đậu đen: đậu đen 50 g, đường 50 ml; Matcha - Hạt điều - Đậu phộng: đậu phộng 20 g, điều 12 g, matcha 3 g, đường 50 ml; Mè đen - Hạt điều: điều 20 g, mè đen 15 g, đường 30 ml. Mọi thay đổi menu chỉ áp dụng Tân Phú; Phan Văn Hớn giữ menu tháng 11, sau này mới chép sang | 03/12, 06/12, 08/12 | Xe lưu động; bán giống Phan Văn Hớn |
| Nhân viên: Báo cáo, Hóa đơn, Chi phí chỉ xem Ngày và Tuần (lùi được kỳ trước); xem và thêm chi phí, không sửa, hủy; không xem Lịch sử bản ghi, không thấy Quản trị hệ thống. Lựa chọn không dùng được thì ẩn, không làm mờ | 17/11 | — |
| Nhân viên sửa, hủy **mọi đơn** có ngày bán trong 7 ngày gần nhất, có lịch sử. Đổi ngày bán chỉ chủ cơ sở, admin | 21/11 | Chỉ chủ cơ sở sửa đơn (15/11) |
| **Chấm công** (chưa làm; thiết kế CC01–CC06 chờ duyệt): chấm công đầu ngày trước 06:10, tính giờ làm từ 06:00; bán đến 11:00; chấm công cuối ngày không quá 11:30; ghi cuối ngày không quá 14:00. Mỗi lần chấm chụp 2 ảnh cơ sở. Chưa ghi cuối ngày: thông báo tới app và tới chủ, lưu làm báo cáo nhân viên cuối tháng; bắt buộc ghi cuối ngày trước khi chấm công ngày tiếp theo | 08/12 | Ghi cuối ngày không bắt buộc (17/11) |
| **Chấm công, chốt chi tiết**: chấm trước 06:10 thì tính công từ 06:00, chấm sau 06:10 thì tính từ giờ chấm; giờ công kết thúc 11:00; mỗi lần chấm 2 ảnh cơ sở, không cần ảnh mặt; ảnh giữ 45 ngày; các mốc giờ dùng chung mọi cơ sở; bếp tạm thời không chấm công; Ghi đầu ngày là một chức năng chia 3 bước: chấm công, ảnh, tiền có sẵn trong két | 08/12 | — |
| **Chấm công, chốt 16:16**: hôm trước chưa ghi cuối ngày thì chưa chấm công hôm nay được, nhân viên ghi bù đúng ngày đó; chấm ra sau 11:30 vẫn chỉ tính tới 11:00; về sớm trước 11:00 thì tính tới giờ chấm ra; hạn chấm công cuối cùng 15:00, quá giờ đó chưa chấm ra thì ngày đó không tính công; chủ đứng bán chọn chi nhánh mình bán và làm như nhân viên | 08/12 | "Ghi cuối ngày không bắt buộc" (với ngày có chấm công) |
| Tạm thời **Tân Phú dùng bếp chính**, Phan Văn Hớn chưa. Hà là chủ cơ sở Bếp chính 01 (đã thêm 08/12). Chưa cần nhắc chủ khi chưa bấm nhận tiền | 08/12 | — |
| Bếp: **bắp và bí đỏ có qua bếp, thanh long đỏ thì không**. Đồ nấu hôm nay bán tới hết ngày kia (ngày nấu + 2), tạm thời. Danh sách hộp bổ sung sau. Không làm nút "Đã bù" cho tiền giao thiếu | 08/12 | — |
| **Báo cáo cuối ngày chỉ sinh một lần**: nhân viên không tự sửa, hoàn tác bản ghi cuối ngày, kể cả trong ngày; chủ bấm "Cho sửa báo cáo" (trong 3 ngày kể từ ngày của báo cáo) thì nhân viên ghi lại một lần; bản cũ giữ trong sổ; chủ cơ sở tự sửa như trước. Migration `0091` | 08/12 | Nhân viên sửa được trong ngày (0058) |
| **Chủ sửa giờ công** (thiết kế CC06, làm ở `0093`): chủ cơ sở sửa giờ công một ngày của một người ở Bảng công, bắt buộc ghi lý do; bản app tự tính và các lần sửa cũ vẫn xem được; nhân viên nhận thông báo. Ngày quên chấm vào hẳn chủ cũng ghi công được (Tùng 08/12 17:31, `0094`). Xóa ảnh chấm công quá 45 ngày để sau. Bảng công xuất file CSV | 08/12 | |
| **Phiếu chuyển kho** (đợt 1 Bếp chính, `0095`, màn `/giao-hang`): bếp lập phiếu giao, chi nhánh xác nhận thì hàng vào kho; cân lại khác thì chủ chốt số nào là chuẩn, trong lúc chờ kho ghi theo số phiếu; hủy được khi chưa nhận. Cùng loại phiếu dùng cho chiều trả về bếp | 08/12 | |
| **Mẻ nấu và mặt hàng đã nấu** (`0096`, màn `/bep/me-nau`): bếp ghi cân trước, cân sau cho từng mẻ; kho bếp trừ hàng gốc, cộng hàng đã nấu kèm ngày nấu. Từ `0102`: ghi số cân trước là mẻ "đang nấu", nấu xong mới ghi số cân sau; danh sách chỉ gồm nguyên liệu do bếp nấu. Mặt hàng đã nấu do app tự tạo khi bếp nấu lần đầu (Tùng 08/12 18:19). **Tân Phú trừ nguyên liệu đã nấu khi bán, kể cả khi bếp chưa hoạt động, sổ âm cũng được** (Tùng 08/12 18:21; làm ở `0097`: `outlets.sells_cooked`, `ingredients.cooked_at_kitchen`, áp dụng cho các nguyên liệu chính trong công thức Tân Phú trừ thanh long đỏ; giá vốn không đổi) | 08/12 | |
| **Màn Bán báo hết nguyên liệu** (`0098`, thiết kế CN04–CN06): chi nhánh dùng bếp thấy "Còn ~1 ly" khi chỉ còn 1 ly (Tùng 08/12 19:41, `0100`; trước đó em tự chọn 3 ly) và "Hết <nguyên liệu>" theo sổ đồ đã nấu; vẫn bán được, app hỏi lý do (mỗi nguyên liệu một lần trong ngày), lưu lịch sử, báo chủ; có phiếu giao chưa nhận thì hỏi "Bán trước" hay "Nhận hàng ngay". Chỉ áp dụng cho mặt hàng chi nhánh đã từng nhận từ bếp | 08/12 | |
| **Cân nguyên liệu và đối chiếu lúc ghi cuối ngày** (`0099`, thiết kế CN09, CN11): chi nhánh dùng bếp phải cân mọi mặt hàng đã nấu đang có trên sổ; lẽ ra còn = sổ − phần trong chai tồn; lệch quá max(5% lượng dùng trong ngày, 3 g) thì phải ghi lý do và báo chủ; sổ kho chỉnh theo số cân. Số 3 g là tạm (Tùng 08/12 17:08), chờ Hà. Sữa lẻ và phiếu trả về bếp chưa làm | 08/12 | |
| **Kế hoạch giao của bếp** (`0101`, màn `/bep/ke-hoach`, thiết kế BC02, BC03): bếp nhập số ly từng món cho từng chi nhánh (mặc định 3 ly × 3 ngày), app ra gam cần giao và cần nấu, rồi mở phiếu giao điền sẵn. Kế hoạch không lưu | 08/12 | |
| **Kế hoạch giao được chốt, Mẻ nấu và Chia hàng theo kế hoạch** (`0103`, thiết kế BC01–BC05b; Tùng 08/12 19:54, 20:02): thay dòng trên ở chỗ "không lưu". Kế hoạch làm hai bước, bấm "Chốt, bắt đầu nấu" thì lưu lại; mỗi bếp một kế hoạch đang chạy, chốt mới thay bản cũ. Mẻ nấu liệt kê từng loại theo kế hoạch kèm "Cần X g đã nấu". Màn Chia hàng (`/bep/chia-hang`) ghi số cân từng túi rồi lập phiếu giao cho mọi chi nhánh một lần. Bột trong công thức đi cùng phiếu giao, không nấu. Trang chủ bếp xếp việc theo thứ tự; tab thứ hai của bếp là Giao hàng | 08/12 | |
| **Kho bếp theo lô** (`0105`, thiết kế BC11, BC01, BC02): kho bếp chia 4 nhóm Gốc, Đã nấu, Cấp đông, Vật tư; đồ đã nấu và cấp đông hiện theo lô có ngày (hàng ra lấy lô cũ trước nên số còn thuộc lô mới nhất), lô đã qua ngày bán cuối ghi Hết hạn; thẻ Đang giao liệt kê phiếu chưa nhận. Trang chủ bếp có dòng chi nhánh đã ghi cuối ngày (chỉ để theo dõi) và thẻ Kho bếp 4 dòng. Kế hoạch giao có Lịch sử | 08/12 | |
| **Thiết lập** (`0106`, BK12, CN10): mọi số đã chốt sửa ở màn Bếp và chi nhánh (Tài khoản → Thiết lập), có lịch sử thay đổi; admin và chủ cơ sở sửa, bật dùng bếp chỉ admin; danh sách hộp để trừ bì | 08/12 | |
| **Báo cáo cho chủ: Cần xử lý, Đối chiếu kho, Hạn dùng** (`0108`, BK02, BK04, BK05, BK10): chỉ chủ cơ sở và admin xem; tiền của phần lệch tính theo giá chuẩn hàng gốc, đồ đã nấu tỷ lệ tạm 1:1 | 09/12 | |
| **Báo cáo bếp** (`0109`, BK08, BK20): bếp không bấm chốt ngày, app tự gom việc trong ngày thành báo cáo ngày (Tùng 08/12 15:56, theo thiết kế BK20); báo cáo theo kỳ chỉ chủ bếp và admin xem; đồ nấu ra chia năm phần, phần còn trong kho và đang giao lấy bằng phép trừ; tiền theo giá hạt gốc, tỷ lệ tạm 1:1 | 09/12 | |
| **Hao hụt và Giá trị hàng tồn** (`0110`, BK07, BK09): hao hụt = tặng + hủy (chai và nguyên liệu) + chênh lệch khi cân, lấy cùng nguồn với mục Hao hụt ở Doanh thu; lệch giao nhận do bếp chịu; lệch tiền két và chênh tỷ lệ nấu xem riêng, không cộng vào. Giá trị hàng tồn: số trên sổ theo giá chuẩn, sổ âm tính 0, cộng phiếu chưa nhận; chỉ chủ cơ sở và admin | 09/12 | |
| **Báo cáo nhân viên trong tháng** (`0111`, CC05): mở từ Bảng công khi chọn một người; ca là ngày người đó có chấm vào; két lệch, nguyên liệu lệch vượt mức, chai hủy theo bản ghi cuối ngày của các ca; bán khi sổ hết theo người bấm; chủ xem mọi người, nhân viên xem của mình (câu hỏi 8 chờ Tùng) | 09/12 | |
| **Tổng quan chuỗi** (`0112`, BK01, BK03): `/tong-quan`, mở từ tab Báo cáo khi quản lý từ 2 cơ sở; Ngày có Cần xử lý, số từng cơ sở, bếp, tiền chờ nhận, lãi gộp, hao hụt; Tuần, Tháng có so sánh cơ sở và lãi ròng cả chuỗi = cộng lãi ròng các cơ sở (hao hụt gồm cả chênh lệch khi cân). Chọn "Cả chuỗi" ở thanh chọn cơ sở (BK19) chưa làm: tạm vào bằng link | 09/12 | |
| **Kiểm kho** (BK21, BK22; `/kho/kiem-ke`): đếm theo tab (chi nhánh: Vật tư, Bột và syrup, Tất cả; bếp thêm Hạt gốc, Cấp đông), thấy số lẽ ra còn, lưu nháp trên máy; bước Xem lệch có tiền theo giá chuẩn (chỉ chủ thấy tiền), lý do bắt buộc cho dòng lệch (Vỡ, hỏng chưa ghi hủy · Dùng ngoài bán · Đếm nhầm lần trước · Khác), lưu thì sổ chỉnh về số đếm bằng dòng điều chỉnh. Đồ đã nấu không đếm ở đây | 09/12 | |
| **Đổi tên Tân Phú thành Gò Dầu** (Tùng 08/12 22:26, `0107`) | 08/12 | |
| **Bếp chính không bán** (Tùng 08/12 21:59): ở cơ sở bếp không có ghi đơn, không có danh sách đơn; các đường dẫn đơn mở ở bếp thì về Trang chủ | 08/12 | |
| **Trả về bếp và cấp đông** (`0104`, thiết kế BC06–BC10, CN12; biên bản 08/12 mục 10, 21): phiếu có loại giao đi (PG-), trả về vì hết hạn, trả về vì lý do khác (TV-). Ghi cuối ngày ở chi nhánh dùng bếp: mặt hàng đã nấu có lô mới nhất hết hạn bán trong ngày (ngày nấu + `cooked_sell_days`) thì số vừa cân được trả về bếp đã giao lô đó; hoàn tác cuối ngày thì hủy phiếu trả nếu bếp chưa nhận. Bếp nhận thì hàng vào mặt hàng cấp đông (`ingredients.frozen_of`), không tính vào lượng có thể giao. Người gửi nhắc nơi nhận được (`fn_remind_transfer`). Phiếu từ Chia hàng gắn kế hoạch để hiện "Đủ cho" | 08/12 | |
| **Xem như người khác** (0139): chỉ xem, không lưu được; riêng mr.tungvx@gmail.com; mục ở Tài khoản; mỗi lần xem ghi nhật ký `view_as_logs` | 10/12 11:05 | — |

## 3. Ghi đơn

| Quyết định | Ngày | Thay cho |
| --- | --- | --- |
| Ghi từng đơn bằng lưới ô món, 2 bước: chọn món → rà soát (Nhận tiền, Khách hàng) → Lưu đơn, popup thành công tự đóng 5 giây | 15/11 | Lưu 1 bước, Hoàn tác |
| Chai hay cốc giấy: nút cốc chung bên ngoài ô, ô bán cả hai thì chia đôi hình | 14/11 | — |
| Ít đường = 20 ml syrup mỗi phần (mặc định 30 ml). Nút muỗng có dấu trừ, xám khi tắt | 17/11 | — |
| Giảm giá: 10% · 5% · Theo tiền (mỗi phần hoặc tổng đơn); mặc định 10% tất cả phần. Lựa chọn phụ kiểu viền xanh | 20/11 | 5% mặc định; 5.000 đ mặc định (19/11) |
| Chủ cơ sở đổi ngày bán: nhiều đơn một lúc, tối đa 7 ngày gần nhất, không cần lý do | 19/11 | — |
| Hóa đơn: chip Hôm nay · Hôm qua · Tháng này · Tất cả; Tất cả có lọc Từ ngày – Đến ngày; đánh dấu nhận tiền, tặng chỉ cho đơn chưa đánh dấu, muốn đổi thì vào Sửa đơn | 15/11, 02/12 | — |
| **Buffet**: cuối nhóm Mầm Xanh; combo 2 cao cấp + 1 phổ thông 30k, 3+1 35k, 2+2 35k (giá cố định, chỉ sửa gram), mục Khác tự chọn sửa được giá; 11 nguyên liệu (cao cấp: óc chó, hạnh nhân, điều); Thêm = 20 g rồi ±5 g; nhiều chai Buffet một đơn. Ô **số chai** cùng hàng Chai/Cốc (nhiều chai giống nhau một dòng); bỏ nút "Thêm chai Buffet khác" (07/12) | 21/11, 07/12 | Buffet tự chỉnh giá mọi chai |

## 4. Kho, nguyên liệu, giá vốn

| Quyết định | Ngày | Thay cho |
| --- | --- | --- |
| Nguyên liệu, syrup, bao bì **trừ lúc bán** theo công thức từng dòng đơn. Nấu chỉ là tiện ích "Tính nguyên liệu để nấu" | 17/11 | Trừ lúc ghi nấu |
| Ghi cuối ngày không bắt buộc, không khóa ngày: Chai hủy (trừ kho) → Tồn (thống kê) → Kiểm tiền → **Hàng hỏng** (ba tab Đã nấu · Gốc · Vật tư; đã nấu trừ kho tạm 1-1; lý do từng dòng; chi tiết tùy chọn; tùy chọn) → Xác nhận (chỉ xem lại) | 17/11, 07/12 | Đối chiếu đếm chai, khóa ngày; 4 bước |
| Tồn kho được phép âm (do hệ thống tính). Số người dùng gõ phải dương | 11/11 | — |
| Giá vốn theo **giá chuẩn có phiên bản** (ngày bắt đầu áp dụng). Đổi giá thêm phiên bản mới, giá cũ giữ cho quá khứ. Giá vốn chụp vào dòng đơn lúc bán | 13/11, 06/12 | — |
| Bao bì mỗi chai: chai + nắp, nhãn, card, dây gai. Mỗi cốc: ly giấy (nắp đi kèm), ống hút, nhãn, lót ly | 17/11 | — |
| **Túi đựng tính theo đơn từ 17/11**: n phần → n/2 túi 2 ly + 1 túi 1 ly nếu lẻ; tiền túi = số túi thật × 350 đ (70.000 đ/kg, ~200 túi/kg, cả hai loại). Không chia vào từng ly. Báo cáo chung gộp vào "Giá vốn hàng đã bán", trang Chi tiết giá vốn tách riêng | 17/11, 06/12 | 1 túi mỗi phần trong bao bì (0061) |
| Giá vốn mới từ 06/12: đậu đen 70k/kg, gạo lứt 25k/kg, đậu phộng 60k/kg (chờ chạy 0067) | 06/12 | — |
| **Hủy nguyên liệu** (hạt và nguyên liệu tươi gộp chung): chọn nguyên liệu, lượng, lý do bắt buộc; nhân viên làm được; trừ kho; tiền hủy theo giá chuẩn vào mục Hao hụt. Chai, ly hủy vẫn ghi ở Ghi cuối ngày | 06/12 | — |
| Hủy nguyên liệu chia **Đã nấu · Gốc** (tab); lý do theo từng dòng: Quá hạn, Hỏng, Đổ/rơi; ô chi tiết tùy chọn; đã nấu nhập gam đã nấu, trừ kho tạm 1-1 (vẫn trừ kho) | 07/12 | Một lý do chung cho cả phiếu; 8 lý do của 06/12 |
| **Bếp chính và chi nhánh** (chưa làm; mô hình Tùng và Hà chốt 08/12). Bếp nấu, đóng túi, cân, lập phiếu giao; chi nhánh xác nhận trên phiếu (cân lại được; túi không trừ bì, hộp trừ khối lượng hộp) thì hàng vào kho chi nhánh. Mức giao ban đầu: mỗi món 3 ly một ngày, mỗi lần giao đủ 3 ngày, tức 9 ly một món, sửa được. Bếp ghi số ly cho từng chi nhánh, app cộng ra lượng phải nấu rồi chia; phiếu giao ghi gam từng nguyên liệu và số ly, chai từng món tương ứng. Tỷ lệ gốc ↔ đã nấu tạm 1:1, cập nhật sau; công thức ghi theo gam đã nấu. Cuối ngày chi nhánh cân nguyên liệu còn lại (tổng cân − khối lượng hộp, sau có danh sách hộp), ghi chai tồn (nguyên chai) và sữa lẻ (ml), hủy thì ghi lại, không theo dõi chai đựng sữa lẻ; lệch dưới 5% cho qua, hơn thì cảnh báo và nhân viên ghi lý do. Đồ đã nấu giữ 4 ngày, hết 3 ngày thu hồi về bếp cấp đông (cách dùng đồ cấp đông đang hỏi Hà). Bếp và chi nhánh đều có kho, giữ nguyên liệu thô, vật tư, đồ đã nấu; bếp chuyển số lượng lớn hàng không cần nấu. Cần báo cáo chung chi phí nấu ở bếp với doanh thu, chi phí chi nhánh, đối chiếu khớp kho, giá trị hàng tồn. Phương án thiết kế chờ duyệt: tài liệu "Bếp chính và chi nhánh" (https://claude.ai/artifact/8MHqGMridddrwur9VCANa9), tab Phương án thiết kế | 08/12 | Hà 07/12: 5 ly mỗi món; Tùng 07/12: hai bên cân chung ghi một lần, ngưỡng hai mức |
| **Bếp chính và chi nhánh, chốt thêm 08/12 13:49** (chưa làm; riêng cơ sở "Bếp chính 01" đã tạo ở 0087). Sổ hết nguyên liệu vẫn cho bán, màn Bán cảnh báo và có cách xử lý. Chưa xác nhận nhận hàng mà bán thì cảnh báo, có hộp thoại xác nhận, lưu lịch sử; mọi bước nghiệp vụ đều lưu lịch sử. Sữa lẻ: theo dõi lượng sữa (ml), không theo dõi cái chai đựng; đổ thêm cho đầy rồi bán thì trừ một vỏ chai. Đồ đã nấu đi kèm ngày nấu. Chi nhánh cân lại khi nhận thì chọn số nào là chuẩn; khác số bếp giao thì chủ xác nhận lại. Thêm mục **Hao hụt chênh lệch**, không gộp vào Hủy: bếp cân thiếu mà lấy số chi nhánh thì bếp chịu, lệch khi cân cuối ngày thì chi nhánh chịu. Bếp không tính lãi lỗ khi nấu. Các loại hạt đều nấu ở bếp; bếp giao 3 ngày một lần; mỗi túi một loại nguyên liệu. Syrup tính và nhập theo ml. Vật tư tạm thời kiểm cuối tháng. Đồ cấp đông để được cả tháng. Công thức Phan Văn Hớn tạm coi là gam đã nấu, 1:1. Một chai một tem, một ly một tem. Biên bản `docs/bien-ban/2026-12-08_bep-chinh-chi-nhanh-cham-cong.md`; 43 màn thiết kế BC, CN, CC, BK chờ duyệt | 08/12 | Phương án sáng 08/12: cân lại khác phiếu thì lấy số chi nhánh; lệch khi cân vào Hao hụt chung |
| **Đậu đen** (0086): "Đậu đen" và "Đậu đen xanh lòng" là một nguyên liệu. Giữ mục "Đậu đen" (mã u_f07d2f0a, có tồn kho, công thức Tân Phú); mục "Đậu đen xanh lòng" (dau_den, chưa phát sinh gì) chuyển ngừng dùng | 08/12 | Hai mục đậu đen riêng |
| **Vật tư Card, Tem** (0083): đổi tên `card` thành "Card thẻ Bạn có biết", giá chuẩn 242,31 đ/chiếc (2.600 chiếc giá 630.000 đ); `nhan` (nhãn dán, tem) thành "Tem dán ly", 325 đ/chiếc (2.000 chiếc giá 650.000 đ); áp dụng từ 08/12 | 08/12 | Tên Card, Nhãn |
| **Chi phí: người ghi và bộ lọc** (0084): mỗi khoản trong Lịch sử chi ghi tên người ghi, chữ nhỏ màu xám (khoản tự sinh từ nhập kho: người nhập kho; khoản từ file Excel cũ: không ghi). Đầu màn có nút Thêm (icon + chữ) và Lọc (chỉ icon), cả hai không viền. Bộ lọc: Người ghi, Nguồn (Ghi tay · Từ nhập kho), Hiện khoản đã sửa/hủy (mặc định vẫn hiện); áp cho cả biểu đồ và Lịch sử chi; nhân viên dùng được. Hàng chip nhóm giữ trong Lịch sử chi, không chuyển vào bộ lọc. Admin sửa được tên người dùng ở màn Nhân viên | 08/12 | — |
| **Hủy hàng hỏng** (đổi tên từ Hủy nguyên liệu, 0082): màn riêng chỉ chủ cơ sở, giống bước Hủy hàng hỏng của Ghi cuối ngày (3 tab Đã nấu · Gốc · Vật tư), ngày hủy trong 7 ngày gần nhất, ghi nhiều lần (mỗi lần một phiếu), có danh sách phiếu theo tháng. Cả hai nơi có **Người hủy** (người làm hỏng hoặc phát hiện; mặc định người đang dùng máy) và **Người phụ trách** (người chịu trách nhiệm ca/cơ sở; mặc định chủ cơ sở), chọn từ nhân viên và chủ cơ sở; hiện tiền ước tính theo giá chuẩn. Chọn ngày thuộc tháng trước thì cảnh báo đổi báo cáo lãi tháng đó. Ghi cuối ngày: Chai hủy → Chai tồn → Hủy hàng hỏng → Kiểm tiền → Xác nhận | 08/12 | Nhân viên ghi ở màn riêng; màn riêng không có vật tư; Kiểm tiền trước Hàng hỏng |
| Món "Đậu đỏ, óc chó, điều" giữ bật, không cần công thức (ngoại lệ Tùng chốt, dù bán sẽ không trừ nguyên liệu) | 07/12 | — |
| **Dán tem vào ly, chai** (0135): bước ở thẻ Hôm nay của chi nhánh, sau Chụp ảnh, trước Bán. Nhân viên ghi số ly, số chai đã dán tem, ghi nhiều lần trong ngày, hoàn tác có lý do. Chỉ để báo cáo, so với số ly, chai đã bán; không trừ kho, bán vẫn trừ tem như cũ | 10/12 | — |
| **Hộp theo từng chi nhánh** (0135): chủ cơ sở ở bếp chính đặt hộp cho từng chi nhánh của bếp; nhân viên chỉ thấy hộp chi nhánh mình. Phan Văn Hớn: Hộp inox 140,2 g, Hộp trắng trung 37,2 g, Hộp trắng nhỏ 15,4 g. Gò Dầu: Hộp 1290 ml 79,1 g, 780 ml 61,9 g, 490 ml 38,1 g, 280 ml 27,2 g, 150 ml 16,7 g. Lúc cân chọn hộp và số hộp đặt lên cân cùng lúc (trừ bì = hộp × số hộp); một nguyên liệu đóng nhiều hộp thì cân nhiều lần, app cộng lại. Cân lại hàng nhận cũng có số hộp | 10/12 | Danh sách hộp chung cả chuỗi (0106) |
| **Nước đường đếm lúc ghi cuối ngày** (0138, chi nhánh dùng bếp): chai nguyên × 330 ml + chai dở cân lên, trừ vỏ 19,9 g mỗi chai, quy 110 g = 100 ml (tạm, Tùng cập nhật sau); sổ syrup chỉnh về số đếm, lệch vào hao hụt | 10/12 | Nhập chai dở 1/5–4/5 (09:1x) |
| **Phiếu giao theo kế hoạch có vật tư** (Chia hàng): mỗi chi nhánh gửi kèm chai, ly, nắp, tem, card… trong cùng phiếu giao. Phiếu giao tay vẫn có tab Vật tư | 10/12 | Vật tư chỉ giao bằng phiếu riêng (09/12 17:4x) |
| **Kho 4 loại, ngâm hạt** (0136, thiết kế KH01–KH12 Tùng duyệt 10/12 10:11): Khô (tên mới của Gốc) · Đã ngâm · Đã nấu · Cấp đông. Loại cần ngâm: đậu đỏ, hạt điều, hạnh nhân, đậu đen, gạo lứt, óc chó; ghi Mẻ ngâm (khô → đã ngâm), Mẻ nấu lấy từ đã ngâm; loại khác nấu thẳng từ khô. Lấy từ kho có sẵn, chỉ ngâm phần thiếu, cho phép ngâm và lấy dư. Tỷ lệ ngâm, tỷ lệ nấu tạm 1, Tùng báo sau; tỷ lệ nấu loại cần ngâm tính từ đã ngâm. Chưa cảnh báo đồ đã ngâm để lâu. Mỗi loại nhập thẳng được (bắt buộc chọn loại, mặc định Khô), nhập thẳng hàng trung gian hiện riêng ở Tổng quan. Bếp hủy được mọi loại, tiền theo giá hàng khô | 10/12 | Kho 3 nhóm Gốc · Đã nấu · Cấp đông; nấu thẳng từ gốc |
| **Kế hoạch giao theo chi nhánh, vật tư trong kế hoạch** (0136): mỗi chi nhánh một dòng mặc định số ngày × chai mỗi món mỗi ngày, áp dụng rồi sửa từng món; gợi ý nhỏ bán TB 7 ngày (chai, ly) và chai tồn; vật tư bếp gõ tay từng chi nhánh, kèm chi nhánh còn, bếp còn, chốt thì vào phiếu giao | 10/12 | Mức mặc định chung 3 × 3 cho mọi chi nhánh; vật tư chỉ thêm ở Chia hàng |
| **Giờ mở chấm ra và ghi cuối ngày** (0137): chấm công cuối ngày mở từ 10:00, chấm sớm thì công tính theo giờ thực tế (tới giờ chấm ra); ghi cuối ngày hôm nay mở từ 10:40; hai mốc sửa ở Thiết lập | 10/12 | Chấm ra tới lượt từ 11:00, ghi cuối ngày không chặn giờ |
| Bắp tính theo gam hạt, 30 đ/g, 110 g mỗi trái | 16/11 | — |
| Syrup: 800 g thốt nốt + 700 ml nước + 5 g hoa nhài → 1,25 lít; 667 đ mỗi 30 ml | 16/11 | — |

## 5. Chi phí và báo cáo

| Quyết định | Ngày | Thay cho |
| --- | --- | --- |
| 4 nhóm chi phí: Nguyên liệu · Vật tư tiêu hao · Đầu tư thiết bị · Vận hành. Đầu tư không trừ vào lãi kỳ, chỉ khấu hao | 12/11 | "Đầu tư ban đầu" |
| Loại chi Vận hành: Mặt bằng, Lương, **Điện nước**, **Internet**, **AI**, Vệ sinh rác, Thử công thức, Khác (áp dụng từ tháng 11) | 06/12 | "Điện nước, internet" một loại |
| Khoản vận hành ghi được cho nhiều tháng, báo cáo chia đều | 16/11 | — |
| Báo cáo ngày tập trung lãi gộp; tháng, toàn bộ có lãi ròng = lãi gộp − hao hụt − vận hành − khấu hao (12 tháng, từ tháng 11) | 16/11 | — |
| Hao hụt = chai tặng, dùng thử (kèm túi đơn tặng) + chai hủy + nguyên liệu hủy | 16/11, 06/12 | — |
| Tháng chưa hết vẫn tính đủ chi phí cả tháng | 16/11 | — |
| Chi phí: nút **Chi tiết** ở biểu đồ tròn mở trang số đầy đủ theo nhóm, loại | 06/12 | — |
| Báo cáo: bấm dòng "Giá vốn hàng đã bán" mở **Chi tiết giá vốn** (theo món, theo nguyên liệu; nhiều mức giá tách theo khoảng ngày, có bình quân) | 06/12 | — |
| **Bàn giao tiền mặt** (Hà, Tùng 08/12): cuối ngày nhân viên báo giao tiền cho chủ, mặc định để lại 200.000 trong két cho hôm sau (dùng chung mọi cơ sở, admin đổi được); không bắt giao mỗi ngày, tiền chưa giao nằm lại két và giao gộp hôm sau; chủ bấm đã nhận đủ hoặc ghi số thực nhận kèm ghi chú; đổi đã nhận thành chưa nhận phải có lý do; mọi lần bấm vào lịch sử; chủ tự đứng bán cũng ghi, nhận luôn một bước. Màn `/tien-mat`, migration `0088` | 08/12 | — |
| **Chi trong ca** (0141): khoản chi người chấm công ghi hôm đó, trừ khỏi tiền mặt trong két ở báo cáo cuối ngày và mọi chỗ tính két lệch | 10/12 13:44 | — |

## 6. Vận hành hệ thống

| Quyết định | Ngày | Thay cho |
| --- | --- | --- |
| Sao lưu dữ liệu tự động mỗi ngày 02:00 (giờ VN) lên Google Drive, không cần máy Tùng bật | 17/11 | Apps Script |
| Địa chỉ app chính thức: https://khobaba.vxlab.vn | 13/11 | — |
| Tiết kiệm lượt deploy Vercel (gói miễn phí 100 lượt/24 giờ, hết lượt ngày 09/12): chỉ nhánh `main` được deploy, nhánh PR không tạo bản xem thử (`vercel.json` → `git.deploymentEnabled`); thay đổi chỉ ở tài liệu, ghi chép (`docs/`, `CLAUDE.md`, `tasks/`) không merge riêng lên `main`, giữ ở nhánh và gộp vào PR có code kế tiếp | 10/12 (Tùng 08:39, đồng ý 08:43) | Mỗi PR tốn 2 lượt, ghi chép cũng merge riêng |
| Thông báo tập trung việc giữa chủ và nhân viên: 14:00 nhắc nhân viên chưa ghi cuối ngày, 15:00 báo thêm cho chủ. **Tắt** hai nhắc việc cũ 06:00 đặt hàng và 21:00 đối chiếu (migration `0089`); nhắc nhập hàng đưa vào sau. Ngày không ai chấm công đầu ngày là ngày nghỉ bán: chỉ báo chưa chấm công. Đã làm ở `0092` (08/12): báo ngay cho chủ khi chấm vào trễ, đã ghi cuối ngày, báo giao tiền, két đầu ngày lệch; báo người giao khi chủ nhận hoặc đổi thành chưa nhận; nhắc quá 06:10 chưa ai chấm công, quá 11:30 chưa chấm ra; chỉ nhắc chi nhánh có chấm công trong 14 ngày gần đây. Bếp không có bước chốt ngày, báo cáo ngày của bếp do app tự tạo | 08/12 | Nhắc 06:00 và 21:00 |

## 7. Đang chờ chốt

| Việc | Chờ ai |
| --- | --- |
| Tên chính thức các món Tân Phú đang đặt theo nguyên liệu | Hà |
| Chia % lợi nhuận cho cổ đông cuối tháng 12: danh sách, tỷ lệ, chia trên lãi ròng hay doanh thu, theo cơ sở hay gộp | Hà |
| **Bếp chính, chi nhánh, chấm công, báo cáo**: duyệt 43 màn thiết kế (hàng BC, CN, CC, BK trong bản thiết kế chung, 08/12) và trả lời 16 câu còn mở ở tab Phương án thiết kế của tài liệu "Bếp chính và chi nhánh". Bốn câu đổi cách tính hoặc phạm vi: bếp nấu lúc nào và cách đếm ngày hạn dùng; chi nhánh nào dùng bếp; bắp, bí đỏ, thanh long đỏ có qua bếp không; có giữ mức 9 ly mỗi món không | Tùng, Hà |
| Chấm công, phần còn thiếu: chấm trễ thì tính công thế nào, giờ công tính tới giờ chấm ra hay tới 11:00, 2 ảnh chụp gì, bếp có chấm công không, giờ có đặt riêng từng cơ sở không, có tính lương không | Tùng |
| Công thức món "Đậu đỏ, óc chó, điều" | Hà |
