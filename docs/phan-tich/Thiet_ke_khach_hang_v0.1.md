# Khách hàng: số điện thoại, ngày sinh, khách chung, gộp khách trùng · thiết kế v0.1 (24/12/2026)

Trạng thái: **Tùng duyệt K1–K8 ngày 24/12/2026 15:56, làm ở migration 0217.** Việc 27 trên To-do List. Màn KQ01–KQ12 ở canvas https://claude.ai/artifact/GDzCYTyrA1Zi2VkVFJDWYa. Tên khách, số điện thoại, số đơn trên hình là số mẫu.

## Yêu cầu gốc (việc 27, Tùng đưa lên bảng 24/12/2026 14:12)

> Cần lưu số điện thoại và ngày sinh của khách. Lúc tạo khách mới cho điền luôn. Có trang quản lý khách hàng, nhân viên xem và sửa được thông tin, chủ sửa được thông tin của tất cả chi nhánh. Có thể phân biệt được khách nào là khách riêng chi nhánh, khách nào là khách chung, khách mua cả 2 chi nhánh thì là khách chung. Hiện tại đang nhập khách một cách tự do nên có thể lặp lại 2 bản ghi, cho phép tính năng nhập 2 khách vào làm một, nhưng không ảnh hưởng đến báo cáo, trên báo cáo có thể thấy khách đã nhập nhưng số liệu vẫn đúng. vd: thầy 2 đơn và Thầy 2 đơn -> Thầy 4 đơn. Thiết kế trước

## Gốc của vấn đề

App chưa có hồ sơ khách. Mỗi đơn chỉ lưu một dòng chữ tên khách (`orders.customer_name`), nên không có chỗ gắn số điện thoại, và app chỉ biết hai đơn cùng một khách khi tên viết giống nhau. Vì vậy phải có hồ sơ khách trước; khách chung, gộp khách và báo cáo đều dựa vào đó.

Dữ kiện tra ngày 24/12, chỉ đơn chưa hủy, không tính "Khách lẻ":

| | Phan Văn Hớn | Gò Dầu |
|---|---|---|
| Đơn có tên khách | 199 / 344 | 54 / 175 |
| Số tên khác nhau (không phân biệt hoa thường) | 47 | 25 |

- Ba tên có ở cả hai chi nhánh: Thầy (34 và 1 đơn), Hà (5 và 8), C Phụng (1 và 2).
- "thầy" và "Thầy" trong cùng một chi nhánh: báo cáo hiện nay **đã** tính là một khách. Chỗ còn tách là tên khác dấu (Thuý, Thúy), tên thêm chữ (C trúc, C trúc cafe) và khách ở hai chi nhánh.

## Màn

| Mã | Màn | Nội dung |
|---|---|---|
| KQ01 | Rà soát đơn | Gõ tên hoặc số điện thoại, chọn khách có sẵn hoặc thêm khách mới |
| KQ02 | Khách mới | Tên, số điện thoại, ngày sinh; chỉ tên là bắt buộc |
| KQ03 | Số đã có ở chi nhánh khác | Báo tên khách, dùng luôn khách đó |
| KQ04 | Đã chọn khách | Thiếu số hoặc ngày sinh thì có nút thêm |
| KQ05 | Trang Khách hàng, chủ | Mọi chi nhánh, lọc khách chung, khách riêng từng chi nhánh; báo số cặp có thể trùng |
| KQ06 | Trang Khách hàng, nhân viên | Khách đã mua ở chi nhánh mình |
| KQ07 | Chi tiết khách | Thông tin, số đơn từng chi nhánh, đơn gần đây; nút Gộp (nhân viên không thấy) |
| KQ08 | Sửa thông tin | |
| KQ09 | Có thể là một người | App gợi ý cặp, chủ quyết định; "Không phải" thì không gợi ý lại |
| KQ10 | Gộp hai khách | Chọn tên giữ lại, thấy trước kết quả. Hai bên có số hoặc ngày sinh khác nhau thì chọn thêm số nào |
| KQ11 | Sau khi gộp | Thấy gộp từ ai, tách ra được |
| KQ12 | Báo cáo tháng | Khách đã gộp hiện một dòng, ghi rõ gộp từ ai |

Lối vào: Tài khoản › Quản lý › Khách hàng, và chạm tên khách trong báo cáo hoặc chi tiết đơn. Sửa đơn dùng cùng ô chọn khách như KQ01.

## Quy tắc đã duyệt

- **K1 Đơn cũ.** Mỗi tên trong một chi nhánh thành một hồ sơ, đúng như báo cáo đang đếm: 72 hồ sơ tính đến 24/12. App **không tự gộp** hai chi nhánh, vì trùng tên chưa chắc cùng người (vd "Anh", "Loan"). Ba tên trùng ở trên vào danh sách gợi ý.
- **K2 Khách chung.** App tự tính: có đơn chưa hủy, không phải đơn tặng, ở từ hai chi nhánh. Không ai phải gắn tay. Đơn ở chi nhánh thứ hai bị hủy thì khách về lại khách riêng. Khách mới chưa mua thì thuộc chi nhánh tạo ra.
- **K3 Quyền xem, sửa.** Nhân viên xem và sửa khách của chi nhánh mình, gồm khách chung, và chỉ thấy số đơn ở chi nhánh mình. Nhân viên không xem được danh sách khách chi nhánh khác; chỉ khi gõ đủ một số điện thoại đã có thì app báo tên khách và chi nhánh. Cần cửa này, nếu không khách mua chi nhánh thứ hai luôn bị tạo trùng. Chủ xem, sửa khách ở mọi chi nhánh mình quản lý; admin thấy hết.
- **K4 Gộp và tách.** Chỉ chủ và admin; chủ phải quản lý mọi chi nhánh của cả hai khách. Lý do: gộp nhầm làm lộ số điện thoại và sai lịch sử mua của hai người.
- **K5 Gõ tên rồi lưu luôn, không chọn.** Trùng đúng một khách của chi nhánh thì gắn vào khách đó; trùng nhiều khách thì hỏi chọn ai; tên mới thì app tự tạo hồ sơ chỉ có tên. Ghi đơn vẫn nhanh như hiện nay.
- **K6 Số điện thoại và ngày sinh.** Một số chỉ thuộc một khách. Ngày sinh cần ngày và tháng, năm không bắt buộc. Từ 25/12 nhập ở một ô, app tự chèn dấu gạch.
- **K7 Khách đồng ý.** Có số điện thoại hoặc ngày sinh thì phải đánh dấu "Khách đồng ý cho lưu", app lưu ai đánh dấu và lúc nào. Luật Bảo vệ dữ liệu cá nhân (91/2025/QH15, hiệu lực 01/01/2026) đòi sự đồng ý rõ ràng cho từng mục đích, im lặng không tính là đồng ý (Điều 9). Hộ kinh doanh được miễn một số điều (Điều 38), nhưng Điều 9 không nằm trong đó. Đây là cách hiểu của Claude từ văn bản luật, chưa qua luật sư.
- **K8 Báo cáo.** Báo cáo của chi nhánh nào chỉ đếm đơn của chi nhánh đó; tổng cả hai chi nhánh xem ở trang khách. Ví dụ gộp Thầy: Phan Văn Hớn vẫn 34 đơn, Gò Dầu vẫn 1 đơn, trang khách 35 đơn. Nếu báo cáo một chi nhánh ghi 35 thì cộng các dòng sẽ lớn hơn số đơn thật.

## Vì sao gộp không làm sai báo cáo

Gộp không sửa đơn nào. Đơn vẫn giữ tên ghi lúc bán, tiền và chi nhánh. App chỉ ghi "hồ sơ B nay thuộc hồ sơ A", rồi lúc đếm khách thì đi theo dấu đó. Doanh thu, số đơn, kho không đọc hồ sơ khách nên không đổi. Tách ra là bỏ dấu đó: đơn cũ về lại B, còn đơn ghi sau lúc gộp vẫn ở A vì lúc bán đã chọn A.

## Bảng, hàm bị ảnh hưởng khi code

- Migration mới: bảng `customers` (tên, số điện thoại chuẩn hóa, ngày, tháng, năm sinh, đồng ý lúc nào và bởi ai, chi nhánh tạo, `merged_into`, `client_id`); `customer_events` (tạo, sửa, gộp, tách: giá trị trước và sau, ai, lúc nào; chỉ thêm); `customer_not_same` (cặp đã bấm "Không phải"); `orders.customer_id` (cột mới, null = khách lẻ).
- RPC: tìm khách, lưu khách, gộp, tách, gợi ý cặp. `fn_post_order`, `fn_set_order_info` và đường sửa đơn nhận thêm `customer_id`; các hàm hủy rồi ghi lại đơn phải chép `customer_id`.
- RLS trên `customers`: không ai đọc thẳng bảng; hàm chỉ trả khách có đơn hoặc được tạo ở chi nhánh của người gọi. Tra theo số điện thoại chỉ trả tên và chi nhánh.
- Cơ sở test tách riêng (`outlets.is_test`): khách ở cơ sở test không trộn với khách thật.
- Màn: `Order.tsx`, `OrderEdit.tsx`, `OrderDetail.tsx`, `TopCustomers.tsx`, `DayOrders.tsx`, `Account.tsx`, màn Khách hàng mới. Bật bằng cờ tính năng.
- Tài liệu cần cập nhật khi duyệt: `BaBa_User_Stories.md`, `BaBa_Thiet_ke_DB.md`, `Ma_tran_phan_quyen.md`, `Quyet_dinh.md`.

## Cách kiểm tra (chỉ ở Test - Hạ Long, Quầy Hồng Gai)

1. Hai khách mỗi người 2 đơn, gộp lại: trang khách ra 4 đơn; doanh thu, số đơn từng chi nhánh trước và sau giống hệt.
2. Tách ra: về lại 2 và 2. Ghi thêm một đơn sau khi gộp rồi tách: đơn mới ở khách giữ lại.
3. Khách có đơn ở hai chi nhánh thì thành khách chung; hủy đơn ở một nơi thì về khách riêng.
4. Nhân viên một chi nhánh gọi thẳng API: không đọc được khách của chi nhánh kia, không gộp được.
5. Sửa đơn, đổi ngày đơn: khách của đơn giữ nguyên.
6. Gửi lại cùng một khách khi rớt mạng: chỉ có một hồ sơ.

## Cần hỏi Hà

- Ngày sinh lưu để làm gì: chúc mừng, tặng món hay giảm giá? Câu trả lời quyết định câu hỏi xin phép khách và có cần nhắc sinh nhật không. Không chặn việc code phần trên.

## Đề xuất (ngoài yêu cầu)

- Nhắc sinh nhật khách trong ngày ở Trang chủ. Chỉ làm khi Hà trả lời câu trên.
