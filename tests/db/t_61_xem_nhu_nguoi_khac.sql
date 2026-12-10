-- 0139: chỉ người trong view_as_admins xem như người khác được; admin khác không được; mỗi lần xem ghi nhật ký
begin;
do $$
declare f jsonb := t.fixture(); ad uuid := (f->>'admin')::uuid; st uuid := (f->>'staff')::uuid; c jsonb;
begin
  perform t.login(ad);
  perform t.ok(not fn_can_view_as(), 'admin chưa được cho phép thì không xem như người khác');
  perform t.throws(format('select fn_view_as_context(%L)', st), 'admin khác bị chặn', 'Chỉ tài khoản');
  perform t.logout();
  insert into view_as_admins (user_id) values (ad);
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
