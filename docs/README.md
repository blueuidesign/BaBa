# Tài liệu Kho BaBa

Khi các tài liệu mâu thuẫn nhau, ưu tiên theo thứ tự trong bảng dưới: số 1 thắng số 2, số 2 thắng số 3, và cứ thế. Riêng câu hỏi "code hiện đang làm gì" thì xem `Ghi_chu_trien_khai.md`.

| # | Tài liệu | Loại | Dùng để |
| --- | --- | --- | --- |
| 0 | [`bien-ban/`](bien-ban/) và [`../tasks/`](../tasks/) | Quyết định và việc giao | Quyết định mới nhất (thắng mọi tài liệu bên dưới) và task cho phiên design, phiên code |
| 0b | [`Quyet_dinh.md`](Quyet_dinh.md) | Quyết định tổng hợp | Mọi quyết định còn hiệu lực, theo chủ đề, có ngày chốt và quyết định bị thay. Sửa trong cùng PR mỗi khi chốt quyết định mới |
| 0c | [`Loi_da_gap.md`](Loi_da_gap.md) | Bài học | Lỗi Claude đã gặp, vì sao, cách tránh. Đọc trước khi thiết kế, code; ghi thêm mỗi khi có lỗi mới |
| 1 | [`phan-tich/BaBa_User_Stories.md`](phan-tich/BaBa_User_Stories.md) | Phân tích (v1.1) | Bản 1 phải làm gì: 24 story, tiêu chí nghiệm thu, ngoại lệ, phạm vi |
| 2 | [`phan-tich/BaBa_Thiet_ke_DB.md`](phan-tich/BaBa_Thiet_ke_DB.md) | Phân tích (v1.4, 17/11) | Bảng, RLS, hàm, phân quyền ba tầng, rà soát mở rộng; mục 9 ghi mọi thay đổi tới migration 0062 |
| 3 | [`phan-tich/Ghi_chu_trien_khai.md`](phan-tich/Ghi_chu_trien_khai.md) | Phân tích | Code khác thiết kế ở đâu, màn hình ↔ file, việc còn thiếu |
| 4 | [`phan-tich/BaBa_Project_Instructions.md`](phan-tich/BaBa_Project_Instructions.md) | Quy ước | Vai trò, ràng buộc kỹ thuật, giao diện, thương hiệu |
| 5 | [`thiet-ke/man-hinh/`](thiet-ke/man-hinh/) | Thiết kế | Bản sao artifact Design: 224 artboard (`<mã>.dc.html`) và `canvas.json` ghi vị trí, tiêu đề hàng, trạng thái (đã làm / chờ duyệt / cũ). Hàng mới nhất: BC, CN, CC, BK, TM (08/12, chờ duyệt) |
| 6 | [`nguon/BaBa_Dac_ta_phan_mem.md`](nguon/BaBa_Dac_ta_phan_mem.md) | Nguồn (v1.1) | Đặc tả dài hạn 3 giai đoạn; chỉ dùng để chừa chỗ cho tính năng sau. Phụ lục A là dữ liệu danh mục gốc |
| 7 | [`nguon/BaBa_Mo_ta_du_an.md`](nguon/BaBa_Mo_ta_du_an.md) | Nguồn | Câu chuyện thương hiệu, sản phẩm, mô hình kinh doanh |
| 8 | [`nguon/pdf/`](nguon/pdf/) | Nguồn | Giới thiệu thương hiệu, Kế hoạch 2 năm, Ba mô hình đồng hành (35 trang) |
| 9 | [`nguon/design-system/`](nguon/design-system/) | Nguồn | BaBa Design System: token màu, logo, icon, hướng dẫn thương hiệu |
| 10 | [`nguon/anh/`](nguon/anh/) | Nguồn | Logo và card "Bạn có biết" mẫu |

Bản gốc của các tài liệu nguồn và phân tích nằm trong Project "Sữa lành từ BaBa" trên claude.ai. Khi sửa tài liệu ở đây, nhớ cập nhật bản trong Project, và ngược lại.
