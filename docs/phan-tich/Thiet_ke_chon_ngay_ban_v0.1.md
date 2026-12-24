# Chọn ngày bán khi ghi đơn · v0.1 · 24/12/2026 · Tùng duyệt 24/12 17:09, 17:11 · chờ lệnh code

Việc 19. Hà: "Cài thêm chế độ ngày giúp e" (kèm ảnh màn Rà soát đơn). Tùng 24/12 14:14: "thiết kế đi, và tính toán việc tác động đến kiểm tiền, báo cáo, bàn giao tiền". Chưa code.

## Kết luận

Ghi bù đơn cho ngày cũ làm được mà không phá số két, với một điều kiện: đơn tiền mặt phải trả lời thêm câu "Khách trả tiền mặt lúc nào?". Doanh thu luôn thuộc ngày bán, còn tiền mặt thuộc két của lúc khách trả. Hai việc này có thể rơi vào hai ngày khác nhau, và app hôm nay chưa phân biệt được.

Số bàn giao đã ghi không bao giờ đổi khi ghi bù, vì đó là số tiền hai người đã đưa nhau thật.

## Vì sao cần

Hiện nay muốn ghi bù phải lưu đơn vào hôm nay, mở lại đơn, rồi bấm Đổi ngày. Trong dữ liệu, Đổi ngày được dùng 4 lần, đều do Hà làm tối 20/11 từ 21:09 đến 21:12: ghi liền 4 đơn rồi chuyển từng đơn về 18/11. Hiểu câu của Hà là "ghi bù đơn ngày cũ" là suy luận từ ảnh và dữ liệu này, Hà chưa nói rõ.

## Tác động, đã chạy thử trên bản sao

Chạy trên bản sao database dựng từ migration, không đụng dữ liệu thật. Ca mẫu ngày 22/12: két đầu ca 200.000, bán tiền mặt 90.000, đếm được 305.000 nên thừa 15.000, đã bàn giao. Hôm nay ghi bù một đơn 15.000 cho 22/12.

| Đơn ghi bù | Doanh thu 22/12 | Kiểm tiền 22/12 | Bàn giao 22/12 | Két hôm nay |
| --- | --- | --- | --- | --- |
| Tiền mặt, trả trước khi kiểm két | + 15.000 | Từ thừa 15.000 thành khớp | Không đổi | Không đổi |
| Tiền mặt, trả hôm đó nhưng sau khi kiểm | + 15.000 | Vẫn thừa 15.000, đơn nằm ở mục sau khi đếm | Không đổi | Không đổi nếu đã ghi két đầu ngày. Nếu chưa, ước lượng két đầu ngày tăng 15.000 |
| Tiền mặt, hôm nay mới trả (cần làm mới) | + 15.000 | Không đổi | Không đổi | Lẽ ra trong hộp + 15.000 |
| Chuyển khoản, tặng, chưa nhận tiền | Tăng theo đơn, đơn tặng tính như hiện nay | Không đổi | Không đổi | Không đổi |

Dòng "hôm nay mới trả" là thiết kế mới, chưa chạy thử được vì app chưa có. Nếu không làm dòng này thì két hôm nay bị báo thừa oan 15.000.

Nếu két ngày cũ đang khớp mà chọn "trước khi kiểm két" thì ngày đó thành thiếu. Màn hình hiện kết quả trước khi lưu để người ghi thấy ngay.

Báo cáo ngày, tuần, tháng của ngày bán đều tăng theo. Ghi bù vào ngày thuộc tháng trước thì số tháng trước cũng đổi. Báo cáo ngày cũ liệt kê riêng các đơn ghi bù, có tên người ghi và giờ ghi.

## Hai lỗi có sẵn tìm thấy khi chạy thử

1. **Trừ kho hai lần.** App lưu giờ bán của đơn ghi bù bằng giờ bấm lưu. Giờ đó muộn hơn lần cân nguyên liệu, nên app tưởng đơn bán sau khi cân và trừ thêm lần nữa: thử 500 g còn 440 g, đúng ra vẫn là 500 g. Nút Đổi ngày hiện nay cũng mắc lỗi này. Phòng tránh: xem D4.
2. **Máy chủ chưa chặn ngày.** Màn hình không cho nhân viên chọn ngày cũ, nhưng máy chủ vẫn nhận đơn lùi tới 60 ngày và trước 5 ngày từ bất kỳ ai ghi được đơn. Phòng tránh: xem D1.

## Màn hình

| Mã | Nội dung |
| --- | --- |
| NB01 | Rà soát đơn có dòng Ngày bán, chọn sẵn hôm nay. Bán bình thường không thêm thao tác nào. Nhân viên không thấy dòng này |
| NB02 | Chọn một trong 7 ngày, mỗi ngày ghi rõ đã kiểm két, đã bàn giao chưa. Không hỏi giờ bán |
| NB03 | Đơn tiền mặt của ngày đã kiểm két: chọn một trong ba lúc khách trả, không chọn sẵn, hiện két đổi thế nào trước khi lưu |
| NB04 | Chọn "Hôm nay": két hôm nay cộng thêm, két ngày cũ giữ nguyên |
| NB05 | Lưu xong nói rõ số nào đổi. Có nút Ghi tiếp cho ngày đó |
| NB06 | Đang ghi bù thì băng vàng luôn hiện ở màn chọn món, để không ghi nhầm đơn hôm nay vào ngày cũ |
| NB07 | Báo cáo ngày cũ có mục Đơn ghi bù sau ngày bán |
| NB08 | Kiểm tiền hôm nay có dòng Thu tiền đơn ngày trước, ghi rõ ngày bán |

Ngày cũ chưa kiểm két thì chỉ còn hai lựa chọn: hôm đó, hoặc hôm nay. Số trên ảnh là số mẫu.

## Các điểm duyệt

D1–D3: Tùng duyệt 24/12 17:09. D4: Tùng chốt 24/12 17:11, bỏ phần nhập giờ.

- **D1. Ai được chọn ngày cũ.** Chỉ chủ cơ sở và admin, trong 7 ngày gần nhất, bằng đúng quyền Đổi ngày hiện nay. Nhân viên chỉ ghi hôm nay, máy chủ cũng chặn. Ngoại lệ: đơn đang gửi dở lúc mất mạng qua nửa đêm vẫn được nhận.
- **D2. Tiền mặt tính vào két nào.** Theo lúc khách trả, với ba lựa chọn ở NB03. "Hôm nay" thì tiền vào két hôm nay, doanh thu vẫn ở ngày bán. Áp dụng luôn khi đánh dấu tiền mặt cho đơn cũ chưa nhận tiền. Duyệt mục này là duyệt luôn phần Tiền thu về ngày cũ gửi 22/12 (TT01–TT04, V1, V2, V4), trừ một điểm: app không chọn sẵn "hôm nay" như bản 22/12.
- **D3. Đơn chuyển khoản ghi bù cộng vào quỹ chủ cơ sở ở ngày bán.** Hiện app cộng ở lúc ghi. Nếu tiền đã vào tài khoản trước lần kiểm quỹ gần nhất thì cách hiện nay cộng hai lần. Đánh dấu chuyển khoản muộn cho đơn cũ thì giữ như hiện nay.
- **D4. Kho không trừ lần hai.** Mọi đơn ghi bù đều coi là bán trước lần cân hoặc kiểm kho của ngày đó, app không hỏi giờ bán. Tùng 24/12 17:11: "khỏi cần nhập giờ gì nhé, lệch thì phải chịu thôi". Chấp nhận: chai thật ra bán sau lúc cân thì sổ dư phần đó tới lần cân sau. Sửa luôn cho nút Đổi ngày. Chỉ áp dụng cho đơn ghi từ bản mới, số cũ giữ nguyên.

## Kế hoạch kỹ thuật

- Migration mới (số trống tiếp theo lúc này là 0215, kiểm lại trước khi viết): `orders.paid_on` (ngày tiền mặt vào két, null là như hiện nay), cờ `org_cash_settings.backdate_on` mặc định tắt.
- `fn_post_order`: kiểm quyền và khoảng ngày; ghi dấu trước hoặc sau khi kiểm qua `cash_timing_marks` (0212). `fn_move_orders`: đặt lại giờ bán. Đơn ghi bù nhận ra bằng ngày tạo khác ngày bán; màn hình ghi "Ghi bù", không hiện giờ bán.
- Đọc theo `paid_on`: `_cash_live`, `_cash_calc`, `_cash_after_count`, `_cash_diff_count`, `fn_cash_expected`, `_handover_avail`, `_fund_items`; ở app là `src/lib/till.ts`, `src/lib/dayReport.ts`, `src/lib/ket.ts`.
- Hàm sửa đơn kiểu hủy rồi ghi lại phải chép `paid_on` sang bản mới.
- Màn sửa: `Order.tsx`, `MoveDateSheet.tsx`, `OrderDetail.tsx`, `DayEnd.tsx`, `DayReports.tsx`. Giá, công thức, phần quà đã lấy theo ngày bán sẵn.
- Phải sửa cùng User Stories, Thiết kế DB và `CLAUDE.md`.

## Cách kiểm tra khi code

- `tests/db`: đủ bốn dòng của bảng tác động, có và không có bàn giao; nhân viên chọn ngày cũ bị từ chối; ghi bù không làm đổi gam đã cân; chuyển khoản ghi bù vào quỹ đúng ngày bán.
- Bấm thử trên app chỉ ở Test - Hạ Long, Quầy Hồng Gai. So số két của ba cơ sở thật trước và sau khi chạy migration, phải không đổi.
