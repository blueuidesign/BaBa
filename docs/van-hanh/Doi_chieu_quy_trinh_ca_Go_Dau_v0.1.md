# Đối chiếu quy trình ca 6–11h (Gò Dầu) với thẻ "Hôm nay"

Phiên bản 0.1 · 11/12/2026 · chờ Tùng duyệt

Nguồn: quy trình Tùng gửi 11/12 15:03 (chép nguyên văn ở repo `docs/van-hanh/Quy_trinh_ca_Go_Dau.md`); code thẻ Hôm nay `src/lib/today.ts` (nhánh main, commit 5f64270); số cài đặt đọc trên production lúc 15:10.

## Kết luận

Thẻ Hôm nay đã có đủ các bước chính của quy trình (chấm công, két đầu ca, chụp ảnh, dán tem, bán, nước đường, cân và đếm tiền cuối ca). Còn **3 chỗ thiếu**, **4 chỗ lệch**, và **3 bước app có mà quy trình không nhắc**. Chưa sửa gì; các câu hỏi ở cuối cần Tùng trả lời trước khi vẽ thiết kế.

## 1. Bước cần thao tác trên app

| Giờ (quy trình) | Việc trong quy trình | Trên thẻ Hôm nay | Đánh giá |
| --- | --- | --- | --- |
| 6:00–6:15 | Chấm công | Ghi đầu ngày: chấm công, hạn 06:10 | Khớp |
| 6:00–6:15 | Đếm tiền đầu ca 200k | Ghi đầu ngày: tiền có sẵn trong két | Khớp |
| 6:00–6:15 | Mua đá 5–10k | Không có | **Chưa rõ:** tiền đá lấy từ két thì phải ghi Chi trong ca, nếu không két sẽ lệch (câu 1) |
| 6:15–6:25 | Hạt chua, hư thì báo tổng kho | Không có (chỉ có Hủy hàng hỏng ở Kho) | **Thiếu nếu cần:** app không có chỗ báo tổng kho xin cấp thêm (câu 2) |
| 6:25–6:30 | Báo cáo số ly/chai đã dán tem đầu ca (tối thiểu 20c/1 loại) | Dán tem vào ly, chai, đứng sau Chụp ảnh | **Lệch thứ tự:** quy trình làm trước ảnh, app đặt sau ảnh. **Lệch nội dung:** app ghi tổng ly và tổng chai, không có mốc tối thiểu 20 (câu 3) |
| 7:00–7:10 | Đối chiếu nguyên liệu khi nhận hàng từ kho tổng (2–3 ngày một lần) | Không nằm trong thẻ Hôm nay. Có dòng "Nhận hàng từ …" riêng trên Trang chủ, cân lại từng dòng so với số trên phiếu | **Thiếu trên thẻ, lệch nội dung:** app so số nhận với phiếu, quy trình nói so "thực tế với số liệu trên app" (câu 4) |
| 7:10–7:15 | Chụp ảnh: quầy, bảng hiệu, card chai ≥ 2/vị, card ly trắng ≥ 6 | Chụp ảnh cơ sở, mở 07:00–07:15; card không bắt buộc | Khớp giờ. Lệch nhỏ: app không bắt buộc ảnh card và không kiểm số card (câu 5) |
| Sau 7:15 | Bán hàng | Bán | Khớp |
| Lúc vắng | Nấu nước đường, báo số đã nấu lên app | Nấu nước đường, không bắt buộc | Khớp |
| Lúc vắng | Dán tem ly/chai | Dán tem (ghi nhiều lần) | Khớp |
| 10:30 | Báo cáo nguyên liệu tươi tồn kho | Ghi cuối ngày, bước cân | **Lệch giờ** (câu 6). **Lệch danh sách:** app chỉ cân đồ bếp đã nấu và nước đường (câu 7) |
| 10:30 | Đếm tiền cuối ca | Ghi cuối ngày, bước Kiểm tiền | Lệch giờ như trên |
| 10:30 | Vật tư (ống hút, túi 1 ly, túi 2 ly, giấy chống tràn, chai thừng cột card, muối hồng) gần hết báo trước 5 ngày | Không có | **Thiếu** (câu 8) |

## 2. Bước app có, quy trình không nhắc

| Bước trên thẻ | Mở lúc |
| --- | --- |
| Chấm công cuối ngày (chấm ra) | Tài liệu ghi 10:00; production đang đặt 08:00 |
| Báo cáo cuối ngày (sao chép gửi chủ) | Sau Ghi cuối ngày |
| Bàn giao tiền | Luôn bấm được |

## 3. Việc không cần app (chỉ hiện trên timeline, không đánh dấu)

Kéo xe, dọn quầy, nấu nước sôi, rửa hạt, xay 3 ly sẵn cấp lạnh, sữa dư đóng chai ghi giờ, phân hạt theo hộp, cột card, chụp góc quay marketing, ngưng xay lúc 10:00, dọn quầy 10:40.

## 4. Chuyện cần biết thêm (đã kiểm tra)

- **Giờ trên production khác tài liệu.** Thiết lập đổi sáng nay 08:37: chấm ra mở từ 08:00 (trước là 10:00), Ghi cuối ngày mở từ 08:35 (trước là 10:40). Có thể Tùng đổi để thử.
- **Sổ vật tư Gò Dầu chưa dùng được để nhắc.** Ống hút, muối hồng, ly giấy đang 0; túi 1 ly, tem dán ly, dây gai, chai đang âm, vì vật tư chưa từng nhận qua phiếu giao. Cờ "Nên đặt" của app dựa trên sổ này nên hiện báo sai.
- Trong app chưa có mặt hàng tên "giấy chống tràn" và "chai thừng cột card". Có "Lót ly" và "Dây gai buộc card".

## 5. Câu hỏi cho Tùng

1. Tiền mua đá lấy từ két à? Nếu có thì nhân viên phải ghi Chi trong ca mỗi ngày. Có đưa thành bước trên thẻ không?
2. Hạt chua, hư: chỉ cần ghi Hủy hàng hỏng như hiện nay, hay cần thêm nút "Báo tổng kho" gửi bếp?
3. "Tối thiểu 20c/1 loại": "loại" là ly và chai (20 ly + 20 chai), hay từng vị? Có cần app cảnh báo khi dưới 20 không? Có chuyển bước Dán tem lên trước Chụp ảnh không?
4. Đối chiếu 7:00: chỉ cần cân lại hàng nhận so với phiếu (app đang làm), hay phải đếm cả kho đang có rồi so với sổ? Có thêm bước "Nhận hàng" vào thẻ Hôm nay, chỉ hiện ngày có phiếu?
5. Ảnh card: giữ không bắt buộc, hay bắt buộc như quầy, bảng hiệu?
6. Ghi cuối ngày mở lúc mấy giờ: 10:30 theo quy trình, 10:40 như trước, hay 08:35 như đang đặt?
7. Ở bước cân cuối ngày, có thêm thanh long, bột cacao, bột matcha, đường thốt nốt, hoa nhài, chai/ly chưa dán tem không?
8. Vật tư sắp hết: làm nút cho nhân viên tự báo (gửi bếp, chủ), hay để app tự tính từ sổ (phải nhập vật tư qua phiếu giao trước)? "Giấy chống tràn" là "Lót ly"? "Chai thừng cột card" là "Dây gai buộc card"?
9. Ba bước app có mà quy trình không nhắc (chấm ra, báo cáo cuối ngày, bàn giao tiền) đặt ở mốc giờ nào trên timeline? Đề xuất: sau 10:40.

## 6. Hướng thiết kế "Xem quy trình" (chờ duyệt)

- Nút "Xem quy trình" ở đầu thẻ Hôm nay, mở một màn timeline theo mốc giờ của quy trình.
- Vạch "Bây giờ HH:MM" nằm giữa hai mốc, mốc đang diễn ra tô màu nhấn.
- Việc bắt buộc làm trên app có dấu: đã làm (✓ xanh, kèm giờ làm), chưa làm (vòng tròn rỗng; quá giờ thì cam), lấy trạng thái từ chính thẻ Hôm nay để hai nơi luôn khớp. Việc bắt buộc: Ghi đầu ngày, Dán tem, Nhận hàng (ngày có phiếu), Chụp ảnh, Ghi cuối ngày, Chấm ra, Báo cáo cuối ngày, Bàn giao tiền. Không đánh dấu: Bán, Nấu nước đường và mọi việc ngoài app.
- Việc ngoài app hiện chữ xám, không có dấu. Lưu ý (không bê cối và máy cùng lúc…) hiện dạng ghi chú nhỏ.
