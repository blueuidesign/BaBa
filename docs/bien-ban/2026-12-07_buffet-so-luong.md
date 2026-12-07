# Biên bản 07/12/2026 · Buffet chọn số lượng chai

| # | Nội dung |
| --- | --- |
| 1 | Bảng Buffet có ô **số chai** (− số +) để khách mua nhiều chai giống hệt nhau chỉ chọn nguyên liệu một lần |
| 2 | Ô số chai thiết kế gọn: nằm cùng hàng Chai / Cốc giấy, không thêm hàng mới; dưới số ghi "chai" hoặc "cốc" |
| 3 | Bỏ nút "Thêm chai Buffet khác". Muốn chai khác nguyên liệu: Thêm vào đơn rồi chạm ô Buffet ở màn Bán lần nữa |
| 4 | Màn Bán hiện một dòng "3 × Buffet", số gam ghi "mỗi chai"; chạm để sửa cả dòng và số chai. Nút − trên lưới bớt 1 chai ở dòng Buffet thêm sau cùng |

Thiết kế: `docs/thiet-ke/man-hinh/BF06-BF08.png` (Tùng duyệt 07/12). Không đổi DB: `fn_post_order` đã nhận dòng Buffet số lượng lớn hơn 1 (nguyên liệu lưu cho 1 phần). Code: `src/components/BuffetSheet.tsx`, `src/pages/Order.tsx`, `OrderEdit.tsx`, `OrderDetail.tsx`. Kiểm thử `tests/db/t_17_buffet_so_luong.sql`. User Stories B-5.
