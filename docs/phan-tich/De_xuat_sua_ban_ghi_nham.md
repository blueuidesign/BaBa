# Đề xuất: cho Hà sửa bản ghi làm nhầm

Phiên bản 0.3 · 11/12/2026 14:50 (0.2 lúc 11:30, 0.1 lúc 09:50) · **thiết kế LS01–LS06 Tùng duyệt 14:34, LS05 Thay ảnh duyệt 14:56; phần 1 đã làm (0162)**

Nguồn yêu cầu: Tùng 11/12/2026 09:34 (dòng đầu `docs/Thong_tin_cung_cap.md`). Số liệu hôm nay lấy từ DB production lúc 09:40–09:50.

## 00. Cập nhật 14:34 và đánh giá ảnh hưởng (v0.3)

Tùng 14:34: "không cần sửa chuyển sang cơ sở khác, chỉ cần hủy và sửa thông tin. Update lại thiết kế, sau đó triển khai. Nhớ đánh giá nó có làm sai lệch chức năng đang dùng không." Bỏ L5 và mọi ô Cơ sở ở LS03–LS06; bản sửa giữ cơ sở, ngày của bản cũ.

### Phạm vi phần 1

| Loại | Ở Lịch sử làm được gì | Cách làm |
| --- | --- | --- |
| Dán tem | Hủy, Sửa số (LS03, LS04) | Hàm mới `fn_edit_label`: dòng đảo + dòng mới cùng ngày, `label_logs.edit_of`, chỉ chủ |
| Ảnh cơ sở | Gỡ ảnh (LS05) | Bảng mới `outlet_photo_removals`, hàm `fn_remove_outlet_photo`, chỉ chủ; file ảnh không xóa |
| Đơn, Chi phí, Nhập hàng, Hủy hàng, Ghi cuối ngày, Nước đường | Mở màn chi tiết, sửa, hủy đang có | Không đổi luật hiện tại |
| Chấm công | Mở Bảng công để sửa giờ | Không đổi |
| Tiền đầu ngày, Giao tiền, Chủ giao tiền, Chuyển kho, Kiểm kho, Rã đông, Mẻ ngâm, Mẻ nấu | Chỉ xem (chuyển kho, giao tiền có link) | Tiền thuộc luồng Quản trị; kiểm kho, chấm công chưa có hàm hủy, để phần 2 |

Danh sách lấy từ hàm mới `fn_history` (chỉ chủ cơ sở, admin). `v_activity` giữ nguyên.

### Đánh giá ảnh hưởng tới chức năng đang dùng (rà code 11/12 14:40)

| Chỗ đổi | Màn đang dùng bị đụng | Có lệch không |
| --- | --- | --- |
| Lịch sử bản ghi đổi nguồn sang `fn_history` | Chỉ `src/pages/History.tsx` đọc `v_activity` | Không. Nhân viên vẫn chỉ thấy "Bản ghi chưa gửi được"; bộ lọc "Sửa, hủy đơn" giữ |
| Sửa tem = đảo + dòng mới | Dán tem, thẻ Hôm nay (`fn_label_day`) | Không. Tổng đã cộng bỏ dòng đã hoàn tác; nút Hoàn tác cũ giữ nguyên |
| Gỡ ảnh | Chụp ảnh, thẻ Hôm nay, Cần xử lý (`fn_attention`), việc nền nhắc (`fn_job_ops_reminders`) | **Có, cố ý.** Gỡ ảnh quầy hoặc bảng hiệu thì việc Chụp ảnh mở lại: thẻ Hôm nay chưa mở Ghi cuối ngày tới khi chụp lại; Cần xử lý hiện "chưa chụp ảnh". Gỡ ảnh card thì không mở lại |
| Các loại chỉ dẫn link | Màn gốc | Không đổi |

## 0. Hướng mới (Tùng 11/12 11:19, thay mục 4.2 và 4.5)

Tùng không duyệt hướng nút Sửa trên từng màn (SN02–SN10, phương án A, B). Hướng mới:

- **Chỉ chủ cơ sở (và admin) sửa.** Nhân viên không thấy, không vào được. (Luật nhân viên tự sửa chi phí, hủy hàng của mình trong 7 ngày, đã chạy ở 0153, giữ nguyên.)
- **Sửa ở một chỗ: Tài khoản → Lịch sử bản ghi** (`/lich-su`, đã chỉ chủ thấy). Có đủ mọi loại thông tin, lọc theo loại, ngày, người ghi (LS01).
- Bấm một dòng → **chi tiết**: thông tin đang dùng, lịch sử thay đổi, nút Sửa và Hủy bản ghi (LS02).
- **Màn sửa = màn ghi gốc ở chế độ sửa** (LS03, LS06): số cũ điền sẵn, thêm băng "Đang sửa" và hai ô Cơ sở, Ngày (màn gốc không có vì luôn ghi vào cơ sở đang chọn, hôm nay). Rồi **Xem lại thay đổi** (LS04): bảng cũ → mới, ảnh hưởng ở từng cơ sở, lý do bắt buộc.
- **Ngoại lệ không có ô số** (ảnh cơ sở, chấm công): sửa ngay ở màn chi tiết (LS05): chuyển cơ sở, gỡ ảnh, sửa giờ, hủy lần chấm.

Vì sao dùng lại màn gốc: chủ đã quen màn đó; kiểm tra số, trừ kho, tính tiền đi qua cùng hàm ghi (`fn_post_*`), nên bản sửa không lệch luật với bản ghi mới; ít màn mới phải làm. Giới hạn: mỗi màn gốc phải thêm chế độ sửa (nạp bản cũ, cho chọn cơ sở, ngày); màn nhiều bước (Ghi cuối ngày) đã có sửa riêng, giữ nguyên luồng đó.

Loại thông tin trong Lịch sử: Đơn, Chi phí, Nhập hàng, Hủy hàng, Kiểm kho, Đầu ngày (chấm công vào, tiền đầu ngày), Ảnh cơ sở, Dán tem, Nước đường, Cuối ngày (chấm ra, ghi cuối ngày), Giao tiền (nhân viên giao chủ, chủ giao chi nhánh), Chuyển kho, Rã đông, mẻ chế biến ở bếp. Hiện `v_activity` chỉ có đơn, nấu, mẻ, nhập, kiểm kê, cuối ngày, chi phí.

Giả định chờ duyệt (hướng mới):

| # | Giả định |
| --- | --- |
| L1 | Lịch sử chỉ hiện bản ghi của cơ sở đang chọn; chọn bếp thì hiện bếp (theo luật 09/12 "mỗi màn chỉ cơ sở đang chọn") |
| L2 | Chủ sửa được mọi ngày, không giới hạn 7 ngày; ngày đã ghi cuối ngày thì app hỏi thêm một lần vì két, chai của ngày đó sẽ đổi |
| L3 | Mỗi lần sửa = hủy bản cũ bằng bản ghi đảo + ghi bản mới, nối với nhau; lý do bắt buộc; báo cho người đã ghi |
| L4 | Màn Sửa đơn, Hóa đơn hiện có (nhân viên sửa trong 7 ngày) giữ nguyên; Lịch sử là chỗ thêm cho chủ |
| L5 | Ảnh chuyển sang cơ sở khác giữ giờ chụp gốc |

## 1. Kết luận

- **Nhầm cơ sở là lỗ hổng chung của cả app.** Mọi hàm sửa hiện có (`fn_edit_order`, `fn_edit_expense`, `fn_edit_purchase`, `fn_edit_day_end`) đều giữ nguyên cơ sở cũ. Ghi nhầm cơ sở thì chỉ còn cách hủy rồi gõ lại từ đầu ở cơ sở đúng, và với ảnh cơ sở, chấm công thì không hủy được luôn.
- **Hôm nay nguy hiểm nhất là tiền đầu ngày, không phải ảnh hay tem.** Hà ghi đè két đầu ca Phan Văn Hớn thành 200.000 đ (Loan đã ghi 46.000 đ), nên cuối ngày Loan sẽ bị báo thiếu khoảng 154.000 đ.
- **Cách sửa đề xuất có hai tầng.** Tầng chặn: cảnh báo ngay lúc ghi khi người dùng đang chấm công ở cơ sở A mà lại ghi vào cơ sở B. Tầng sửa: mỗi bản ghi có một nút Sửa chung với 3 lựa chọn (Sửa số, Đổi ngày, Chuyển cơ sở). Bên dưới luôn là hủy bản cũ bằng bản ghi đảo rồi ghi bản mới nối với bản cũ, bắt buộc lý do, hiện trong Lịch sử bản ghi.

## 2. Trường hợp hôm nay (dữ kiện từ DB)

| Giờ | Cơ sở | Người ghi | Việc | Đúng hay nhầm |
| --- | --- | --- | --- | --- |
| 05:53 | Phan Văn Hớn | Loan | Tiền đầu ngày 46.000 | Đúng (Loan chấm công ở đây) |
| 06:02 | Gò Dầu | Hà | Tiền đầu ngày 200.000, chấm công vào | Đúng |
| 06:04 | Phan Văn Hớn | Hà | Tiền đầu ngày 200.000 (ô Tiền đầu ngày ở Trang chủ) | **Nghi nhầm**, đè số của Loan |
| 06:38 | Phan Văn Hớn | Hà | Dán tem 23 ly, 12 chai | Nhầm (Tùng xác nhận) |
| 06:39–06:40 | Phan Văn Hớn | Hà | 3 ảnh (quầy, bảng hiệu, card), đánh dấu đã chụp | Nhầm (Tùng xác nhận) |
| 06:55–06:56 | Gò Dầu | Hà | 4 ảnh (quầy, 2 bảng hiệu, card), dán tem 23 ly, 12 chai | Hà đã tự làm lại đúng |

Hệ quả đang có ở Phan Văn Hớn:

1. Két đầu ca = 200.000 vì app lấy lần ghi mới nhất (`cash_opens ... order by created_at desc limit 1`).
2. Việc "Chụp ảnh cơ sở" hiện đã xong, nên Loan không được nhắc chụp. Phan Văn Hớn hôm nay chưa có ảnh thật nào.
3. Việc "Dán tem" hiện đã dán 23 ly, 12 chai, nên số tem so với số bán của Phan Văn Hớn sai.

Gò Dầu không cần sửa gì.

### Cách xử lý hôm nay, không cần code (chờ Tùng đồng ý)

| Việc | Ai làm | Cách làm | Ghi chú |
| --- | --- | --- | --- |
| Tiền đầu ngày Phan Văn Hớn | Loan hoặc Hà | Trang chủ Phan Văn Hớn → Tiền đầu ngày → gõ 46.000 → Lưu | Làm trước 10:40. Lần 200.000 vẫn nằm trong bảng, không mất lịch sử. Cần Tùng hỏi lại Hà cho chắc là nhầm. |
| Tem Phan Văn Hớn | Hà hoặc Loan | Dán tem → lần ghi 06:38 → Hoàn tác, lý do "Nhầm cơ sở, đã ghi lại ở Gò Dầu" | Nút này đã có sẵn. Sau đó Loan ghi số tem thật của Phan Văn Hớn. |
| Ảnh Phan Văn Hớn | Chưa có cách trong app | Chờ tính năng gỡ ảnh, hoặc Tùng cho tôi chạy một lệnh SQL một lần | Xem câu hỏi Q1. |

## 3. Bảng rà soát: thao tác Hà và nhân viên làm được, sửa được tới đâu

Xếp theo mức nguy hiểm khi ghi nhầm. "Chủ" là chủ cơ sở (`can_manage_outlet`); Hà là chủ của Phan Văn Hớn, Gò Dầu và Bếp chính 01.

| # | Thao tác | Nhầm số | Nhầm ngày | Nhầm cơ sở | Ai sửa được | Mức |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Chấm công vào, ra | Chủ sửa giờ công ở Bảng công (không xóa lần chấm) | Không | **Không.** Mỗi cơ sở mỗi ngày chỉ một người chấm, nên chấm nhầm còn chặn luôn người đúng. | Chủ (chỉ giờ công) | Cao |
| 2 | Tiền đầu ngày | Gõ đè được, **không lý do, không thấy ai ghi** | Không | Không. Ghi nhầm thì đè số của cơ sở kia | Ai vào được cơ sở | Cao (đã xảy ra) |
| 3 | Chụp ảnh cơ sở | **Không gỡ được ảnh** | Không | **Không** | Không ai | Cao (đã xảy ra) |
| 4 | Ảnh chấm công | Không gỡ, chỉ thêm (tối đa 6) | Không | Không | Không ai | Thấp |
| 5 | Kiểm kho (`fn_post_count`) | **Không hoàn tác**, chỉ kiểm lại lần nữa | Không | Không | Không ai | Trung bình |
| 6 | Nhận phiếu chuyển kho | Dòng lệch chờ chủ chốt; đã nhận thì không hoàn tác | Không | Không | Chủ (chốt dòng lệch) | Trung bình |
| 7 | Ghi đơn | Sửa, hủy trong 7 ngày; quá 7 ngày nhờ chủ | Chuyển ngày, 7 ngày | **Không**, phải hủy rồi gõ lại | Người ghi 7 ngày, chủ mọi lúc | Trung bình |
| 8 | Chi phí | Chỉ chủ sửa, hủy | Sửa được ngày chi | **Không** | Chủ | Trung bình |
| 9 | Nhập hàng | Chỉ chủ sửa, hủy | Theo phiếu mới | **Không** | Chủ | Trung bình |
| 10 | Hủy hàng hỏng | Hoàn tác 7 ngày, quá thì nhờ chủ | Không | Không | Người ghi 7 ngày, chủ | Trung bình |
| 11 | Ghi cuối ngày | Sửa, hoàn tác; nhân viên cần chủ bấm "Cho sửa" | Không | Không | Chủ; nhân viên khi được cho | Thấp (đã có quy trình) |
| 12 | Nước đường | Hoàn tác có lý do | Không | Không | Người ghi, chủ | Thấp |
| 13 | Dán tem | Hoàn tác có lý do (có nút) | Không | Không | Ai vào được cơ sở | Thấp |
| 14 | Rã đông | Hàm hoàn tác có (`fn_reverse_thaw`) nhưng **chưa có nút** | Không | Không | (chưa dùng được) | Thấp |
| 15 | Giao tiền cho chủ | Hủy khi chủ chưa nhận; chủ đổi đã nhận thành chưa nhận | Không | Không | Người báo, chủ | Thấp |
| 16 | Chủ giao tiền mặt | Hủy khi chưa nhận | Không | Không | Chủ | Thấp |
| 17 | Mẻ ngâm, nấu, chế biến | Hoàn tác, sửa trong màn Chế biến | Không | Không | Người ghi, chủ | Thấp (chỉ bếp) |

Lịch sử bản ghi (`/lich-su`) hiện chỉ có Đơn, Nấu, Mẻ, Nhập kho, Kiểm kê, Cuối ngày, Chi phí. **Chưa có** ảnh cơ sở, dán tem, tiền đầu ngày, chấm công, hủy hàng, phiếu chuyển kho.

## 4. Đề xuất cách sửa

### 4.1 Chặn từ gốc: cảnh báo ghi khác cơ sở đang chấm công

> **Đã chuyển ra khỏi đề xuất này (11/12):** phần cảnh báo (4.1, G2 phần cảnh báo, G3, SN01) làm ở luồng "Thiết kế cảnh báo ghi nhầm cơ sở", file `De_xuat_canh_bao_khac_co_so_v0.1.md`, nhánh `canh-bao-khac-co-so`. Đề xuất này chỉ còn phần sửa sau khi đã ghi nhầm. Đoạn dưới giữ để tham khảo.

Vấn đề gốc: Hà là chủ 3 cơ sở, app nhớ cơ sở đang chọn lần trước. Hà đứng ở Gò Dầu nhưng app vẫn đang ở Phan Văn Hớn, và không có gì nhắc.

Cách làm: nếu hôm nay người dùng đã chấm công ở cơ sở A, mà bấm lưu một bản ghi vào cơ sở B, app hỏi một lần: "Hôm nay bạn chấm công ở Gò Dầu. Ghi vào Phan Văn Hớn?" với hai nút **Chuyển sang Gò Dầu** (đậm, bên phải) và **Vẫn ghi Phan Văn Hớn** (nhạt, bên trái). Áp dụng cho tiền đầu ngày, ảnh, tem, đơn, chi phí, hủy hàng, nước đường, ghi cuối ngày.

Sáng nay cảnh báo này sẽ chặn được cả 3 lần nhầm, vì Hà đã chấm công ở Gò Dầu lúc 06:02. Giới hạn: người không chấm công (Tùng, admin, chủ không đứng bán) thì không có gì để so, nên không được nhắc.

### 4.2 Một nút Sửa chung với 3 lựa chọn

Mỗi bản ghi (đơn, chi phí, ảnh, tem, tiền đầu ngày, hủy hàng, nước đường, nhập hàng) có nút **Sửa**. Bấm ra bottom sheet:

- **Sửa số**: mở lại màn ghi với số cũ điền sẵn.
- **Đổi ngày**: chọn ngày trong 7 ngày gần nhất, như chuyển ngày đơn hiện nay.
- **Chuyển cơ sở**: chỉ hiện khi người dùng có quyền ở từ 2 cơ sở bán trở lên. Chọn cơ sở đích, xem lại, bấm Chuyển.

Lý do bắt buộc, có chip chọn nhanh: "Nhầm cơ sở", "Gõ nhầm số", "Nhầm ngày", "Khác" (gõ tay).

Cơ chế dưới DB, giữ sổ cái chỉ nối thêm:

1. Bản cũ được đảo bằng hàm hoàn tác sẵn có của loại đó (đơn, chi phí, tem…), kho tự cộng lại ở cơ sở cũ.
2. Bản mới ghi bằng hàm ghi sẵn có ở cơ sở đích hoặc ngày mới, kho trừ ở nơi mới, giữ giờ ghi gốc để báo cáo theo giờ không lệch.
3. Hai bản nối với nhau bằng cột `moved_from` (thêm mới, không đổi nghĩa cột cũ) và một dòng trong bảng mới `record_fixes` (loại, bản cũ, bản mới, kiểu sửa, lý do, ai, lúc nào).
4. Một hàm chung `fn_fix_record(kind, id, mode, payload, reason, client_id)` gọi đúng cặp hàm đảo và ghi trong cùng một giao dịch, nên không có lúc nào bản ghi nằm ở cả hai nơi hoặc biến mất. `client_id` chống bấm hai lần.

Phân quyền ở RLS và trong hàm: chuyển cơ sở cần `can_access_outlet` ở **cả hai** cơ sở. Thời hạn và ai được sửa giữ theo luật hiện có của từng loại (ví dụ đơn: người ghi 7 ngày, chủ mọi lúc).

### 4.3 Lấp các chỗ chưa sửa được

| Loại | Thêm gì | Bảng, hàm |
| --- | --- | --- |
| Ảnh cơ sở | Gỡ ảnh (có lý do); Chuyển cơ sở. Gỡ hết ảnh bắt buộc thì việc chụp ảnh của cơ sở đó quay về chưa xong. | Bảng mới `outlet_photo_events` (gỡ, chuyển); `fn_remove_outlet_photo`. Ảnh nằm trong thư mục theo cơ sở, nên chuyển là chép file sang thư mục cơ sở mới. |
| Tiền đầu ngày | Sửa phải ghi lý do; hiện "Loan ghi 46.000 lúc 05:53, Hà sửa 200.000 lúc 06:04" | Cột `reason` thêm vào `cash_opens` |
| Chấm công | Chủ hủy một lần chấm nhầm (có lý do), mở lại cho người đúng chấm; chuyển lần chấm sang cơ sở đúng | Bảng mới `attendance_voids`; luật "một người một ngày" bỏ qua lần đã hủy |
| Kiểm kho | Hoàn tác phiếu kiểm (có lý do) | `fn_reverse_count` |
| Rã đông | Thêm nút Hoàn tác | Dùng `fn_reverse_thaw` sẵn có |
| Lịch sử bản ghi | Thêm bộ lọc Ảnh, Tem, Tiền đầu ngày, Chấm công, Đã sửa | Đọc `record_fixes` và các bảng trên |

## 4.4 Thiết kế đợt 1 (chờ duyệt, 11/12)

Artboard SN01–SN05 trong artifact bản 1.1 (hàng "SN01–SN05 · CHỜ DUYỆT"), bản sao ở `docs/thiet-ke/man-hinh/SN0*.dc.html`: SN01 (cũ, đã chuyển sang luồng cảnh báo); SN02 nút Sửa từng ảnh (Chuyển, Gỡ, Chụp lại); SN03 chuyển ảnh sang cơ sở khác; SN04 sửa tiền đầu ngày có lý do, thấy các lần ghi; SN05 chủ hủy lần chấm công nhầm, ghi lại ở cơ sở đúng (ví dụ minh họa).

## 4.5 Màn cho chủ sửa, chuyển cơ sở: hai phương án (chờ duyệt, Tùng 11/12 10:07)

- **Phương án A, sửa từng bản ghi** (SN06, SN07): mỗi bản ghi có nút Sửa, mở sheet gồm Sửa số, Đổi ngày, Chuyển sang cơ sở khác, Hủy. Chuyển một đơn thì màn hiện kho thay đổi ra sao ở cả hai cơ sở, giữ giờ bán, bắt buộc lý do. Hợp với lỗi lẻ, ví dụ một đơn ghi nhầm.
- **Phương án B, chuyển cả buổi** (SN08, SN09; Tài khoản → Quản lý → Chuyển bản ghi nhầm cơ sở): chọn ngày, người ghi, cơ sở ghi nhầm, cơ sở đúng. App liệt kê mọi bản ghi của người đó ở cơ sở nhầm (tiền đầu ngày, tem, ảnh, đơn, chi phí, hủy hàng), tick chọn. Bước 2 xem lại hệ quả từng cơ sở. Nơi đúng đã có bản ghi cùng loại thì mặc định "Chỉ gỡ ở cơ sở nhầm", để không bị tính hai lần. Hợp với trường hợp sáng 11/12, vì Hà nhầm 3 loại một lúc.
- Đề xuất: làm cả hai. B làm trước vì đúng ca đã xảy ra. A làm cho đơn, chi phí trước.
- **Lịch sử bản ghi** (SN10): thêm bộ lọc Ảnh, Tem, Tiền đầu ngày, Chấm công, Đã sửa. Mỗi lần gỡ hoặc chuyển là một dòng, gồm ai, lúc nào, lý do, bản cũ và bản mới.
- Quyền: chuyển cơ sở cần quyền ở cả hai cơ sở. Chi phí và hủy hàng dùng chung luật với luồng cảnh báo (Tùng duyệt 11/12 10:06): nhân viên tự sửa, hủy bản ghi của chính mình trong 7 ngày; khoản chi có phiếu nhập kèm thì hủy cả phiếu.
- Chuyển khi cơ sở nhầm đã ghi cuối ngày: phải mở lại báo cáo (chủ bấm Cho sửa) trước, vì két và chai đã chốt (G9, chờ duyệt).

## 5. Giả định cần Tùng duyệt trước khi thiết kế, code

| # | Giả định | Nếu Tùng chọn khác |
| --- | --- | --- |
| G1 | Lần ghi 200.000 đ tiền đầu ngày Phan Văn Hớn lúc 06:04 là nhầm, số đúng là 46.000 của Loan | Không sửa két |
| G2 | Làm cả hai tầng: cảnh báo khác cơ sở (4.1) và nút Sửa chung (4.2) | Chỉ làm một tầng |
| G3 | Cảnh báo 4.1 so với cơ sở chấm công hôm nay; ai không chấm công thì không nhắc | Thêm cách so khác (ví dụ vị trí GPS) |
| G4 | Thời hạn, quyền sửa giữ theo luật từng loại; với loại chưa có luật (ảnh, tem, tiền đầu ngày, chấm công) thì: người ghi sửa trong ngày, chủ sửa trong 7 ngày | Đặt số ngày khác |
| G5 | Nhân viên chỉ có 1 cơ sở nên không thấy "Chuyển cơ sở" | Nhân viên làm 2 cơ sở cũng chuyển được (đã tự có, vì theo quyền) |
| G6 | Ảnh chuyển sang cơ sở mới giữ giờ chụp gốc, nên không bị tính trễ | Tính theo giờ chuyển |
| G7 | Hủy lần chấm công nhầm chỉ chủ làm được | Người chấm cũng tự hủy được trong ngày |
| G9 | Chuyển, gỡ bản ghi ở ngày đã ghi cuối ngày thì phải mở lại báo cáo ngày đó trước | Cho chuyển luôn, báo cáo tự tính lại |
| G10 | Phương án B mặc định "chỉ gỡ ở cơ sở nhầm" khi cơ sở đúng đã có bản ghi cùng loại trong ngày | Mặc định chuyển |
| G8 | Thứ tự làm: (1) gỡ, chuyển ảnh + lý do tiền đầu ngày + hủy chấm công nhầm; (2) nút Sửa chung cho đơn, chi phí, tem, hủy hàng; (3) kiểm kho, rã đông, Lịch sử | Đổi thứ tự |

## 6. Câu hỏi

- **Q1 (Tùng):** 3 ảnh nhầm ở Phan Văn Hớn hôm nay: đợi tính năng gỡ ảnh, hay cho tôi chạy một lần SQL ghi sự kiện gỡ (sau khi có bảng `outlet_photo_events`)? Sửa ngay bằng SQL thì phải tạo bảng trước, tức là cần migration.
- **Q2 (hỏi Loan qua Tùng):** sáng nay Loan có chụp ảnh Phan Văn Hớn không, hay thấy đã xong nên bỏ qua?
- **Q3 (Hà):** ngoài ảnh, tem, tiền đầu ngày, Hà còn hay nhầm việc gì khác không (ví dụ ghi đơn vào cơ sở khác)?

## 7. Tài liệu sẽ phải cập nhật khi duyệt

`BaBa_User_Stories.md` (story sửa bản ghi), `BaBa_Thiet_ke_DB.md` (`record_fixes`, `outlet_photo_events`, `attendance_voids`, cột `moved_from`, `cash_opens.reason`), `Ma_tran_phan_quyen.md` (ai sửa gì), `docs/Quyet_dinh.md`, artifact thiết kế bản 1.1 (artboard mới cho bottom sheet Sửa, cảnh báo khác cơ sở, gỡ ảnh, Lịch sử).

## 8. Đề xuất ngoài yêu cầu

- Ô "Tiền đầu ngày" ở Trang chủ hiện cho phép gõ đè số của người khác trong ca. Có thể khóa: chỉ người đang chấm công hôm đó và chủ sửa được.
- Nút Hoàn tác dán tem hiện ai trong cơ sở cũng bấm được cho lần ghi của người khác, không giới hạn ngày. Nên giới hạn như G4.
