-- 0135: dán tem (chỉ báo cáo, so với số đã bán, hoàn tác có lý do); hộp theo chi nhánh (nhân viên chỉ thấy hộp chi nhánh mình, chủ bếp đặt hộp cho chi nhánh của bếp)
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  k uuid; kowner uuid := t.mk_user('chubep@test.local'); md uuid := t.product('md'); r jsonb; d jsonb; tem0 numeric; bx uuid;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử hộp', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (kowner, k, 'owner', 'active');
  update outlets set kitchen_id = k where id = a;

  -- Dán tem
  perform t.login(st);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
    jsonb_build_object('product_id', md, 'qty', 3), jsonb_build_object('product_id', md, 'qty', 2, 'container', 'coc'))));
  tem0 := t.stock(a, 'nhan');
  perform t.throws(format('select fn_post_label(%L)', jsonb_build_object('outlet_id', a, 'cups', 0, 'bottles', 0)), 'không có số thì không ghi', 'Chưa có số');
  perform t.throws(format('select fn_post_label(%L)', jsonb_build_object('outlet_id', a, 'cups', -1, 'bottles', 2)), 'số âm bị từ chối', 'âm');
  r := fn_post_label(jsonb_build_object('outlet_id', a, 'client_id', '11111111-1111-1111-1111-111111111111', 'cups', 4, 'bottles', 10));
  perform t.eq((fn_post_label(jsonb_build_object('outlet_id', a, 'client_id', '11111111-1111-1111-1111-111111111111', 'cups', 4, 'bottles', 10))->>'id'), r->>'id', 'gửi lại cùng client_id không ghi trùng');
  perform fn_post_label(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cups', 1, 'bottles', 0));
  perform t.eq(t.stock(a, 'nhan'), tem0, 'dán tem không trừ kho');
  d := fn_label_day(a);
  perform t.eq((d->>'cups')::int, 5, 'tổng ly đã dán');
  perform t.eq((d->>'bottles')::int, 10, 'tổng chai đã dán');
  perform t.eq((d->>'sold_cups')::int, 2, 'đã bán 2 ly');
  perform t.eq((d->>'sold_bottles')::int, 3, 'đã bán 3 chai');
  perform t.throws(format('select fn_reverse_label(%L, %L)', r->>'id', ' '), 'hoàn tác phải có lý do', 'lý do');
  perform fn_reverse_label((r->>'id')::uuid, 'gõ nhầm');
  d := fn_label_day(a);
  perform t.eq((d->>'cups')::int, 1, 'hoàn tác thì bớt khỏi tổng');
  perform t.eq((d->>'bottles')::int, 0, 'hoàn tác chai');
  perform t.throws(format('select fn_reverse_label(%L, %L)', r->>'id', 'lần nữa'), 'không hoàn tác hai lần', 'đã hoàn tác');
  perform t.throws(format('select fn_post_label(%L)', jsonb_build_object('outlet_id', b, 'cups', 1)), 'cơ sở khác thì không ghi được', 'quyền');
  perform t.logout();

  -- Hộp: chủ bếp đặt hộp cho chi nhánh A; nhân viên A thấy; chi nhánh B không thấy
  perform t.login(kowner);
  r := fn_save_box(jsonb_build_object('outlet_id', k, 'box_outlet', a, 'name', 'Hộp kiểm thử', 'tare_g', '37,2'));
  bx := (r->>'id')::uuid;
  perform t.eq((select tare_g from org_boxes where id = bx), 37.2::numeric, 'chủ bếp thêm hộp cho chi nhánh của bếp');
  perform t.throws(format('select fn_save_box(%L)', jsonb_build_object('outlet_id', k, 'box_outlet', b, 'name', 'Hộp lạ', 'tare_g', 10)), 'chi nhánh không thuộc bếp thì không đặt được', 'Chỉ admin');
  perform t.logout();
  perform t.login(st);
  perform t.ok(_can_see_box(a), 'nhân viên chi nhánh thấy hộp của mình (điều kiện RLS)');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_org_settings(a)->'boxes') e where (e->>'id')::uuid = bx and (e->>'outlet_id')::uuid = a), 'Thiết lập trả hộp kèm chi nhánh');
  perform t.throws(format('select fn_save_box(%L)', jsonb_build_object('outlet_id', a, 'box_outlet', a, 'name', 'Hộp nv', 'tare_g', 10)), 'nhân viên không sửa hộp', 'Chỉ admin');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (t.mk_user('nvb@test.local'), b, 'staff', 'active');
  perform t.login((select id from profiles where email = 'nvb@test.local'));
  perform t.ok(not _can_see_box(a), 'nhân viên chi nhánh khác không thấy hộp (điều kiện RLS; kiểm thử chạy quyền superuser nên không đọc thẳng bảng)');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_org_settings(b)->'boxes') e where (e->>'id')::uuid = bx), 'Thiết lập chi nhánh khác không có hộp này');
  perform t.logout();
  -- Chủ chi nhánh sửa hộp: hộp cũ thành ngừng dùng, hộp mới giữ chi nhánh
  perform t.login(ow);
  r := fn_save_box(jsonb_build_object('outlet_id', a, 'id', bx, 'name', 'Hộp kiểm thử', 'tare_g', 38));
  perform t.eq((select status from org_boxes where id = bx), 'retired', 'sửa thì hộp cũ ngừng dùng');
  perform t.eq((select outlet_id from org_boxes where id = (r->>'id')::uuid), a, 'hộp mới giữ chi nhánh');
end $$;
rollback;
