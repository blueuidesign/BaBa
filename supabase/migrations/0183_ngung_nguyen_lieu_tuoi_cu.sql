-- 0183 · Ngừng dùng Cà rốt, Cơm dừa tươi, Hạt sen (Tùng 18/12 08:55 "cả những nguyên liệu sau", cách làm như 0182).
-- Chỉ nằm trong công thức món đã ngừng bán (Mầm Sáng Mắt Trong, Mầm Lành Năng Lượng). Bỏ khỏi Nguyên liệu tươi của Kế hoạch giao (plan_fresh).
update public.ingredients set status = 'retired', plan_fresh = false
 where code in ('ca_rot', 'dua', 'hat_sen') and status = 'active';
