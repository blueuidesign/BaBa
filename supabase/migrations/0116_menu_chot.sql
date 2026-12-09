-- 0116 · Menu chốt cho mọi chi nhánh (Tùng 09/12/2026 14:41 gửi ảnh menu, 14:57: "Với menu thì áp dụng menu mới, lấy thứ tự các món theo ảnh
-- tôi mới gửi. Trên app thì hiện tên chính thức, bên dưới có dòng công thức nhỏ ghi nguyên liệu, áp dụng menu mới cho tất cả các chi nhánh.")
-- Tên món và dòng nguyên liệu chép đúng như ảnh menu. Giá và công thức không đổi (đã khớp menu, kiểm 09/12).
-- 10 món của Gò Dầu (mã tp_*) bật ở mọi chi nhánh bán (trừ bếp), theo thứ tự trên menu. Món cũ không có trên menu: ngừng bán (retired) và tắt;
-- không xóa vì đơn cũ còn trỏ tới. Buffet giữ bật, xếp cuối (Tùng chưa trả lời có tắt hay không).

alter table public.products add column if not exists recipe_label text;

with m(code, name, label, ord) as (values
  ('tp_md',       'Mầm Đỏ Hồng Hào',     'Đậu đỏ',                      1),
  ('tp_dau_den',  'Mầm Đen Thanh Mát',   'Đậu đen',                     2),
  ('tp_mden',     'Mầm Đen Khoẻ Mạnh',   'Mè đen · Hạt điều',           3),
  ('tp_mv',       'Mầm Vàng Thơm Ngon',  'Bắp · Hạt điều',              4),
  ('tp_sh',       'Mầm Sáng Hồng Hào',   'Đậu đỏ · Thanh long · Hạt điều', 5),
  ('tp_me_den',   'Mầm Sáng Đen Nhánh',  'Hạt điều · Đậu đen · Mè đen', 6),
  ('tp_gao_lut2', 'Mầm Lành Gạo Lứt',    'Hạt điều · Hạnh nhân · Gạo lứt', 7),
  ('tp_stt',      'Mầm Lành Trí Tuệ',    'Óc chó · Hạt điều · Bí đỏ',   8),
  ('tp_matcha2',  'Mầm Sữa Matcha',      'Đậu phộng · Hạt điều · Matcha', 9),
  ('tp_cacao',    'Mầm Sữa Cacao',       'Đậu phộng · Hạt điều · Cacao', 10)
)
update public.products p set name = m.name, short_name = m.name, recipe_label = m.label, sort_order = m.ord, status = 'active'
from m where p.code = m.code;

-- Món cũ không có trên menu chốt: ngừng bán
update public.products set status = 'retired'
 where code in ('md', 'mv', 'mden', 'sh', 'smt', 'stt', 'lnb', 'lvx', 'lnl', 'tmc', 'tcc', 'dd', 'sme', 'lgl', 'tcb', 'tp_gao_lut', 'tp_matcha')
   and status <> 'retired';

-- Mọi chi nhánh bán (không phải bếp): tắt món cũ, bật 10 món theo thứ tự menu, Buffet cuối
update public.outlet_menu om set enabled = false
  from public.outlets o, public.products p
 where o.id = om.outlet_id and p.id = om.product_id and o.model <> 'KITCHEN'
   and p.code not like 'tp\_%' and p.code <> 'buffet';
update public.outlet_menu om set enabled = false
  from public.outlets o, public.products p
 where o.id = om.outlet_id and p.id = om.product_id and o.model <> 'KITCHEN' and p.code in ('tp_gao_lut', 'tp_matcha');

insert into public.outlet_menu (outlet_id, product_id, enabled, sort_order)
select o.id, p.id, true, p.sort_order
  from public.outlets o join public.products p on p.org_id = o.org_id
 where o.model <> 'KITCHEN' and p.code in ('tp_md', 'tp_dau_den', 'tp_mden', 'tp_mv', 'tp_sh', 'tp_me_den', 'tp_gao_lut2', 'tp_stt', 'tp_matcha2', 'tp_cacao')
on conflict (outlet_id, product_id) do update set enabled = true, sort_order = excluded.sort_order;

update public.outlet_menu om set sort_order = 99
  from public.outlets o, public.products p
 where o.id = om.outlet_id and p.id = om.product_id and o.model <> 'KITCHEN' and p.code = 'buffet';
