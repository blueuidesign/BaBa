# Biên bản 06/12/2026 · Chi tiết chi phí

| # | Nội dung |
| --- | --- |
| 1 | Màn Chi phí, card biểu đồ tròn: nút **Chi tiết** ngang hàng tiêu đề card, mở trang Chi tiết chi phí |
| 2 | Trang Chi tiết: cùng kỳ đang xem; tổng chi; mỗi nhóm một card với tổng nhóm, % trên tổng chi, từng loại với số tiền đầy đủ (vd 2.212.000 đ), số khoản, % của nhóm. Đang xem một nhóm thì mở thẳng tới nhóm đó |
| 3 | Kỳ đang xem ở màn Chi phí được giữ trong phiên, nên quay lại từ Chi tiết vẫn đúng kỳ |

Không đổi DB. Code: `src/pages/ExpenseDetail.tsx`, `src/pages/Expenses.tsx`, route `/chi-phi/chi-tiet`.

## Thực đơn từng cơ sở (08:59)

| # | Nội dung |
| --- | --- |
| 9 | Chọn món bán ở từng cơ sở là việc quản lý chung của admin: một danh sách tổng hợp đủ nhất mọi món, cho phép bật, tắt món cho từng cơ sở. Thêm "Chép thực đơn từ" cơ sở khác |

Hệ quả: migration `0069_admin_thuc_don_co_so.sql`, kiểm thử `t_14_thuc_don_co_so.sql`, màn `src/pages/AdminMenu.tsx` (`/quan-tri/thuc-don`), User Stories A-3b.
