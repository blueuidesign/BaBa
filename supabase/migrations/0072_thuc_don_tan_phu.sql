-- 0072 · Thực đơn riêng cho Tân Phú (Tùng 06/12/2026, theo ảnh so sánh menu Hà ghi đã đánh dấu)
-- Chỉ áp dụng cho cơ sở Tân Phú; Phan Văn Hớn và cơ sở khác giữ nguyên.
--   Bỏ ở Tân Phú: Mầm Sáng Hồng Hào (gạch chéo), Mầm Sáng Mắt Trong, Mầm Lành Nhẹ Bụng, Vững Xương, Năng Lượng,
--                 Đậu đỏ óc chó điều (không có trong danh sách của Hà), Matcha, Cacao (thay bằng món công thức mới).
--   Giữ ở Tân Phú: Mầm Đỏ Hồng Hào, Mầm Đen Khỏe Mạnh, Mầm Vàng Thơm Ngon, Mầm Sáng Trí Tuệ (điều, bí đỏ, óc chó), Buffet.
--   Món mới (chỉ bật ở Tân Phú, tắt ở cơ sở khác):
--     Mè đen, điều, đậu đen (Mầm Sáng, 20k) · Điều, óc chó, gạo lứt (Mầm Lành, 25k)
--     Matcha óc chó (Mầm Trẻ, 30k) · Cacao đậu phộng (Mầm Trẻ, 30k): Matcha, Cacao cũ có thêm hạt; tạo món mới để món cũ của
--     Phan Văn Hớn giữ nguyên công thức.
--   Công thức 4 món mới: chờ Hà gửi số gam. Chưa có công thức thì vẫn bán được, giá vốn tính 0 đ và không trừ nguyên liệu.
-- Không có cơ sở tên "Tân Phú" (database kiểm thử) thì chỉ thêm món, không đổi thực đơn.

insert into public.products (org_id, code, name, short_name, line, color, kind, sort_order, status, cost_syrup_ml)
select g.id, v.code, v.name, v.short, v.line, v.color, 'milk_bottle', v.so, 'active', v.ml
  from public.orgs g
 cross join (values
   ('tp_me_den', 'Mè đen, điều, đậu đen', 'Mè đen, điều, đậu đen', 'sang', '#4A4A48', 6, 30),
   ('tp_gao_lut', 'Điều, óc chó, gạo lứt', 'Điều, óc chó, gạo lứt', 'lanh', '#C9B48A', 11, 30),
   ('tp_matcha', 'Matcha óc chó', 'Matcha óc chó', 'tre', '#7FA04F', 12, 40),
   ('tp_cacao', 'Cacao đậu phộng', 'Cacao đậu phộng', 'tre', '#5A3A2A', 13, 40)
 ) v(code, name, short, line, color, so, ml)
 where g.code = 'baba'
on conflict (org_id, code) do nothing;

insert into public.product_prices (price_list_id, product_id, price_vnd, valid_from)
select pl.id, p.id, v.price, date '2026-12-06'
  from public.products p join public.price_lists pl on pl.org_id = p.org_id
  join (values ('tp_me_den', 20000), ('tp_gao_lut', 25000), ('tp_matcha', 30000), ('tp_cacao', 30000)) v(code, price) on v.code = p.code
 where not exists (select 1 from public.product_prices x where x.product_id = p.id and x.price_list_id = pl.id);

-- Món mới: tắt ở mọi cơ sở, rồi bật riêng Tân Phú
insert into public.outlet_menu (outlet_id, product_id, enabled, sort_order)
select o.id, p.id, false, p.sort_order
  from public.outlets o join public.products p on p.org_id = o.org_id and p.code in ('tp_me_den', 'tp_gao_lut', 'tp_matcha', 'tp_cacao')
on conflict (outlet_id, product_id) do nothing;

do $$
declare v_tp uuid; r record;
begin
  select id into v_tp from public.outlets where name = 'Tân Phú' limit 1;
  if v_tp is null then return; end if;
  for r in select p.id, p.name, p.code, p.sort_order,
                  p.code in ('md', 'mden', 'mv', 'stt', 'buffet', 'tp_me_den', 'tp_gao_lut', 'tp_matcha', 'tp_cacao') as en
             from public.products p join public.outlets o on o.org_id = p.org_id and o.id = v_tp
            where p.status = 'active' loop
    if r.en is distinct from coalesce((select enabled from public.outlet_menu where outlet_id = v_tp and product_id = r.id), false) then
      insert into public.outlet_menu (outlet_id, product_id, enabled, sort_order) values (v_tp, r.id, r.en, r.sort_order)
      on conflict (outlet_id, product_id) do update set enabled = excluded.enabled;
      insert into public.audit_log (actor_id, table_name, row_id, action, old_row, new_row)
      values (null, 'outlet_menu', v_tp, case when r.en then 'menu_on' else 'menu_off' end,
              jsonb_build_object('product_id', r.id), jsonb_build_object('product_id', r.id, 'enabled', r.en, 'name', r.name, 'reason', '0072: thực đơn Tân Phú theo menu Hà 06/12'));
    end if;
  end loop;
end $$;
