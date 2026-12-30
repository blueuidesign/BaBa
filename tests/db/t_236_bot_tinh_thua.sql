-- 0236: bớt tính thừa ở database. Quyền xem và số liệu phải y như trước; quyền phải kiểm một lần mỗi lượt đọc, không theo từng dòng.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; s_off uuid; adm uuid := '2e8b7277-123f-4b66-8475-eb01a5266e0d';
  u record; r record; v_seen text := ''; n int; ing uuid; cooked uuid; c uuid; x int := 0;
begin
  -- Người đã bị ngừng quyền ở cơ sở A
  s_off := t.mk_user('ngung236@test.vn');
  insert into memberships (user_id, outlet_id, role, status) values (s_off, a, 'staff', 'removed');

  -- Danh sách cơ sở bằng đúng hai hàm kiểm quyền, với mọi loại người dùng và người chưa đăng nhập
  for u in select * from (values ('admin', adm), ('chủ', (f->>'owner')::uuid), ('nhân viên', (f->>'staff')::uuid), ('người ngoài', (f->>'other')::uuid), ('đã ngừng', s_off), ('chưa đăng nhập', null)) v(ten, id) loop
    if u.id is null then perform t.logout(); else perform t.login(u.id); end if;
    perform t.eq((select count(*)::int from outlets o where public.can_access_outlet(o.id) is distinct from (o.id in (select public.my_access_outlets()))), 0, 'được xem: ' || u.ten);
    perform t.eq((select count(*)::int from outlets o where public.can_manage_outlet(o.id) is distinct from (o.id in (select public.my_manage_outlets()))), 0, 'được quản lý: ' || u.ten);
    v_seen := v_seen || (select count(*) from public.my_access_outlets() m where m in (a, b)) || (select count(*) from public.my_manage_outlets() m where m in (a, b)) || ' ';
  end loop;
  perform t.eq(split_part(v_seen, ' ', 1), '22', 'admin thấy cả hai');
  perform t.eq(split_part(v_seen, ' ', 4) || split_part(v_seen, ' ', 5) || split_part(v_seen, ' ', 6), '000000', 'người ngoài, người đã ngừng, chưa đăng nhập không thấy gì');

  -- Bảng nhiều dòng: chính sách đọc không được gọi hàm kiểm quyền theo từng dòng
  for r in select tablename, qual from pg_policies where schemaname = 'public' and tablename in ('stock_movements', 'orders', 'order_lines', 'notifications') and cmd = 'SELECT' loop
    n := coalesce(n, 0) + 1;
    perform t.ok(r.qual !~ 'can_(access|manage)_outlet' and r.qual ~ 'SELECT my_access_outlets', 'kiểm quyền một lần ở ' || r.tablename);
  end loop;
  perform t.eq(n, 4, 'đủ bốn bảng');

  -- Vật tư đã đếm thật: cùng kết quả với _was_counted cho mọi mặt hàng, qua các kiểu phiếu, đếm hàng đã nấu tính cho hàng gốc
  perform t.login((f->>'owner')::uuid);
  select id into ing from ingredients where code = 'tui';
  select i.id into cooked from ingredients i where i.cooked_of is not null order by i.id limit 1;
  for r in select * from (values ('reset', false, 5), ('count', false, 4), ('reset', false, 3), ('reset', true, 2)) v(kind, guided, ago) loop
    insert into stock_counts (outlet_id, business_date, reason, kind, guided, counted_at) values (a, public.vn_today() - r.ago, 'thử', r.kind, r.guided, now() - make_interval(days => r.ago)) returning id into c;
    insert into stock_count_lines (stock_count_id, ingredient_id, qty_book, qty_actual) select c, i, 0, 0 from unnest(array[ing, cooked]) i where i is not null;
    perform t.eq((select count(*)::int from ingredients i where public._was_counted(a, i.id) is distinct from (i.id in (select public._counted_items(a)))), 0, 'đã đếm: khớp từng mặt hàng sau phiếu ' || r.kind);
    perform t.eq(ing in (select public._counted_items(a)), r.kind = 'count' or r.guided, 'đã đếm: túi sau phiếu ' || r.kind);
    perform t.eq((fn_stock_overview(a)->'counted') ? ing::text, r.kind = 'count' or r.guided, 'màn Tồn kho nhận đúng');
  end loop;
  perform t.eq((select count(*)::int from public._counted_items(b)), 0, 'cơ sở khác không bị tính lây');
end $$;

-- Đọc thật bằng vai authenticated: mỗi người chỉ thấy dòng của cơ sở mình
do $$
declare f jsonb; a uuid; b uuid; o_a uuid; o_b uuid; u record; got text;
begin
  select jsonb_build_object('a', (select id from outlets where id in (select outlet_id from memberships m join profiles p on p.id = m.user_id where p.email = 'ngung236@test.vn'))) into f;
  a := (f->>'a')::uuid;
  perform t.login('2e8b7277-123f-4b66-8475-eb01a5266e0d');
  select id into b from outlets where id <> a and org_id = (select org_id from outlets where id = a) and id not in (select outlet_id from orders) order by created_at desc limit 1;
  o_a := (fn_post_order(jsonb_build_object('outlet_id', a, 'lines', jsonb_build_array(jsonb_build_object('product_id', t.product('md'), 'qty', 1))))->>'id')::uuid;
  o_b := (fn_post_order(jsonb_build_object('outlet_id', b, 'lines', jsonb_build_array(jsonb_build_object('product_id', t.product('md'), 'qty', 1))))->>'id')::uuid;
  for u in select p.id, p.email from profiles p where p.id = '2e8b7277-123f-4b66-8475-eb01a5266e0d' or exists (select 1 from memberships m where m.user_id = p.id and m.outlet_id in (a, b)) or p.email = 'ngung236@test.vn' loop
    perform t.login(u.id);
    declare w_a int := public.can_access_outlet(a)::int; w_b int := public.can_access_outlet(b)::int; begin
      set local role authenticated;
      select (select count(*) from orders where id = o_a) || ':' || (select count(*) from orders where id = o_b) || ':' ||
             (select count(*) from order_lines where order_id = o_a) || ':' || (select count(*) from order_lines where order_id = o_b) || ':' ||
             (select least(count(*), 1) from stock_movements where ref_id = o_a) || ':' || (select least(count(*), 1) from stock_movements where ref_id = o_b) into got;
      reset role;
      perform t.eq(got, concat_ws(':', w_a, w_b, w_a, w_b, w_a, w_b), 'dòng thấy được của ' || u.email);
    end;
  end loop;
end $$;
rollback;
