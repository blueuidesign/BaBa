-- 0087: có cơ sở Bếp chính 01 loại KITCHEN, menu trống, admin thấy được
begin;
do $$
declare f jsonb := t.fixture(); k uuid;
begin
  select id into k from outlets where name = 'Bếp chính 01' and org_id = (f->>'org')::uuid;
  perform t.ok(k is not null, 'có Bếp chính 01 trong tổ chức');
  perform t.eq((select model from outlets where id = k), 'KITCHEN', 'loại cơ sở là KITCHEN');
  perform t.eq((select count(*)::int from outlet_menu where outlet_id = k and enabled), 0, 'bếp không bật món nào');
  perform t.login((f->>'admin')::uuid);
  perform t.ok(public.can_manage_outlet(k), 'admin quản lý được bếp');
  perform t.login((f->>'staff')::uuid);
  perform t.ok(not public.can_access_outlet(k), 'nhân viên cơ sở khác không vào được bếp');
end $$;
rollback;
