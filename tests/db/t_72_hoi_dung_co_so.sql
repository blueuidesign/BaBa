-- 0160 (Tùng 11/12 11:11–11:42): fn_outlet_check trả có hỏi "Bạn đang làm cho <cơ sở>?" không
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; owner uuid := (f->>'owner')::uuid;
  staff uuid := (f->>'staff')::uuid; other uuid := (f->>'other')::uuid; admin uuid := (f->>'admin')::uuid; r jsonb;
begin
  insert into memberships (user_id, outlet_id, role, status) values (owner, b, 'owner', 'active');

  perform t.login(owner);
  r := fn_outlet_check(a);
  perform t.eq((r->>'ask')::boolean, true, 'chủ mở chi nhánh có nhân viên: hỏi');
  perform t.eq(jsonb_array_length(r->'staff'), 1, 'trả tên nhân viên');
  perform t.ok(r->>'here_id' is null, 'chưa chấm công ở đâu: không có nơi đang chấm');
  perform t.eq((fn_outlet_check(b)->>'ask')::boolean, false, 'chi nhánh không có nhân viên: không hỏi');

  -- đang chấm công ở B thì trả nơi đang chấm
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (b, owner, vn_today(), 'in');
  r := fn_outlet_check(a);
  perform t.eq((r->>'here_id')::uuid, b, 'đang chấm công ở B: trả B');
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (b, owner, vn_today(), 'out');
  perform t.ok(fn_outlet_check(a)->>'here_id' is null, 'đã chấm ra ở B: không còn nơi đang chấm');

  perform t.login(staff);
  perform t.eq((fn_outlet_check(a)->>'ask')::boolean, false, 'nhân viên ở chính cơ sở: không hỏi');

  perform t.login(other);
  perform t.eq((fn_outlet_check(a)->>'ask')::boolean, false, 'người ngoài: không hỏi, không lộ tên');
  perform t.ok(fn_outlet_check(a)->'staff' is null, 'người ngoài: không trả danh sách');

  perform t.login(admin);
  perform t.eq((fn_outlet_check(a)->>'ask')::boolean, true, 'admin không là thành viên: vẫn hỏi (H2)');

  -- nhân viên đã gỡ hoặc mới mời không tính (H3)
  update memberships set status = 'removed' where user_id = staff and outlet_id = a;
  insert into memberships (outlet_id, role, status, invited_email) values (a, 'staff', 'invited', 'moi@test.local');
  perform t.eq((fn_outlet_check(a)->>'ask')::boolean, false, 'chỉ còn nhân viên đã gỡ, lời mời chưa nhận: không hỏi');
  update memberships set status = 'active' where user_id = staff and outlet_id = a;

  -- 0161: chi nhánh B chỉ có chủ đứng quầy (owner chấm công ở B): chủ đó không bị hỏi, admin bị hỏi
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (b, owner, vn_today() - 1, 'in');
  perform t.eq((fn_outlet_check(b)->>'ask')::boolean, true, 'admin mở chi nhánh chủ tự đứng quầy: hỏi');
  perform t.eq(fn_outlet_check(b)->'staff'->>0, (select coalesce(nullif(full_name,''), split_part(email,'@',1)) from profiles where id = owner), 'tên người đứng quầy là chủ');
  perform t.login(owner);
  perform t.eq((fn_outlet_check(b)->>'ask')::boolean, false, 'chủ tự đứng quầy mở chính chi nhánh đó: không hỏi');
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (b, other, vn_today() - 20, 'in');
  perform t.eq((fn_outlet_check(b)->>'ask')::boolean, false, 'người khác chấm công quá 14 ngày: không tính');
  perform t.login(admin);

  -- tắt cờ
  update org_attendance_settings set warn_other_outlet = false;
  perform t.eq((fn_outlet_check(a)->>'ask')::boolean, false, 'tắt cờ: không hỏi');
  perform t.logout();
end $$;
rollback;
