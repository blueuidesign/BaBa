-- 0209 · Gỡ lớp chặn số gam Buffet ở database (0179)
-- Vì sao: Tùng 24/12/2026 09:10 "chưa cần lớp chặn". Trên production 0179 tới 23/12 22:36 mới được chạy, nay gỡ lại.
--   Màn Buffet vẫn chặn như từ 16/12: số nguyên, tối đa 200 g mỗi nguyên liệu.
-- Thay đổi: chỉ bỏ trigger, giữ hàm _check_custom_item_qty để bật lại khi cần. Không đổi dữ liệu.
-- Kiểm thử: tests/db/t_83_buffet_go_so_gam.sql

drop trigger if exists trg_check_custom_item_qty on public.order_line_items;
