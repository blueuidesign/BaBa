-- 0080 · Màn Ghi đơn Tân Phú chỉ hiện tên dạng công thức; Buffet chuyển xuống dòng Mầm Trẻ (Tùng 08/12/2026 08:31)
-- "Tạm thời trên menu chỉ cần hiển thị tên dạng công thức, sau khi chốt được tên chính thức sẽ hiển thị tên chính thức."
-- Màn Ghi đơn hiện short_name, nên chỉ đổi short_name; name giữ tên chính thức để sau này đổi lại cho nhanh.
-- Chữ công thức lấy đúng menu chị Hà chốt 07/12: Mầm Đen (Mè đen + Hạt điều), Mầm Vàng (Bắp + Hạt điều), Mầm Đỏ (Đậu đỏ),
--   Thanh long đỏ - Đậu đỏ - Hạt điều, Bí đỏ - Hạt điều - Óc chó.
-- Mầm Đỏ Hồng Hào (md) và Mầm Sáng Hồng Hào (sh) dùng chung với Phan Văn Hớn, nên tạo bản riêng cho Tân Phú (cùng giá,
--   chép công thức) để Phan Văn Hớn giữ tên cũ. Buffet chỉ có một món dùng chung, nên chuyển dòng áp dụng cho mọi cơ sở.

insert into public.products (org_id, code, name, short_name, line, color, kind, sort_order, status, cost_syrup_ml, has_caffeine, yield_per_jar)
select p.org_id, v.code, p.name, v.short, p.line, p.color, p.kind, p.sort_order, 'active', p.cost_syrup_ml, p.has_caffeine, p.yield_per_jar
  from (values ('tp_md', 'md', 'Đậu đỏ'), ('tp_sh', 'sh', 'Thanh long đỏ - Đậu đỏ - Hạt điều')) v(code, src, short)
  join public.products p on p.code = v.src
on conflict (org_id, code) do nothing;

insert into public.product_prices (price_list_id, product_id, price_vnd, valid_from)
select pp.price_list_id, np.id, pp.price_vnd, date '2026-12-08'
  from (values ('tp_md', 'md'), ('tp_sh', 'sh')) v(code, src)
  join public.products np on np.code = v.code
  join public.products op on op.code = v.src and op.org_id = np.org_id
  join public.product_prices pp on pp.product_id = op.id and pp.valid_to is null
 where not exists (select 1 from public.product_prices x where x.product_id = np.id and x.price_list_id = pp.price_list_id);

insert into public.recipes (product_id, version, valid_from, status)
select p.id, 1, date '2026-12-08', 'approved'
  from public.products p
 where p.code in ('tp_md', 'tp_sh')
   and not exists (select 1 from public.recipes r where r.product_id = p.id);

insert into public.recipe_items (recipe_id, ingredient_id, qty)
select r.id, src.ingredient_id, src.qty
  from (values ('tp_md', 'md'), ('tp_sh', 'sh')) v(new_code, old_code)
  join public.products np on np.code = v.new_code
  join public.recipes r on r.product_id = np.id and r.version = 1 and r.valid_from = date '2026-12-08'
  join public.products op on op.code = v.old_code and op.org_id = np.org_id
  join lateral (select ro.id from public.recipes ro where ro.product_id = op.id and ro.valid_to is null and ro.status = 'approved'
                order by ro.version desc limit 1) orc on true
  join public.recipe_items src on src.recipe_id = orc.id
 where not exists (select 1 from public.recipe_items x where x.recipe_id = r.id and x.ingredient_id = src.ingredient_id);

insert into public.outlet_menu (outlet_id, product_id, enabled, sort_order)
select o.id, p.id, false, p.sort_order
  from public.outlets o join public.products p on p.org_id = o.org_id and p.code in ('tp_md', 'tp_sh')
on conflict (outlet_id, product_id) do nothing;

-- Tên dạng công thức cho các món riêng của Tân Phú (tên chính thức giữ ở name)
update public.products p set short_name = v.short
  from (values ('tp_mden', 'Mè đen + Hạt điều'), ('tp_mv', 'Bắp + Hạt điều'), ('tp_stt', 'Bí đỏ - Hạt điều - Óc chó')) v(code, short)
 where p.code = v.code and p.short_name is distinct from v.short;

-- Buffet xuống dòng Mầm Trẻ (mọi cơ sở)
update public.products set line = 'tre' where is_custom and line <> 'tre';

do $$
declare v_tp uuid; r record;
begin
  select id into v_tp from public.outlets where name = 'Tân Phú' limit 1;
  if v_tp is null then return; end if;
  for r in select p.id, p.name, p.code, v.en, v.so
             from (values ('tp_md', true, 4), ('tp_sh', true, 5), ('md', false, null::int), ('sh', false, null::int)) v(code, en, so)
             join public.products p on p.code = v.code loop
    if r.en is distinct from coalesce((select enabled from public.outlet_menu where outlet_id = v_tp and product_id = r.id), false) then
      insert into public.audit_log (actor_id, table_name, row_id, action, old_row, new_row)
      values (null, 'outlet_menu', v_tp, case when r.en then 'menu_on' else 'menu_off' end, jsonb_build_object('product_id', r.id),
              jsonb_build_object('product_id', r.id, 'enabled', r.en, 'name', r.name, 'reason', '0080: Tân Phú hiện tên dạng công thức'));
    end if;
    insert into public.outlet_menu (outlet_id, product_id, enabled, sort_order) values (v_tp, r.id, r.en, coalesce(r.so, 99))
    on conflict (outlet_id, product_id) do update set enabled = excluded.enabled,
      sort_order = case when excluded.enabled then excluded.sort_order else public.outlet_menu.sort_order end;
  end loop;
end $$;
