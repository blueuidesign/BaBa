# Biên bản 07/12/2026 · Hàng hỏng trong Ghi cuối ngày

| # | Nội dung |
| --- | --- |
| 1 | Ghi cuối ngày thêm bước 4 **Hàng hỏng**, ngay trước Xác nhận. Ghi cuối ngày thành 5 bước. Xác nhận chỉ để xem lại (Tùng: "xác nhận đơn thuần là xác nhận") |
| 2 | Hàng hỏng gồm vật tư hỏng khi chưa đựng sữa (quan trọng nhất là chai, ly) và nguyên liệu hỏng (tươi ở trên, hạt, bột) |
| 3 | Mỗi dòng một lý do. Không có hàng hỏng thì một chạm "Không có hàng hỏng · Tiếp" |
| 4 | Dòng đang chọn không viền xanh, để tự nhiên như các dòng khác |
| 5 | Mục 1 đổi tên "Chai hủy (có sữa)" để khỏi nhầm với vật tư hỏng |
| 6 | Hàng hỏng lưu cùng bản cuối ngày; sửa, hoàn tác cuối ngày thì sửa, hoàn tác cả hàng hỏng. Tiền vào mục Hao hụt |

Thiết kế: `docs/thiet-ke/man-hinh/Z12-Z14.png` (Tùng chốt 07/12). Migration `0074_hang_hong_cuoi_ngay.sql`. Code: `src/components/DamageStep.tsx`, `src/pages/DayEnd.tsx`, `IngredientWaste.tsx`, `Revenue.tsx`. Kiểm thử `tests/db/t_18_hang_hong_cuoi_ngay.sql`. User Stories E-0.

## Ghi lại để làm sau (tin nhắn của Hà, 07/12)
- Chia % lợi nhuận cho cổ đông cuối tháng 12.
- Tách Bếp chính: kho bếp nhập toàn bộ chi mua; chi nhánh chỉ tính giá vốn theo chai bán; báo cáo kho đầu ca, tồn cuối ca theo chi nhánh. Tùng trao đổi sau.
- Chấm công nhân viên, bảng công tháng cho chủ cơ sở.
