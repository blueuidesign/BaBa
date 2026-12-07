-- 0079 · Thực đơn mới Tân Phú theo menu chị Hà chốt 07/12/2026 12:36 (Tùng duyệt 08/12: "Lên app luôn", chỉ Tân Phú)
-- Nguồn: docs/Thong_tin_cung_cap.md (Hà 07/12, Tùng 08/12). Phan Văn Hớn, Quầy Hồng Gai, Test giữ nguyên menu và giá.
-- Vì giá, dòng món, công thức dùng chung cả chuỗi, món nào ở Tân Phú khác cơ sở khác thì tạo món riêng (như 0072):
--   MẦM XANH: Mầm Đen Khỏe Mạnh 17K (mè đen + hạt điều, chưa có số gam) · Đậu đen 15K (món mới, chưa có số gam)
--             Mầm Vàng Thơm Ngon 17K (giữ công thức cũ: bắp Mỹ 100 g, điều 20 g) · Mầm Đỏ Hồng Hào 15K (giữ món md)
--   MẦM SÁNG: Mầm Sáng Hồng Hào 20K (giữ món sh) · Mè đen - Đậu đen - Hạt điều 20K (đổi tên món tp_me_den)
--   MẦM LÀNH: Mầm Sáng Trí Tuệ 25K (bí đỏ, điều, óc chó; chuyển sang dòng Mầm Lành, giữ công thức)
--             Gạo lứt - Hạt điều - Hạnh nhân 25K (món mới thay "Điều, óc chó, gạo lứt"; chưa có số gam)
--   MẦM TRẺ:  Matcha - Hạt điều - Đậu phộng 30K (món mới thay "Matcha óc chó"; chưa có số gam)
--             Cacao - Hạt điều - Đậu phộng 30K (đổi tên món tp_cacao, giữ công thức)
--   Buffet giữ như hiện tại.
-- Tên: món có tên chính thức giữ tên, món chưa có tên đặt theo nguyên liệu (Tùng 08/12).
-- Món chưa có số gam: vẫn bán, chỉ trừ chai, nhãn, túi theo đơn và syrup (Tùng 08/12); thêm công thức khi Tùng gửi số gam.
-- "Điều, óc chó, gạo lứt" và "Matcha óc chó" chỉ dùng ở Tân Phú nên ngừng bán (retired), không xóa.

insert into public.products (org_id, code, name, short_name, line, color, kind, sort_order, status, cost_syrup_ml, has_caffeine, yield_per_jar)
select g.id, v.code, v.name, v.short, v.line, v.color, 'milk_bottle', v.so, 'active', v.ml, v.caf, 6
  from public.orgs g
 cross join (values
   ('tp_mden',     'Mầm Đen Khỏe Mạnh',             'Đen Khỏe Mạnh',                  'xanh', '#2E2E2C', 1, 30, false),
   ('tp_dau_den',  'Đậu đen',                       'Đậu đen',                        'xanh', '#3E3F4A', 2, 30, false),
   ('tp_mv',       'Mầm Vàng Thơm Ngon',            'Vàng Thơm Ngon',                 'xanh', '#F2D27A', 3, 30, false),
   ('tp_stt',      'Mầm Sáng Trí Tuệ',              'Sáng Trí Tuệ',                   'lanh', '#F0B74A', 8, 30, false),
   ('tp_gao_lut2', 'Gạo lứt - Hạt điều - Hạnh nhân', 'Gạo lứt - Hạt điều - Hạnh nhân', 'lanh', '#C9B48A', 9, 40, false),
   ('tp_matcha2',  'Matcha - Hạt điều - Đậu phộng',  'Matcha - Hạt điều - Đậu phộng',  'tre',  '#7FA04F', 12, 40, true)
 ) v(code, name, short, line, color, so, ml, caf)
 where g.code = 'baba'
on conflict (org_id, code) do nothing;

insert into public.product_prices (price_list_id, product_id, price_vnd, valid_from)
select pl.id, p.id, v.price, date '2026-12-08'
  from public.products p join public.price_lists pl on pl.org_id = p.org_id
  join (values ('tp_mden', 17000), ('tp_dau_den', 15000), ('tp_mv', 17000), ('tp_stt', 25000),
               ('tp_gao_lut2', 25000), ('tp_matcha2', 30000)) v(code, price) on v.code = p.code
 where not exists (select 1 from public.product_prices x where x.product_id = p.id and x.price_list_id = pl.id);

-- Mầm Vàng, Mầm Sáng Trí Tuệ của Tân Phú: chép đúng công thức đang dùng (mv: bắp 100, điều 20; stt: bí đỏ 60, điều 20, óc chó 15)
insert into public.recipes (product_id, version, valid_from, status)
select p.id, 1, date '2026-12-08', 'approved'
  from public.products p
 where p.code in ('tp_mv', 'tp_stt')
   and not exists (select 1 from public.recipes r where r.product_id = p.id);

insert into public.recipe_items (recipe_id, ingredient_id, qty)
select r.id, src.ingredient_id, src.qty
  from (values ('tp_mv', 'mv'), ('tp_stt', 'stt')) v(new_code, old_code)
  join public.products np on np.code = v.new_code
  join public.recipes r on r.product_id = np.id and r.version = 1 and r.valid_from = date '2026-12-08'
  join public.products op on op.code = v.old_code and op.org_id = np.org_id
  join lateral (select ro.id from public.recipes ro where ro.product_id = op.id and ro.valid_to is null and ro.status = 'approved'
                order by ro.version desc limit 1) orc on true
  join public.recipe_items src on src.recipe_id = orc.id
 where not exists (select 1 from public.recipe_items x where x.recipe_id = r.id and x.ingredient_id = src.ingredient_id);

-- Đổi tên hai món chỉ Tân Phú dùng, thành phần giữ nguyên
update public.products set name = 'Mè đen - Đậu đen - Hạt điều', short_name = 'Mè đen - Đậu đen - Hạt điều'
 where code = 'tp_me_den' and name <> 'Mè đen - Đậu đen - Hạt điều';
update public.products set name = 'Cacao - Hạt điều - Đậu phộng', short_name = 'Cacao - Hạt điều - Đậu phộng', sort_order = 13
 where code = 'tp_cacao' and name <> 'Cacao - Hạt điều - Đậu phộng';

-- Món mới: tắt ở mọi cơ sở, rồi bật riêng Tân Phú
insert into public.outlet_menu (outlet_id, product_id, enabled, sort_order)
select o.id, p.id, false, p.sort_order
  from public.outlets o join public.products p on p.org_id = o.org_id
   and p.code in ('tp_mden', 'tp_dau_den', 'tp_mv', 'tp_stt', 'tp_gao_lut2', 'tp_matcha2')
on conflict (outlet_id, product_id) do nothing;

-- Hai món cũ chỉ Tân Phú dùng: ngừng bán
update public.products set status = 'retired' where code in ('tp_gao_lut', 'tp_matcha') and status = 'active';

do $$
declare v_tp uuid; r record; v_on boolean; v_so int;
begin
  select id into v_tp from public.outlets where name = 'Tân Phú' limit 1;
  if v_tp is null then return; end if;
  for r in select p.id, p.name, p.code
             from public.products p join public.outlets o on o.org_id = p.org_id and o.id = v_tp loop
    v_so := case r.code when 'tp_mden' then 1 when 'tp_dau_den' then 2 when 'tp_mv' then 3 when 'md' then 4
                        when 'sh' then 5 when 'tp_me_den' then 6 when 'tp_stt' then 7 when 'tp_gao_lut2' then 8
                        when 'tp_matcha2' then 9 when 'tp_cacao' then 10 when 'buffet' then 11 end;
    v_on := v_so is not null;
    if v_on is distinct from coalesce((select enabled from public.outlet_menu where outlet_id = v_tp and product_id = r.id), false) then
      insert into public.audit_log (actor_id, table_name, row_id, action, old_row, new_row)
      values (null, 'outlet_menu', v_tp, case when v_on then 'menu_on' else 'menu_off' end,
              jsonb_build_object('product_id', r.id),
              jsonb_build_object('product_id', r.id, 'enabled', v_on, 'name', r.name, 'reason', '0079: menu Tân Phú chị Hà chốt 07/12'));
    end if;
    if v_on or exists (select 1 from public.outlet_menu where outlet_id = v_tp and product_id = r.id) then
      insert into public.outlet_menu (outlet_id, product_id, enabled, sort_order) values (v_tp, r.id, v_on, coalesce(v_so, 99))
      on conflict (outlet_id, product_id) do update set enabled = excluded.enabled,
        sort_order = case when excluded.enabled then excluded.sort_order else public.outlet_menu.sort_order end;
    end if;
  end loop;
end $$;
