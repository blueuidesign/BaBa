-- 0073 · Công thức 4 món mới của Tân Phú và bật lại Mầm Sáng Hồng Hào ở Tân Phú (Hà gửi, Tùng duyệt 06/12/2026)
-- Hà ghi số cho 5 ly; chia 5 ra công thức 1 ly (đã đối chiếu: 3 món cũ Mầm Đỏ, Mầm Đen, Sáng Trí Tuệ khớp đúng khi chia 5).
--   Mè đen, điều, đậu đen: điều 75 · đậu đen 75 · mè đen 50 · đường 150 ml  → 15 · 15 · 10 g, 30 ml
--   Điều, óc chó, gạo lứt: điều 65 · óc chó 50 · gạo lứt 75 · đường 200 ml → 13 · 10 · 15 g, 40 ml
--   Matcha óc chó:         điều 75 · óc chó 60 · matcha 15 g · đường 200 ml → 15 · 12 · 3 g, 40 ml
--   Cacao đậu phộng:       đậu phộng 100 · điều 60 · cacao 25 · đường 200 ml → 20 · 12 · 5 g, 40 ml
-- Đậu đen dùng nguyên liệu "Đậu đen" (u_f07d2f0a, đang nhập hàng).
-- "Điều, óc chó, gạo lứt" đổi lượng syrup 30 → 40 ml (0072 đặt tạm; món chưa bán đơn nào).
-- Mầm Sáng Hồng Hào (sh): công thức hiện hành (14/11) đã đúng số Hà gửi (thanh long 60, đậu đỏ 50, điều 20, 30 ml), chỉ bật lại ở Tân Phú.
-- Công thức áp dụng từ 06/12 (món mới chưa có đơn). Mầm Vàng giữ công thức cũ.

update public.products set cost_syrup_ml = 40
 where code = 'tp_gao_lut' and cost_syrup_ml <> 40
   and not exists (select 1 from public.order_lines l where l.product_id = products.id);

insert into public.recipes (product_id, version, valid_from, status)
select p.id, 1, date '2026-12-06', 'approved'
  from public.products p
 where p.code in ('tp_me_den', 'tp_gao_lut', 'tp_matcha', 'tp_cacao')
   and not exists (select 1 from public.recipes r where r.product_id = p.id);

insert into public.recipe_items (recipe_id, ingredient_id, qty)
select r.id, i.id, v.qty
  from (values ('tp_me_den', 'dieu', 15), ('tp_me_den', 'u_f07d2f0a', 15), ('tp_me_den', 'me', 10),
               ('tp_gao_lut', 'dieu', 13), ('tp_gao_lut', 'oc_cho', 10), ('tp_gao_lut', 'gao_lut', 15),
               ('tp_matcha', 'dieu', 15), ('tp_matcha', 'oc_cho', 12), ('tp_matcha', 'matcha', 3),
               ('tp_cacao', 'dau_phong', 20), ('tp_cacao', 'dieu', 12), ('tp_cacao', 'cacao', 5)) v(pcode, icode, qty)
  join public.products p on p.code = v.pcode
  join public.recipes r on r.product_id = p.id and r.version = 1 and r.valid_from = date '2026-12-06'
  join public.ingredients i on i.org_id = p.org_id and i.code = v.icode
 where not exists (select 1 from public.recipe_items x where x.recipe_id = r.id and x.ingredient_id = i.id);

do $$
declare v_tp uuid; v_p record;
begin
  select id into v_tp from public.outlets where name = 'Tân Phú' limit 1;
  select id, name, sort_order into v_p from public.products where code = 'sh' and status = 'active';
  if v_tp is null or v_p.id is null then return; end if;
  if coalesce((select enabled from public.outlet_menu where outlet_id = v_tp and product_id = v_p.id), false) then return; end if;
  insert into public.outlet_menu (outlet_id, product_id, enabled, sort_order) values (v_tp, v_p.id, true, v_p.sort_order)
  on conflict (outlet_id, product_id) do update set enabled = true;
  insert into public.audit_log (actor_id, table_name, row_id, action, old_row, new_row)
  values (null, 'outlet_menu', v_tp, 'menu_on', jsonb_build_object('product_id', v_p.id),
          jsonb_build_object('product_id', v_p.id, 'enabled', true, 'name', v_p.name, 'reason', '0073: Hà bán lại Mầm Sáng Hồng Hào ở Tân Phú'));
end $$;
