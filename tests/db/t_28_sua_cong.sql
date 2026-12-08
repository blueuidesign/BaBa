-- Chủ sửa giờ công (0093): chỉ chủ sửa, phải có lý do, lần sửa mới nhất có hiệu lực, bản gốc và các lần sửa cũ còn nguyên
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; d date := vn_today() - 1; r jsonb; k uuid := gen_random_uuid(); n int;
begin
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values (a, st, d, 'in', now() - interval '1 day');

  perform t.login(st);
  perform t.eq((fn_attendance(a, d, d)->0->>'work_minutes')::int, 0, 'hôm qua quên chấm ra: 0 phút công');
  perform t.throws(format($q$select fn_adjust_attendance('{"outlet_id":"%s","user_id":"%s","business_date":"%s","work_from":"06:00","work_to":"11:00","reason":"quên"}')$q$, a, st, d),
    'nhân viên không tự sửa công', 'Chỉ chủ cơ sở');

  perform t.login((f->>'owner')::uuid);
  perform t.throws(format($q$select fn_adjust_attendance('{"outlet_id":"%s","user_id":"%s","business_date":"%s","work_from":"06:00","work_to":"11:00","reason":" "}')$q$, a, st, d),
    'sửa công phải có lý do', 'lý do');
  perform t.throws(format($q$select fn_adjust_attendance('{"outlet_id":"%s","user_id":"%s","business_date":"%s","work_from":"11:00","work_to":"06:00","reason":"x"}')$q$, a, st, d),
    'giờ kết thúc trước giờ bắt đầu', 'Giờ kết thúc');
  -- Ngày quên chấm vào hẳn: chủ vẫn ghi công được (0094); người ngoài cơ sở thì không
  perform fn_adjust_attendance(jsonb_build_object('outlet_id', a, 'user_id', st, 'business_date', d - 5, 'work_from', '06:00', 'work_to', '09:30', 'reason', 'Quên chấm công, có đi làm'));
  r := fn_attendance(a, d - 5, d - 5)->0;
  perform t.eq((r->>'work_minutes')::int, 210, 'ngày quên chấm vào: tính theo số chủ ghi');
  perform t.ok((r->>'manual')::boolean and r->>'in_time' is null and not (r->>'out_missing')::boolean, 'đánh dấu chủ ghi, không có giờ vào');
  perform t.throws(format($q$select fn_adjust_attendance('{"outlet_id":"%s","user_id":"%s","business_date":"%s","work_from":"06:00","work_to":"11:00","reason":"x"}')$q$, a, (f->>'other')::uuid, d - 5),
    'người không ở cơ sở thì không ghi công', 'không ở cơ sở');

  r := fn_adjust_attendance(jsonb_build_object('outlet_id', a, 'user_id', st, 'business_date', d, 'work_from', '06:00', 'work_to', '11:00', 'reason', 'Quên chấm ra, có đứng bán đủ ca', 'client_id', k));
  perform t.eq((r->>'minutes')::int, 300, 'sửa 06:00–11:00: 300 phút');
  r := fn_adjust_attendance(jsonb_build_object('outlet_id', a, 'user_id', st, 'business_date', d, 'work_from', '06:00', 'work_to', '11:00', 'reason', 'Quên chấm ra, có đứng bán đủ ca', 'client_id', k));
  perform t.ok((r->>'duplicate')::boolean, 'gửi lại cùng client_id không tạo dòng mới');
  r := fn_attendance(a, d, d)->0;
  perform t.eq((r->>'work_minutes')::int, 300, 'bảng công lấy số đã sửa');
  perform t.eq((r->>'orig_minutes')::int, 0, 'số app tự tính vẫn còn');
  perform t.ok((r->>'adjusted')::boolean and not (r->>'no_credit')::boolean, 'đánh dấu đã sửa, không còn "không tính công"');

  perform fn_adjust_attendance(jsonb_build_object('outlet_id', a, 'user_id', st, 'business_date', d, 'work_from', '06:00', 'work_to', '10:00', 'reason', 'Về sớm 1 giờ'));
  r := fn_attendance(a, d, d)->0;
  perform t.eq((r->>'work_minutes')::int, 240, 'lần sửa mới nhất có hiệu lực');
  perform t.eq(jsonb_array_length(r->'adjustments'), 2, 'các lần sửa cũ còn trong lịch sử');
  perform t.eq(r->'adjustments'->0->>'reason', 'Về sớm 1 giờ', 'lịch sử xếp lần mới nhất lên đầu');

  select count(*) into n from notifications where dedupe_key like 'att-adj-%' and audience = 'user' and target_user = st;
  perform t.eq(n, 3, 'mỗi lần sửa, ghi công báo cho nhân viên đó');

  -- Nhân viên xem được công đã sửa của mình
  perform t.login(st);
  perform t.eq((fn_attendance(a, d, d)->0->>'work_minutes')::int, 240, 'nhân viên thấy số đã sửa');

  -- Không ghi thẳng vào bảng
  set local role authenticated;
  begin
    insert into attendance_adjustments (outlet_id, user_id, business_date, work_from, work_to, minutes, reason, created_by) values (a, st, d, '06:00', '11:00', 300, 'x', st);
    raise exception 'KHÔNG ĐƯỢC TỚI ĐÂY';
  exception when insufficient_privilege then null; end;
  reset role;
  perform t.logout();
end $$;
rollback;
