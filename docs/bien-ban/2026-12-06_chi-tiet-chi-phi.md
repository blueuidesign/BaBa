# Biên bản 06/12/2026 · Chi tiết chi phí

| # | Nội dung |
| --- | --- |
| 1 | Màn Chi phí, card biểu đồ tròn: nút **Chi tiết** ngang hàng tiêu đề card, mở trang Chi tiết chi phí |
| 2 | Trang Chi tiết: cùng kỳ đang xem; tổng chi; mỗi nhóm một card với tổng nhóm, % trên tổng chi, từng loại với số tiền đầy đủ (vd 2.212.000 đ), số khoản, % của nhóm. Đang xem một nhóm thì mở thẳng tới nhóm đó |
| 3 | Kỳ đang xem ở màn Chi phí được giữ trong phiên, nên quay lại từ Chi tiết vẫn đúng kỳ |

Không đổi DB. Code: `src/pages/ExpenseDetail.tsx`, `src/pages/Expenses.tsx`, route `/chi-phi/chi-tiet`.

## Chi tiết giá vốn và túi đựng (08:34–09:00)

| # | Nội dung |
| --- | --- |
| 4 | Trang **Chi tiết giá vốn** mở từ dòng "Giá vốn hàng đã bán" ở Báo cáo, cùng kỳ; 2 cách xem: theo món, theo nguyên liệu và vật tư. Nguyên liệu có 2 mức giá thì tách theo mức giá, kèm bình quân. Thiết kế GV01–GV04 |
| 5 | Túi đựng tính theo **số túi thật mỗi đơn**, từ **17/11** (không tính bù trước đó), không chia vào từng ly. Báo cáo chung gộp vào "Giá vốn hàng đã bán"; trang chi tiết tách 2 mục "Giá vốn món" và "Túi đựng". Áp dụng mọi kỳ báo cáo |
| 6 | Hàng tặng giữ ở mục Hao hụt (cả túi của đơn tặng) |
| 7 | Đơn giá túi 2 ly giữ 350 đ/cái (Hà 17/11: 70.000 đ/kg, ~200 túi/kg cho cả 2 loại) |
| 8 | Tân Phú: mô hình Takeaway vỉa hè (sửa từ Xe lưu động) |

Phát hiện khi làm: 0061 (17/11) đã cộng 350 đ túi vào bao bì **mỗi phần** chai, cốc có sẵn "Bịch 1 ly". Giá vốn 17/11–06/12 dư so với số túi thật. 0068 bỏ túi khỏi bao bì từ 17/11, tính lại giá vốn đã chụp của dòng đơn từ 17/11 (−350 đ mỗi phần, giá trị cũ lưu `audit_log`), rồi cộng tiền túi theo đơn.

Hệ quả: migration `0068_gia_von_tui_theo_don_chi_tiet.sql`, kiểm thử `t_13_chi_tiet_gia_von.sql` (sửa `t_05`), màn `src/pages/CostDetail.tsx` (`/bao-cao/gia-von`), User Stories F-4, Thiết kế DB.

## Thực đơn từng cơ sở (08:59)

| # | Nội dung |
| --- | --- |
| 9 | Chọn món bán ở từng cơ sở là việc quản lý chung của admin: một danh sách tổng hợp đủ nhất mọi món, cho phép bật, tắt món cho từng cơ sở. Thêm "Chép thực đơn từ" cơ sở khác |

Hệ quả: migration `0069_admin_thuc_don_co_so.sql`, kiểm thử `t_14_thuc_don_co_so.sql`, màn `src/pages/AdminMenu.tsx` (`/quan-tri/thuc-don`), User Stories A-3b.

## Loại chi phí (09:04)

| # | Nội dung |
| --- | --- |
| 10 | "Điện nước, internet" tách thành 2 loại: **Điện nước** và **Internet**. Thêm loại riêng **AI** (vd tài khoản Claude). Áp dụng từ tháng 11: khoản "Tài khoản claude" 18/11 chuyển sang AI |

Hệ quả: migration `0070_tach_dien_nuoc_internet_ai.sql`, kiểm thử `t_15_loai_chi_internet_ai.sql`. Báo cáo lãi ròng tự có dòng Internet, AI.

## Hủy nguyên liệu (14:21)

| # | Nội dung |
| --- | --- |
| 11 | Hủy hạt và hủy nguyên liệu tươi gộp thành một chức năng **Hủy nguyên liệu**: bắt buộc lý do, nhân viên làm được. Làm luôn, không cần thiết kế trước |

Claude chọn (Tùng chưa duyệt chi tiết): danh sách lý do (Héo dập, Thối hỏng, Mốc, Mọt sâu, Ẩm, Quá hạn, Đổ rơi vãi, Khác có ghi chú); nhập theo g, kg hoặc quả; ngày hủy trong 7 ngày; hoàn tác có lý do (nhân viên trong 7 ngày); gồm cả phụ liệu và bán thành phẩm; không gồm bao bì. Chai, ly hủy giữ ở Ghi cuối ngày.

Hệ quả: migration `0071_huy_nguyen_lieu.sql`, kiểm thử `t_16_huy_nguyen_lieu.sql`, màn `src/pages/IngredientWaste.tsx` (`/kho/huy`), User Stories D-6, báo cáo lãi ròng thêm dòng Nguyên liệu hủy.
