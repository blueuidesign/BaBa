# Biên bản 08/12/2026 · Bếp chính và chi nhánh, chấm công, báo cáo

**Trạng thái: đang code theo đợt (Tùng 08/12 16:41, 17:33 bảo code hết).** Đã làm: bàn giao tiền, chấm công, báo cáo cuối ngày, thông báo (`0088`–`0094`), phiếu chuyển kho (`0095`). Chưa làm: mặt hàng đã nấu, mẻ nấu, kế hoạch giao, bán trừ đồ đã nấu, cân cuối ngày và đối chiếu, báo cáo kho. Phần dưới là ghi chép lúc họp: Mới có cơ sở "Bếp chính 01" trong app (migration `0087_bep_chinh_01.sql`, đã chạy 08/12). Phương án và 44 màn thiết kế đang chờ Tùng duyệt. Phiên code không làm các chức năng dưới đây cho tới khi Tùng duyệt.

Nguồn: Tùng 08/12 lúc 10:38 (sau khi trao đổi với Hà) và 13:49. Nguyên văn ý ở `docs/Thong_tin_cung_cap.md`.

## Tùng và Hà chốt

| # | Nội dung |
| --- | --- |
| 1 | Bếp nấu, đóng túi (mỗi túi một loại nguyên liệu), cân, lập phiếu giao. Chi nhánh xác nhận trên phiếu thì hàng vào kho chi nhánh; chi nhánh xay khi bán |
| 2 | Mức giao ban đầu: mỗi món 3 ly một ngày, bếp giao 3 ngày một lần, tức 9 ly một món; sửa được. Bếp ghi số ly cho từng chi nhánh, app cộng ra lượng phải nấu rồi chia; phiếu giao ghi gam từng nguyên liệu và số ly từng món tương ứng |
| 3 | Các loại hạt đều nấu ở bếp. Tỷ lệ gốc và đã nấu tạm 1:1, cập nhật sau; công thức ghi theo gam đã nấu (công thức Phan Văn Hớn cũng tạm coi như vậy) |
| 4 | Chi nhánh cân lại khi nhận hàng được (túi không trừ bì, hộp trừ khối lượng hộp) và chọn số nào là chuẩn; khác số bếp giao thì chủ xác nhận lại |
| 5 | Chưa xác nhận nhận hàng mà bán: cảnh báo nhân viên, có hộp thoại xác nhận, lưu lịch sử. Mọi bước nghiệp vụ đều lưu lịch sử |
| 6 | Bán trừ đồ đã nấu của chi nhánh. Sổ hết nguyên liệu vẫn cho bán, màn Bán cảnh báo và phải có cách xử lý |
| 7 | Cuối ngày chi nhánh cân nguyên liệu còn lại (tổng cân trừ khối lượng hộp; danh sách hộp sẽ cung cấp sau), ghi chai tồn và sữa lẻ. Lệch dưới 5% cho qua, hơn thì cảnh báo và ghi lý do |
| 8 | Sữa lẻ: theo dõi lượng sữa theo ml, không theo dõi cái chai đang đựng. Đổ thêm cho đầy rồi bán thì thành một chai và trừ một vỏ chai. Phải xem được sữa dư bao nhiêu, đổ thêm thế nào |
| 9 | Syrup tính và nhập theo ml, đựng trong bình có vạch. Vật tư không đếm hằng ngày, tạm thời kiểm cuối tháng |
| 10 | Đồ đã nấu đi kèm ngày nấu (sau này có thể dán tem ngày nấu), giữ 4 ngày, hết 3 ngày thu hồi về bếp cấp đông. Đồ cấp đông để được cả tháng |
| 11 | Thêm mục **Hao hụt chênh lệch**, không gộp vào Hủy. Bếp cân thiếu mà lấy số của chi nhánh thì bếp chịu; lệch khi cân cuối ngày thì chi nhánh chịu |
| 12 | Bếp không tính lãi lỗ khi nấu; chỉ hủy ở bếp mới tính hao hụt. Chi nhánh tính lãi gộp trên giá vốn |
| 13 | Chuyển ngược từ chi nhánh về bếp (hạt, vật tư) có thể có nhưng là việc phụ, chưa ưu tiên |
| 14 | **Chấm công:** chấm công đầu ngày trước 06:10, tính giờ làm từ 06:00. Bán đến 11:00, chấm công cuối ngày không quá 11:30. Ghi cuối ngày không quá 14:00. Mỗi lần chấm chụp 2 ảnh cơ sở (đầu ngày: đã chuẩn bị đầy đủ; cuối ngày cũng vậy) |
| 15 | Chưa ghi cuối ngày: thông báo tới app và tới chủ, lưu làm báo cáo nhân viên cuối tháng. Bắt buộc ghi cuối ngày trước khi chấm công ngày tiếp theo |
| 16 | Cần đối chiếu trong báo cáo ngày, tuần, tháng; báo cáo chung bếp và chi nhánh; giá trị hàng tồn ở từng kho |
| 17 | Một chai dán một tem, một ly dán một tem |

## Tùng góp ý thiết kế lúc 14:57 (đã sửa vào màn)

| # | Nội dung |
| --- | --- |
| 18 | Kế hoạch giao hiện mỗi món còn bao nhiêu ở chi nhánh. Hạt gốc lấy theo tỷ lệ 1:1, ghi chú tỷ lệ bổ sung sau |
| 19 | Phiếu giao là phiếu chuyển kho: giao được đồ đã nấu, hạt gốc, bột, syrup, vật tư |
| 20 | Mẻ nấu có đánh dấu từng mẻ xong chưa. Chia hàng xem được theo nguyên liệu và theo chi nhánh (`BC05b`) |
| 21 | Danh sách phiếu: tên chi nhánh đứng đầu, mã phiếu nhỏ; mũi tên xanh dương giao đi, đỏ trả về vì hết hạn, xanh lá trả về vì lý do khác |
| 22 | Trang chủ chi nhánh: ô doanh thu giữ mũi tên mở danh sách tất cả đơn |
| 23 | Popup, bottom sheet có 2 nút: cùng hàng, chia đôi, nút đậm bên phải, nút nhạt bên trái (áp dụng chung cho app) |
| 24 | Cân nguyên liệu: bắt buộc cân đồ đã nấu; thứ khác nằm sau nút "Cân nguyên liệu khác & vật tư", không bắt buộc; không điền sẵn số |
| 25 | Báo cáo gửi chủ: tiền có cộng trừ và số tổng thì gióng thẳng bên phải. Báo cáo chỉ sinh một lần, không sửa; chủ bấm nút cấp quyền ở màn báo cáo thì nhân viên mới ghi lại cuối ngày; nút có tác dụng tối đa 3 ngày (thay cho Z20) |

## Tùng yêu cầu thêm lúc 15:10 và 15:13 (đã vẽ, chờ duyệt)

| # | Nội dung |
|---|---|
| 26 | Quyền sửa báo cáo: chủ chỉ cấp được trong 3 ngày kể từ ngày của báo cáo. Mũi tên giao đi màu xanh dương |
| 27 | Chủ xem báo cáo cuối ngày: bấm "Báo cáo 12:38" thì mở báo cáo hôm nay của chi nhánh đó; trong màn đổi nhanh được chi nhánh và ngày; có danh sách báo cáo theo ngày (`BK13`, `BK14`, `BK15`). Thêm thông báo cho chủ (`BK16`, đề xuất của Claude) |
| 28 | Bàn giao tiền mặt (theo tin nhắn thoại Tùng chuyển): cuối ngày nhân viên đưa tiền cho chủ, chủ bấm đã nhận đủ hoặc ghi thiếu kèm ghi chú; đầu ca chủ giao nhân viên 200.000, nhân viên bấm đã nhận đủ; có lịch sử; đổi đã nhận thành chưa nhận phải có lý do (`TM01`–`TM07`) |

Chưa rõ, đã hỏi Tùng: cuối ngày giao hết tiền trong két hay chỉ tiền bán; 200.000 chung hay riêng từng cơ sở, một ngày mấy ca; người nói trong tin nhắn thoại là ai và ai nhận tiền ở mỗi chi nhánh; khoản thiếu bù thế nào; chủ đếm thừa thì ghi sao; chủ không gặp nhân viên trong ngày; ai được đổi trạng thái; chủ có cần bấm đã giao đầu ca; hôm chủ tự bán. Màn đang vẽ theo cách hiểu "giao hết tiền trong két", là giả định chờ chốt.

Rà soát 15:13, còn thiếu chưa vẽ: màn nhân viên ghi lại sau khi được cấp quyền sửa và cách hiện bản cũ, bản mới; kiểm kho vật tư cuối tháng; kiểm kê ở bếp; báo cáo ngày của bếp; đánh dấu ngày nghỉ bán; chủ tự đứng bán; sửa công và xuất bảng công; nhân viên xem lại báo cáo ngày trước.

## Tùng trả lời lúc 15:30 (đã vẽ, chờ duyệt; Tùng bảo code luôn sau khi vẽ)

| # | Nội dung |
|---|---|
| 29 | Bàn giao tiền: nhân viên để lại 200.000 cho hôm sau (dùng chung mọi cơ sở), giao phần còn lại; không bắt giao mỗi ngày, hôm sau giao gộp được; chọn số giao phải tiện, mặc định để lại 200.000. Người nói trong tin nhắn thoại là Hà. Chủ tự đứng bán cũng bàn giao tiền. `TM01`–`TM09` vẽ lại (bản 2) |
| 30 | Thông báo thiết kế lại, tập trung chủ và nhân viên, chưa có nhắc nhập hàng (`BK16`, `BK18`, `CN17`) |
| 31 | Ngày nghỉ bán là ngày không ai chấm công đầu ngày: không báo chưa ghi cuối ngày, có báo chưa chấm công |
| 32 | Ghi lại là ghi cuối ngày thêm một lần đủ các bước; chủ xem bản cuối, có dòng mở bản cũ (`CN16`, `BK17`) |
| 33 | Bếp có báo cáo ngày; chỗ "N chi nhánh + bếp" là dropdown chọn một chi nhánh hoặc bếp (`BK19`, `BK20`, `BC12`) |
| 34 | Bảng công xem ở Tài khoản của chủ cơ sở (`CC07`). Nhân viên xem lại báo cáo ngày trước (`CN15`). Kiểm kho vật tư cuối tháng và kiểm kê ở bếp (`BK21`, `BK22`) |

Chưa rõ, đã hỏi Tùng: "sau 2h", "sau 3h" là 14:00 và 15:00 hay tính từ một mốc; bao lâu thì nhắc chủ chưa bấm nhận tiền; khoản thiếu có cần theo dõi đã bù; chủ tự bán một bước hay cần người xác nhận; ai được đổi trạng thái; hai nhắc việc cũ 06:00 và 21:00 tắt hay giữ; bếp có cần bấm Chốt ngày.

## Tùng chốt lúc 15:56

| # | Nội dung |
|---|---|
| 35 | 14:00 app nhắc nhân viên chưa ghi cuối ngày, 15:00 báo thêm cho chủ |
| 36 | Tắt hai nhắc việc cũ: 06:00 nhắc đặt hàng, 21:00 nhắc đối chiếu (migration `0089`, chờ duyệt chạy) |
| 37 | Bếp không bấm chốt ngày; báo cáo ngày của bếp do app tự tạo. Bỏ màn `BC12` |

## Tùng chốt lúc 16:05 (chấm công)

| # | Nội dung |
|---|---|
| 38 | Chấm trước 06:10 thì tính công từ 06:00; chấm sau 06:10 thì tính từ giờ chấm. Giờ công kết thúc lúc 11:00 |
| 39 | Không cần ảnh mặt nhân viên. Ảnh giữ 45 ngày. Các mốc giờ dùng chung mọi cơ sở. Bếp tạm thời không chấm công |
| 40 | Dùng chung chức năng Ghi đầu ngày, chia thành bước (`CC01`, `CC01b`, `CC01c`) |

Chưa rõ, đã hỏi Tùng: chấm ra sau 11:30 hoặc quên chấm ra; chấm trễ có bắt ghi lý do; chủ tự bán có chấm công; về sớm trước 11:00 thì tính công thế nào.

## Đã làm 08/12

- Cơ sở **Bếp chính 01**, loại cơ sở mới `KITCHEN` (`0087`, PR #128). Chưa có thành viên; chỉ admin thấy.
- Phương án thiết kế: tài liệu "Bếp chính và chi nhánh" (https://claude.ai/artifact/8MHqGMridddrwur9VCANa9), tab Phương án thiết kế.
- 44 màn thiết kế trong bản thiết kế chung (https://claude.ai/artifact/QDSx5rJbUM9aM1qw8muHot) và `docs/thiet-ke/man-hinh/`, bốn hàng, đều **chờ duyệt**:
  - `BC01`–`BC11` và `BC05b` Bếp chính: trang chủ bếp, kế hoạch giao, cần nấu, mẻ nấu, chia hàng (theo nguyên liệu, theo chi nhánh), phiếu giao, danh sách phiếu, phiếu vật tư, chốt khối lượng, nhận hàng trả về, kho bếp.
  - `CN01`–`CN14` Chi nhánh: thẻ Hôm nay, nhận hàng, cân lại, bán khi chưa nhận hàng, nhãn hết nguyên liệu, hộp thoại khi sổ hết, Ghi cuối ngày 7 bước (sữa lẻ, cân, đối chiếu, xác nhận), báo cáo gửi chủ, kho chi nhánh và sổ sữa lẻ.
  - `CC01`–`CC06` Chấm công: ghi đầu ngày, bị chặn khi chưa ghi cuối ngày hôm qua, chấm công cuối ngày, bảng công tháng, báo cáo một nhân viên, chi tiết một ngày.
  - `BK13`–`BK16` Chủ xem báo cáo cuối ngày, ngày chưa có báo cáo, danh sách theo ngày, thông báo. `TM01`–`TM07` Bàn giao tiền mặt.
  - `BK01`–`BK12` Báo cáo cho chủ: tổng quan chuỗi ngày và tháng, cần xử lý, đối chiếu kho ngày và tháng, thẻ kho, hao hụt ba loại, báo cáo bếp, giá trị hàng tồn, hạn dùng, báo cáo ngày của chi nhánh, thiết lập.
- `CN12`, `CN13`, `BK01`, `BK03`, `BK11` là bản mới của `Z17`, `Z18`, `Z21`, `Z22`, `Z19` (đề xuất 07/12, cũng chờ duyệt).

## Đề xuất của Claude trong thiết kế (chưa phải quyết định)

- Ghi cuối ngày thành 7 bước: Chai hủy và sữa lẻ hôm qua · Chai tồn và sữa lẻ hôm nay · Hủy hàng hỏng · Cân nguyên liệu · Đối chiếu · Kiểm tiền · Xác nhận.
- Ngưỡng 5% tính trên lượng dùng trong ngày theo công thức, kèm một mức gam tối thiểu (Tùng 08/12: tạm như vậy, cập nhật sau).
- Sữa lẻ hôm qua phải đổ thêm để bán hoặc hủy trong hôm nay (suy từ quy định chai thành phẩm giữ 2 ngày, Tùng 07/12).
- Khi chi nhánh cân lại khác phiếu, kho tạm ghi theo số bếp cho tới khi chủ chốt.
- Lệch khi bếp nhận hàng trả về tính cho bếp. Chênh tỷ lệ nấu chỉ để xem ở báo cáo bếp khi còn 1:1.
- Gộp chấm công, 2 ảnh và tiền đầu ngày vào một màn "Ghi đầu ngày". Giờ chấm lấy theo máy chủ; ảnh chụp trong app.
- Thứ tự làm: (1) kho bếp và phiếu giao; (2) chấm công và thẻ Hôm nay; (3) Ghi cuối ngày 7 bước và đối chiếu kho; (4) kế hoạch giao, mẻ nấu, chia hàng; (5) hạn dùng, báo cáo bếp, tổng quan chuỗi.

## Điều cần lưu ý

Số bán ghi trong app: Tân Phú 8 ly ngày 07/12 và 9 ly ngày 08/12; Phan Văn Hớn 6 đến 19 ly một ngày (03–08/12). Mức giao 9 ly mỗi món là 90 ly cho 3 ngày ở Tân Phú. Giao 3 ngày một lần và thu hồi sau 3 ngày nghĩa là phần chưa bán đều quay về bếp cấp đông. Cần Tùng và Hà chốt có giữ mức 9 ly không.

## Câu hỏi còn mở

Danh sách đầy đủ (16 câu) ở tab Phương án thiết kế, mục Câu hỏi cần chốt. Bốn câu đổi cách tính hoặc phạm vi:

1. Bếp nấu lúc nào, và đồ nấu 08/12 bán đến hết ngày nào? (đang hỏi Hà; thiết kế tạm vẽ: nấu chiều hôm trước, bán 3 ngày kế tiếp)
2. Chi nhánh nào dùng bếp, từ ngày nào?
3. Bắp, bí đỏ, thanh long đỏ, cà rốt, khoai có qua bếp không?
4. Có giữ mức 9 ly mỗi món không?
