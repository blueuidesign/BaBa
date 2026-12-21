-- 0182 · Ngừng dùng 5 nguyên liệu không còn dùng (Tùng 18/12 08:54, duyệt 08:55): Bột lá dứa, Cà phê rang xay, Đường phèn, Sốt Manine, Cốt cold brew.
-- Không xóa (sổ cũ còn trỏ tới); số test ở Bếp test giữ nguyên. Bật lại: update ingredients set status = 'active' where code in (...).
update public.ingredients set status = 'retired'
 where code in ('la_dua', 'caphe', 'phen', 'sot_manine', 'cot') and status = 'active';
