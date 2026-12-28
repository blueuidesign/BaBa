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
8. **Điều sắp khuyên hay mô tả đã được chốt khác đi, hoặc đã bỏ khỏi app chưa?** Tìm trong quyết định cũ và code trước khi nói. (L12, L13)
9. **Người dùng rời màn giữa chừng rồi quay lại thì số đang nhập còn không?** (L16)
10. **Cơ sở chưa cài gì bật tính năng lên thì có biết phải làm gì tiếp không?** (L15)
11. **Nhắc nhở, giới hạn này Tùng có yêu cầu không, hay tôi tự suy ra?** (L14)

## Các lỗi

| Mã | Ngày | Chuyện gì xảy ra | Vì sao | Cách tránh | Tình trạng |
| --- | --- | --- | --- | --- | --- |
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
