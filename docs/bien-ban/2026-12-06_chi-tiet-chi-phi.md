# Biên bản 06/12/2026 · Chi tiết chi phí

| # | Nội dung |
| --- | --- |
| 1 | Màn Chi phí, card biểu đồ tròn: nút **Chi tiết** ngang hàng tiêu đề card, mở trang Chi tiết chi phí |
| 2 | Trang Chi tiết: cùng kỳ đang xem; tổng chi; mỗi nhóm một card với tổng nhóm, % trên tổng chi, từng loại với số tiền đầy đủ (vd 2.212.000 đ), số khoản, % của nhóm. Đang xem một nhóm thì mở thẳng tới nhóm đó |
| 3 | Kỳ đang xem ở màn Chi phí được giữ trong phiên, nên quay lại từ Chi tiết vẫn đúng kỳ |

Không đổi DB. Code: `src/pages/ExpenseDetail.tsx`, `src/pages/Expenses.tsx`, route `/chi-phi/chi-tiet`.

## Hủy nguyên liệu (14:21)

| # | Nội dung |
| --- | --- |
| 11 | Hủy hạt và hủy nguyên liệu tươi gộp thành một chức năng **Hủy nguyên liệu**: bắt buộc lý do, nhân viên làm được. Làm luôn, không cần thiết kế trước |

Claude chọn (Tùng chưa duyệt chi tiết): danh sách lý do (Héo dập, Thối hỏng, Mốc, Mọt sâu, Ẩm, Quá hạn, Đổ rơi vãi, Khác có ghi chú); nhập theo g, kg hoặc quả; ngày hủy trong 7 ngày; hoàn tác có lý do (nhân viên trong 7 ngày); gồm cả phụ liệu và bán thành phẩm; không gồm bao bì. Chai, ly hủy giữ ở Ghi cuối ngày.

Hệ quả: migration `0071_huy_nguyen_lieu.sql`, kiểm thử `t_16_huy_nguyen_lieu.sql`, màn `src/pages/IngredientWaste.tsx` (`/kho/huy`), User Stories D-6, báo cáo lãi ròng thêm dòng Nguyên liệu hủy.
