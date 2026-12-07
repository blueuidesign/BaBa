-- Gộp nguyên liệu trùng (0075): tên Bột Matcha; tồn đã chuyển; mục cũ retired
begin;
do $$
begin
  perform t.eq((select name from ingredients where code = 'matcha'), 'Bột Matcha', 'đổi tên thành Bột Matcha');
  perform t.eq((select count(*)::int from ingredients where code in ('u_2f9ad74a', 'u_1fa70969') and status <> 'retired'), 0, 'mục trùng đã ngừng dùng');
  perform t.eq((select coalesce(sum(m.qty_delta), 0) from stock_movements m join ingredients i on i.id = m.ingredient_id where i.code in ('u_2f9ad74a', 'u_1fa70969')), 0::numeric, 'mục cũ không còn tồn');
end $$;
rollback;
