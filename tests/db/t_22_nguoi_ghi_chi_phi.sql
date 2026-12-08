-- 0084: tên người ghi chi phí, admin sửa tên người dùng
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; c uuid; n int;
begin
  select id into c from expense_categories where group_code = 'van_hanh' and valid_to is null limit 1;
  perform t.login((f->>'staff')::uuid);
  perform fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 40000, 'category_id', c, 'item_name', 'Gas'));
  perform t.login((f->>'admin')::uuid);
  perform fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 50000, 'category_id', c, 'item_name', 'Đá'));
  -- nhân viên thấy tên cả admin (không có membership)
  perform t.login((f->>'staff')::uuid);
  select count(*) into n from fn_expense_people(a);
  perform t.eq(n, 2, 'nhân viên thấy tên 2 người đã ghi chi phí');
  perform t.ok(exists (select 1 from fn_expense_people(a) where user_id = (f->>'admin')::uuid and name <> ''), 'có tên admin');
  perform t.login((f->>'other')::uuid);
  perform t.throws(format('select * from fn_expense_people(%L)', a), 'người ngoài cơ sở không xem được', 'quyền');
  -- đổi tên: chỉ admin
  perform t.login((f->>'owner')::uuid);
  perform t.throws(format('select fn_set_profile_name(%L, %L)', f->>'staff', 'Lan'), 'chủ cơ sở không đổi được tên', 'Chỉ admin');
  perform t.login((f->>'admin')::uuid);
  perform t.throws(format('select fn_set_profile_name(%L, %L)', f->>'staff', '   '), 'tên trống bị từ chối', 'Nhập tên');
  perform fn_set_profile_name((f->>'staff')::uuid, '  Lan  ');
  perform t.eq((select full_name from profiles where id = (f->>'staff')::uuid), 'Lan', 'admin đổi tên, bỏ khoảng trắng');
  perform t.login((f->>'staff')::uuid);
  perform t.ok(exists (select 1 from fn_expense_people(a) where name = 'Lan'), 'tên mới hiện ở người ghi');
end $$;
rollback;
