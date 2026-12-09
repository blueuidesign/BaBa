-- Admin chọn món cho từng cơ sở (0069): bật, tắt, chép thực đơn; chủ cơ sở và nhân viên không gọi được; món ngừng bán không bật được
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; md uuid := t.product('tp_md'); mv uuid := t.product('tp_mv'); r jsonb;  -- món trên menu chốt (0116)
begin
  perform t.login((f->>'owner')::uuid);
  perform t.throws(format('select fn_admin_set_menu(%L, %L, false)', a, md), 'chủ cơ sở không chọn món được', 'Chỉ admin');
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format('select fn_admin_copy_menu(%L, %L)', b, a), 'nhân viên không chép thực đơn được', 'Chỉ admin');

  perform t.login((f->>'admin')::uuid);
  perform fn_admin_set_menu(a, md, false);
  perform t.eq((select enabled from outlet_menu where outlet_id = a and product_id = md), false, 'admin tắt Mầm Đỏ ở cơ sở A');
  perform t.ok(exists (select 1 from audit_log where table_name = 'outlet_menu' and row_id = a and action = 'menu_off'), 'ghi lịch sử khi tắt');
  perform fn_admin_set_menu(a, md, true);
  perform t.eq((select enabled from outlet_menu where outlet_id = a and product_id = md), true, 'bật lại');

  -- Chép: tắt Mầm Vàng ở A rồi chép A sang B → B cũng tắt Mầm Vàng, các món khác giống A
  perform fn_admin_set_menu(a, mv, false);
  r := fn_admin_copy_menu(b, a);
  perform t.eq((select enabled from outlet_menu where outlet_id = b and product_id = mv), false, 'chép thực đơn: B tắt Mầm Vàng như A');
  perform t.eq((select count(*)::int from outlet_menu x join outlet_menu y on y.product_id = x.product_id and y.outlet_id = b
                 join products p on p.id = x.product_id
                 where x.outlet_id = a and p.status = 'active' and x.enabled is distinct from y.enabled), 0, 'chép xong hai cơ sở giống nhau');
  perform t.throws(format('select fn_admin_copy_menu(%L, %L)', a, a), 'không chép vào chính nó', 'hai cơ sở khác nhau');

  update products set status = 'retired' where id = mv;
  perform t.throws(format('select fn_admin_set_menu(%L, %L, true)', a, mv), 'món ngừng bán không bật được', 'đã ngừng bán');
end $$;
rollback;
