# Đề xuất: khi nào cảnh báo ghi nhầm cơ sở

Phiên bản 0.5 · 11/12/2026 (0.5: mỗi chức năng hỏi một lần, Tùng 12:15) · **Quy tắc đổi theo Tùng 11:11–11:38, artboard KC01–KC02 chờ duyệt, chưa code**

Thay đổi 0.4 (Tùng 11:11, 11:18, 11:38): thay toàn bộ mục 1, 5, 6, 7 bằng mục 0 dưới đây. Mục 1–9 cũ giữ lại làm nền (số liệu chạy thử, ca bỏ sót).
Thay đổi 0.2 (Tùng 09:53): thêm điều kiện 4, chỉ hỏi khi cơ sở đích có nhân viên riêng.

Nguồn yêu cầu: Tùng 11/12/2026 09:42 "làm sao để cảnh báo sai cơ sở? chẳng lẽ lúc nào cũng cảnh báo?". Tách từ đề xuất sửa bản ghi nhầm v0.1, mục 4.1 (tầng chặn). Số liệu lấy từ DB production lúc 09:50–10:00 hôm nay.

## 0. Quy tắc v0.4 (thay mục 1, 5, 6, 7)

**Khi nào hỏi.** Chủ cơ sở (không phải nhân viên của cơ sở đó) mở một trong 13 chức năng ở mục 0.1, khi cơ sở đang chọn có ít nhất một thành viên khác đang hoạt động với vai trò nhân viên (`memberships.role = 'staff'`, Tùng 11:11), **hoặc** có người khác đã chấm công ở chi nhánh đó trong 14 ngày gần đây (Tùng 12:16, 0161: Gò Dầu chỉ có Hà là chủ nhưng tự đứng quầy, admin vào thì vẫn hỏi; Hà vào thì không, vì người đứng quầy chính là Hà). Không còn điều kiện "đang chấm công ở cơ sở khác" (Tùng 11:38 mô tả quy tắc chỉ dựa vào chi nhánh có nhân viên). Nhờ vậy bắt được cả ca chấm công nhầm cơ sở.

**Hỏi lúc nào.** Popup hiện ngay khi mở chức năng, trước khi gõ số (Tùng 11:11), không phải lúc bấm Lưu.

**Hỏi bao nhiêu lần.** Mỗi lần chủ chọn một chi nhánh có nhân viên, mỗi chức năng chỉ hỏi một lần: đã hỏi ở Bán thì mở Bán lần sau không hỏi nữa, nhưng mở Dán tem vẫn hỏi (Tùng 11/12 12:15, thay "tối đa 2 lần mỗi lượt vào" của 11:18, 11:38). Chủ chuyển sang cơ sở khác rồi quay lại thì hỏi lại từ đầu.

**Popup** (KC01, KC02): tiêu đề "Bạn đang làm cho <cơ sở>?", nội dung "<cơ sở> có nhân viên riêng (<tên>)", thêm "Hôm nay bạn chấm công ở <A> lúc <giờ>" nếu đã chấm công ở cơ sở khác. Nút trái (viền) "Đúng, <cơ sở>": làm tiếp. Nút phải (đậm): "Chuyển sang <A>" nếu đã chấm công ở A, ngược lại "Đổi cơ sở" mở danh sách cơ sở.

### 0.1 Chức năng có hỏi (Tùng 11:18: mọi chức năng nhân viên thao tác ở Trang chủ, Bán, Chi phí)

| Nhóm | Chức năng | Đường dẫn |
| --- | --- | --- |
| Thẻ Hôm nay | Ghi đầu ngày (chấm công, tiền két) | `/dau-ngay` |
| | Chụp ảnh cơ sở | `/chup-anh` |
| | Dán tem vào ly, chai | `/dan-tem` |
| | Nấu nước đường | `/nuoc-duong` |
| | Chấm công cuối ngày | `/cham-ra` |
| | Ghi cuối ngày (cả ghi bù, ghi lại khi chủ cho sửa) | `/cuoi-ngay` |
| | Bàn giao tiền / Giao tiền cho chủ | `/giao-tien-chu` |
| Thẻ khác ở Trang chủ | Nhận tiền chủ giao | `CashGiveInbox` |
| | Nhận hàng từ bếp | `/giao-hang/:id` |
| Bán | Ghi đơn | `/ban` |
| | Hóa đơn: đánh dấu nhận tiền mặt, chuyển khoản, tặng | `/hoa-don` |
| Chi phí | Ghi chi phí (cả khoản chi có cộng kho) | `/chi-phi` |
| | Sửa, hủy chi phí của mình | `/chi-phi` |

Không hỏi: xem Báo cáo cuối ngày, Cần xử lý (chỉ đọc), và các màn chỉ chủ dùng (nhập hàng, kho, thiết lập, báo cáo).

### 0.2 Giả định cần Tùng duyệt

| # | Giả định | Nếu Tùng chọn khác |
| --- | --- | --- |
| H1 | "Một lượt vào" kéo dài tới khi chủ đổi sang cơ sở khác. Đóng app mở lại mà vẫn ở cơ sở đó thì không tính lại | Mở lại app cũng tính là lượt mới |
| H2 | Admin không phải thành viên của cơ sở thì cũng hỏi như chủ | Admin không bao giờ bị hỏi |
| H3 | Chỉ đếm thành viên nhân viên đang hoạt động (đã nhận lời mời), không đếm lời mời chưa nhận và tài khoản đã gỡ | Đếm cả lời mời chưa nhận |

### 0.3 Cách làm (sau khi duyệt)

| Phần | Chạy ở đâu | Nội dung |
| --- | --- | --- |
| Cờ tính năng | Migration | `org_attendance_settings.warn_other_outlet boolean default true` |
| Có nhân viên | Client | Đọc `memberships` của cơ sở đang chọn (kiểm RLS cho chủ đọc được; nếu không thì thêm RPC chỉ trả số và tên nhân viên) |
| Đếm lượt | Client | Danh sách chức năng đã hỏi, lưu trên máy, gắn với cơ sở đang chọn, xóa khi đổi cơ sở |
| Popup | Client | Component chung `OutletConfirm`, gọi ở 13 chức năng mục 0.1 |
| Phân quyền | Không đổi | Chỉ nhắc trên giao diện, không chặn ở DB |
| Kiểm tra | Vitest + thử tay | Hỏi 2 lần rồi thôi; đổi cơ sở rồi quay lại thì hỏi lại; nhân viên không bao giờ thấy; cơ sở không có nhân viên không hỏi |

## 1. Kết luận

Không cảnh báo mọi lúc. Chỉ hỏi khi **cả bốn điều** cùng đúng:

1. **Người dùng đang trong ca**: hôm nay đã chấm vào ở cơ sở A, chưa chấm ra, và chưa quá giờ chấm ra muộn nhất (`checkout_last`, hiện 15:00).
2. **Bản ghi sắp lưu thuộc cơ sở B khác A.**
3. **Bản ghi là việc phải đứng tại quầy mới làm được**: tiền đầu ngày, ảnh cơ sở, dán tem, ghi đơn, hủy hàng hỏng, nước đường, ghi cuối ngày. Nhập hàng, chi phí, việc của bếp, xem báo cáo thì không hỏi, vì chủ làm những việc này cho cơ sở khác là bình thường.
4. **Cơ sở B có nhân viên riêng** (Tùng 09:53). Cơ sở chỉ có Hà vừa là chủ vừa đứng bán thì không hỏi. Cách nhận biết: xem mục 2b.

Nếu đã bấm "Vẫn ghi B" thì không hỏi lại về B trong ca đó.

Chạy thử quy tắc này trên dữ liệu thật 09–11/12 của Hà: **bắt đủ 3/3 lần nhầm sáng nay, không hỏi sai lần nào**. Quy tắc "đã chấm công hôm nay là hỏi" (bản 4.1 cũ) sẽ hỏi thêm khoảng 37 lần ghi đúng của Hà. Mẫu chỉ 3 ngày, một người có nhiều cơ sở, nên con số này chỉ là kiểm tra hướng đi, chưa đủ để tin chắc.

## 2. Vì sao chọn ba điều kiện này

Gốc của lỗi: app mở lại cơ sở chọn lần trước (`profiles.last_outlet_id`, `localStorage`). Hà là chủ 3 cơ sở, nên lúc đứng ở Gò Dầu, app có thể vẫn đang ở Phan Văn Hớn. Cái cần là một tín hiệu cho biết "người này đang đứng ở đâu". Trong DB chỉ có một tín hiệu như vậy là lần chấm công.

| Tín hiệu | Có trong DB? | Dùng được không | Lý do |
| --- | --- | --- | --- |
| Chấm công hôm nay (`attendance_events`) | Có, có giờ vào, giờ ra | **Dùng, là tín hiệu chính** | Chấm vào là lúc người đó đứng tại quầy. Mỗi cơ sở mỗi ngày chỉ một người chấm (0123), nên tín hiệu khá chắc. |
| Giờ chấm ra | Có | **Dùng để tắt cảnh báo** | Sau khi chấm ra, Hà đi lo việc khác (bếp, chi phí, ghi cuối ngày cho Phan Văn Hớn). Hỏi lúc này là hỏi sai. |
| Loại bản ghi | Có (bảng nào) | **Dùng** | Xem bảng chạy thử mục 3: lần ghi sai hôm nay đều là việc tại quầy, còn việc ghi cho cơ sở khác hợp lệ chủ yếu là nhập hàng, chi phí. |
| Cơ sở mặc định của nhân viên | **Không có cột này.** `memberships` chỉ có vai trò, Hà là chủ cả 3 nơi | Không | Đoán "cơ sở hay đứng" từ lịch sử là đoán, không đưa vào. |
| Cơ sở đang chọn lần trước (`last_outlet_id`) | Có | Không | Đây chính là nguyên nhân gây nhầm, không phải tín hiệu. |
| Người khác đã chấm công ở B hôm nay | Có | Chỉ để ghi thêm vào câu hỏi | Hôm nay Loan đứng Phan Văn Hớn, nên câu hỏi có thể nói "Loan đang trong ca ở Phan Văn Hớn". Một mình nó không đủ để hỏi, vì chủ ghi nhập hàng cho cơ sở có người đứng là chuyện thường. |
| Vị trí GPS | `outlets.lat/lng` đang trống ở mọi cơ sở | Chưa | Cần nhập tọa độ và xin quyền vị trí trên điện thoại. Để dành cho sau (mục 6). |

## 2b. Nhận biết "cơ sở có nhân viên riêng"

Lúc viết v0.2, tài khoản Loan có vai trò `owner` ở Phan Văn Hớn. Từ 11/12 10:01 (Tùng 09:59) Loan đã là `staff`, nên cách C dùng được cho Phan Văn Hớn. Tuy vậy Phan Văn Hớn còn 2 tài khoản `staff` khác (laurynguyen379, tungvx.ligosoft) không chấm công; nếu đó là tài khoản thử thì cách C vẫn đúng ở đây nhưng sẽ coi một chi nhánh chỉ có tài khoản thử là "có nhân viên".

Dùng chấm công thay thế. Dữ liệu chấm vào tới hôm nay: Phan Văn Hớn chỉ Loan (10, 11/12); Gò Dầu chỉ Hà (09–11/12).

| Cách | Bắt lỗi sáng nay? | Bỏ sót |
| --- | --- | --- |
| **A. Người khác (không phải người đang ghi) đã chấm công ở B trong 14 ngày gần đây** (đề xuất) | Có | Chi nhánh mới mở, nhân viên chưa chấm lần nào |
| B. Người khác đã chấm công ở B hôm nay | Có (Loan chấm 05:52, Hà ghi nhầm 06:04) | Hà ghi nhầm trước khi nhân viên tới chấm công |
| C. B có tài khoản vai trò `staff` | Không chắc: hiện có 2 tài khoản `staff` ở Phan Văn Hớn nhưng không phải Loan | Nhân viên mang vai trò `owner` như Loan |

Mốc 14 ngày lấy theo luật nhắc chấm công có sẵn ("chỉ nhắc chi nhánh có chấm công trong 14 ngày gần đây"), Tùng đổi được.

Gò Dầu hiện chỉ có Hà chấm công, nên mọi lần ghi vào Gò Dầu không bao giờ bị hỏi; ghi vào Phan Văn Hớn trong lúc Hà đang trong ca ở Gò Dầu thì hỏi.

## 3. Chạy thử trên dữ liệu thật (08–11/12)

Lấy mọi lần ghi (đơn, chi phí, tiền đầu ngày, tem, ảnh, hủy hàng, ghi cuối ngày, nhập hàng, nấu, rã đông, giao tiền) mà người ghi hôm đó chấm công ở cơ sở khác. Bỏ tài khoản thử của Tùng.

| Ngày | Hà ghi vào | Lúc | Việc | Trạng thái ca | Đúng hay nhầm | Quy tắc mới |
| --- | --- | --- | --- | --- | --- | --- |
| 09/12 | Phan Văn Hớn | 12:29–12:37 | 4 chi phí | Đã chấm ra 11:19 | Coi là đúng | Không hỏi |
| 09/12 | Phan Văn Hớn | 15:43–21:43 | 4 đơn | Đã chấm ra | **Chưa rõ** (Q1) | Không hỏi |
| 09/12 | Bếp chính 01 | 16:27–19:59 | 24 nhập hàng, chi phí | Đã chấm ra | Đúng | Không hỏi |
| 10/12 | Bếp chính 01 | 04:39 | 1 nhập hàng | Chưa chấm vào | Đúng | Không hỏi |
| 10/12 | Phan Văn Hớn | 10:27 | 3 nhập hàng | **Trong ca** ở Gò Dầu | Coi là đúng | Không hỏi (nhập hàng không phải việc tại quầy) |
| 10/12 | Phan Văn Hớn | 19:10 | Ghi cuối ngày | Đã chấm ra | Đúng (Hà là chủ) | Không hỏi |
| 11/12 | Phan Văn Hớn | 06:04 | Tiền đầu ngày | Trong ca ở Gò Dầu | **Nhầm** | **Hỏi** |
| 11/12 | Phan Văn Hớn | 06:38 | Dán tem | Trong ca | **Nhầm** | **Hỏi** |
| 11/12 | Phan Văn Hớn | 06:39 | Ảnh cơ sở | Trong ca | **Nhầm** | **Hỏi** |

Ghi chú: cột "Đúng hay nhầm" của 09/12 và 10/12 là suy luận của tôi (Hà là chủ, ghi sau giờ bán), chưa hỏi Hà. Nếu Hà nói 4 đơn chiều 09/12 là nhầm thì quy tắc này bỏ sót chúng (xem ca bỏ sót số 2).

Thực tế sáng nay chỉ cần hỏi một lần lúc 06:04. Hà bấm "Chuyển sang Gò Dầu" thì app đổi cơ sở, tem và ảnh sau đó tự vào đúng chỗ.

## 4. Trường hợp bắt được và bỏ sót

### Bắt được

- Chủ nhiều cơ sở đang đứng bán ở A, app còn ở B, ghi việc tại quầy vào B (đúng lỗi sáng nay).
- Nhân viên có từ 2 cơ sở trở lên (hiện chưa ai) gặp cùng tình huống.

### Bỏ sót, xếp theo mức nguy hiểm

| # | Ca bỏ sót | Mức | Vì sao bỏ sót | Cách giảm |
| --- | --- | --- | --- | --- |
| 1 | **Chấm công nhầm cơ sở ngay từ đầu** (Hà chấm vào Phan Văn Hớn trong khi đứng Gò Dầu) | Cao | Tín hiệu gốc đã sai, cảnh báo còn chỉ sai hướng: ghi đúng Gò Dầu lại bị hỏi "Chuyển sang Phan Văn Hớn?" | Đã có chặn một phần: nếu Loan chấm trước thì Hà không chấm được (0123). Phần còn lại thuộc luồng sửa bản ghi (hủy lần chấm nhầm). Câu cảnh báo phải ghi rõ "Bạn chấm công ở X lúc HH:MM", để Hà thấy ngay chỗ sai. |
| 2 | Ghi nhầm **sau khi chấm ra** (ví dụ ghi cuối ngày Gò Dầu vào Phan Văn Hớn lúc 19:00) | Trung bình | Đã hết ca, không còn biết người đó đứng đâu | Ghi cuối ngày đã có bước đối chiếu tiền và chai, số lệch lớn sẽ lộ ra. Không thêm cảnh báo, để tránh hỏi sai 30+ lần như bảng trên. |
| 3 | Ghi việc tại quầy **trước khi chấm vào** (tiền đầu ngày ở Trang chủ trước giờ chấm) | Trung bình | Chưa có tín hiệu | Đề xuất riêng (mục 6): ghi tiền đầu ngày đè số của người khác thì hỏi "Loan đã ghi 46.000 lúc 05:53. Ghi đè?". |
| 4 | Ngày Hà không chấm công (chỉ đi quản lý) | Thấp | Không có tín hiệu | Không xử lý ở bản này. |
| 5 | Tùng, admin (không chấm công thật) | Thấp | Không có tín hiệu | Chấp nhận, vì là người thử app. |

### Hỏi sai (cảnh báo khi không nhầm)

- Hà đứng Gò Dầu nhưng thật sự ghi hộ đơn cho Phan Văn Hớn trong ca. Chưa thấy trong dữ liệu, chờ Q1. Bấm "Vẫn ghi" một lần thì cả ca không hỏi lại.
- Quên chấm ra: ca coi như kéo dài tới 15:00 (`checkout_last`), sau đó tự tắt.

## 5. Cảnh báo trông thế nào (mô tả, chưa vẽ)

Bottom sheet khi bấm Lưu:

> **Bạn đang trong ca ở Gò Dầu**
> Bạn chấm công ở Gò Dầu lúc 06:02. Bản ghi này đang vào Phan Văn Hớn (Loan đang trong ca ở đó).
> [Vẫn ghi Phan Văn Hớn] (viền, trái) · [Chuyển sang Gò Dầu] (đậm, phải)

- "Chuyển sang Gò Dầu": đổi cơ sở đang chọn và mở lại đúng màn đó ở Gò Dầu, giữ số đã gõ nếu màn đó có ở Gò Dầu.
- "Vẫn ghi": lưu như bình thường, không hỏi lại về cơ sở này tới hết ca.
- Mất mạng: dùng lần chấm công đã lưu trên máy, vẫn hỏi được.

Thêm một dải nhỏ trên Trang chủ khi đang trong ca ở A mà đang xem B: "Bạn đang chấm công ở Gò Dầu · Về Gò Dầu". Không chặn gì, chỉ nhắc (xem G4).

## 6. Cách làm (sau khi duyệt)

| Phần | Chạy ở đâu | Nội dung |
| --- | --- | --- |
| Cờ tính năng | Migration | `org_attendance_settings.warn_other_outlet boolean default true` (thêm cột, không đổi cột cũ) |
| Ca hiện tại | Client | Hook `useMyShift()` đọc `attendance_events` hôm nay của chính mình (RLS đã cho đọc), giữ bản trên máy để dùng khi mất mạng |
| Hỏi trước khi lưu | Client | Hàm chung `confirmOutlet(kind)` gọi ở 7 màn: tiền đầu ngày, ảnh cơ sở, dán tem, Bán, hủy hàng hỏng, nước đường, ghi cuối ngày |
| Phân quyền | Không đổi | Cảnh báo chỉ là nhắc trên giao diện, không chặn ở DB; quyền ghi vẫn do RLS và `fn_*` |
| Kiểm tra | Vitest + thử tay | Ca: trong ca A ghi B thì hỏi; sau chấm ra không hỏi; nhập hàng không hỏi; bấm "Vẫn ghi" không hỏi lại; quá 15:00 không hỏi; nhân viên 1 cơ sở không bao giờ thấy |

Tài liệu phải cập nhật khi duyệt: `docs/Thong_tin_cung_cap.md`, `docs/Quyet_dinh.md`, `BaBa_User_Stories.md` (story cảnh báo khác cơ sở), `BaBa_Thiet_ke_DB.md` (cột cờ), artifact Kho BaBa bản 1.1 (artboard bottom sheet và dải Trang chủ).

## 7. Giả định cần Tùng duyệt

| # | Giả định | Nếu Tùng chọn khác |
| --- | --- | --- |
| G1 | Chỉ hỏi khi đang trong ca (chấm vào, chưa chấm ra, trước 15:00) | Hỏi cả ngày sau khi chấm vào: bắt thêm ca số 2 nhưng hỏi sai nhiều |
| G2 | Danh sách việc tại quầy: tiền đầu ngày, ảnh cơ sở, dán tem, ghi đơn, hủy hàng hỏng, nước đường, ghi cuối ngày | Thêm hoặc bớt loại |
| G3 | Bấm "Vẫn ghi B" một lần thì không hỏi lại về B tới hết ca | Hỏi lại mỗi lần lưu |
| G4 | Thêm dải nhắc trên Trang chủ | Chỉ hỏi lúc lưu |
| G5 | Không dùng GPS ở bản này | Làm GPS (cần tọa độ từng cơ sở, xin quyền vị trí) |
| G6 (duyệt) | "Có nhân viên riêng" = người khác đã chấm công ở cơ sở đó trong 14 ngày gần đây (cách A, mục 2b) | Cách B hoặc C |

## 8. Câu hỏi

- **Q1 (Hà):** chiều 09/12 Hà ghi 4 đơn vào Phan Văn Hớn lúc 15:43–21:43. Đó là Hà bán ở Phan Văn Hớn buổi chiều, ghi hộ Loan, hay ghi nhầm?
- **Q2 (Hà):** trong lúc đứng bán ở một cơ sở, Hà có bao giờ cố ý ghi đơn hoặc chi phí cho cơ sở khác không?

## 9. Đề xuất ngoài yêu cầu

- **Mở app trong ca thì vào thẳng cơ sở đang chấm công**, thay vì cơ sở chọn lần trước. Cái này chặn lỗi từ gốc mà không cần hỏi gì. Hạn chế: sáng nay Hà đổi cơ sở 2 phút sau khi chấm công, nên vẫn cần cảnh báo lúc lưu.
- **Tiền đầu ngày đè số của người khác thì hỏi lại** (ca bỏ sót số 3): "Loan đã ghi 46.000 lúc 05:53. Ghi đè thành 200.000?". Không phụ thuộc chấm công.
