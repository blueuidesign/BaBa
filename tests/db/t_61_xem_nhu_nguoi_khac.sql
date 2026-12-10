-- 0139: chỉ người trong view_as_admins xem như người khác được; admin khác không được; mỗi lần xem ghi nhật ký
begin;
do $$
declare f jsonb := t.fixture(); ad uuid := (f->>'admin')::uuid; st uuid := (f->>'staff')::uuid; ad2 uuid := t.mk_user('admin2@test.vn'); c jsonb;
begin
  -- Admin thứ hai (như troon.org): là admin chuỗi nhưng không nằm trong view_as_admins
  insert into org_memberships (user_id, org_id, role, status) values (ad2, (f->>'org')::uuid, 'admin', 'active');
  perform t.login(ad2);
  perform t.ok(not fn_can_view_as(), 'admin khác không xem như người khác được');
  perform t.throws(format('select fn_view_as_context(%L)', st), 'admin khác bị chặn', 'Chỉ tài khoản');
  perform t.logout();
  -- mr.tungvx@gmail.com được 0139 cho phép sẵn
  perform t.login(ad);
  perform t.ok(fn_can_view_as(), 'người được cho phép');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_view_as_users()) x where (x->>'id')::uuid = st), 'danh sách có nhân viên');
  c := fn_view_as_context(st);
  perform t.eq(c->'memberships'->0->>'role', 'staff', 'lấy đúng vai trò của nhân viên');
  perform t.eq((select count(*) from view_as_logs where viewer_id = ad and target_id = st)::int, 1, 'ghi nhật ký');
  perform t.logout();
  perform t.login(st);
  perform t.throws(format('select fn_view_as_context(%L)', ad), 'nhân viên bị chặn', 'Chỉ tài khoản');
  perform t.logout();
end $$;
rollback;
