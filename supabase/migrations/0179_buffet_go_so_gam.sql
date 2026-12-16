-- 0179 · Buffet: gõ trực tiếp số gam
-- Vì sao: Tùng 16/12/2026 10:27 muốn nhân viên gõ thẳng số gam bên cạnh nút ±5 g; 10:48 duyệt G1–G6
--   (số nguyên gam, 0 hoặc trống là bỏ nguyên liệu, tối đa 200 g mỗi nguyên liệu, giá không đổi theo gam,
--   máy chủ kiểm lại để app cũ cũng không lưu được số sai).
-- Thay đổi: trigger kiểm từng dòng order_line_items lúc thêm (fn_post_order, sửa đơn, fn_move_orders đều đi qua đây):
--   số gam phải là số nguyên từ 1 tới 200. Dữ liệu cũ (tối đa 50 g, toàn số nguyên, tra 16/12) không bị ảnh hưởng.
-- Tương thích ngược: chỉ thêm trigger, không đổi cột, không đổi hàm.
-- Kiểm thử: tests/db/t_83_buffet_go_so_gam.sql

create or replace function public._check_custom_item_qty() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.qty <> trunc(new.qty) then
    raise exception 'Số gam Buffet phải là số nguyên (đang là %). Sửa lại số gam rồi lưu.', new.qty using errcode = 'P0001';
  end if;
  if new.qty > 200 then
    raise exception 'Mỗi nguyên liệu Buffet tối đa 200 g (đang là % g). Sửa lại số gam rồi lưu.', new.qty using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public._check_custom_item_qty() from public, anon, authenticated;

drop trigger if exists trg_check_custom_item_qty on public.order_line_items;
create trigger trg_check_custom_item_qty before insert or update on public.order_line_items
  for each row execute function public._check_custom_item_qty();
