-- Thông báo giữa chủ và nhân viên (0092): ai nhận gì; nhắc theo giờ chỉ báo một lần; ngày không ai chấm công chỉ báo chưa chấm công
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; staff uuid := (f->>'staff')::uuid; r jsonb; h uuid; n int;
  d timestamptz := (vn_today()::text || ' 00:00:00+07')::timestamptz;
begin
  perform t.eq(_vnd(231000), '231.000', 'viết tiền có dấu chấm');
  -- Nhân viên chấm công hôm nay (giờ chấm do kiểm thử đặt để không phụ thuộc giờ chạy)
  insert into org_attendance_settings (org_id) select id from orgs on conflict do nothing;
  update org_attendance_settings set photo_until = '23:59';  -- nhắc chụp ảnh cơ sở kiểm ở t_46
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values (a, staff, vn_today(), 'in', d + interval '6 hours 21 minutes');
  perform t.eq((select count(*)::int from notifications where outlet_id = a and kind = 'attendance_late' and audience = 'managers'), 1, 'chấm vào trễ: báo chủ');

  -- Nhắc theo giờ
  perform t.eq(fn_job_ops_reminders(d + interval '11 hours'), 0, '11:00 chưa có gì để nhắc');
  perform fn_job_ops_reminders(d + interval '11 hours 40 minutes');
  perform t.eq((select count(*)::int from notifications where outlet_id = a and kind = 'checkout_missing' and target_user = staff), 1, '11:40 nhắc người chưa chấm ra');
  perform fn_job_ops_reminders(d + interval '14 hours 10 minutes');
  perform t.eq((select count(*)::int from notifications where outlet_id = a and kind = 'day_end_missing' and audience = 'user' and target_user = staff), 1, '14:10 nhắc nhân viên chưa ghi cuối ngày');
  perform t.eq((select count(*)::int from notifications where outlet_id = a and kind = 'day_end_missing' and audience = 'managers'), 0, '14:10 chưa báo chủ');
  perform fn_job_ops_reminders(d + interval '15 hours 10 minutes');
  perform t.eq((select count(*)::int from notifications where outlet_id = a and kind = 'day_end_missing' and audience = 'managers'), 1, '15:10 báo thêm cho chủ');
  perform t.eq(fn_job_ops_reminders(d + interval '15 hours 20 minutes'), 0, 'chạy lại không báo trùng');

  -- Cơ sở B: có chấm công hôm kia, hôm nay không ai chấm: chỉ báo chưa chấm công, không báo chưa ghi cuối ngày
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values (b, staff, vn_today() - 2, 'in', d - interval '2 days' + interval '6 hours');
  perform fn_job_ops_reminders(d + interval '15 hours 30 minutes');
  perform t.eq((select count(*)::int from notifications where outlet_id = b and kind = 'attendance_missing'), 1, 'ngày không ai chấm công: báo chưa chấm công');
  perform t.eq((select count(*)::int from notifications where outlet_id = b and kind = 'day_end_missing'), 0, 'ngày không ai chấm công: không báo chưa ghi cuối ngày');

  -- Ghi cuối ngày, báo giao tiền, chủ nhận thiếu, chủ cho sửa
  perform t.login(staff);
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_diff_reason', 'Không rõ', 'cash_counted_vnd', 431000));
  perform t.eq((select count(*)::int from notifications where outlet_id = a and kind = 'day_end_posted' and audience = 'managers'), 1, 'ghi cuối ngày: báo chủ');
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid()));
  h := (r->>'id')::uuid;
  perform t.ok((select title like '%báo giao 231.000 tiền mặt' from notifications where outlet_id = a and kind = 'cash_handover' and audience = 'managers'), 'báo giao tiền: báo chủ, có số tiền');
  perform t.login((f->>'owner')::uuid);
  perform fn_confirm_cash_handover(jsonb_build_object('handover_id', h, 'received_vnd', 221000, 'note', 'thiếu 1 tờ 10k'));
  perform t.ok((select title like '%thiếu 10.000' from notifications where outlet_id = a and kind = 'cash_handover' and audience = 'user' and target_user = staff), 'chủ ghi thiếu: báo người đã giao');
  perform fn_grant_day_end_edit(jsonb_build_object('outlet_id', a, 'business_date', vn_today()));
  perform t.eq((select count(*)::int from notifications where outlet_id = a and kind = 'day_end_edit' and audience = 'all'), 1, 'chủ cho sửa: báo cơ sở');
  -- Chủ tự bán lấy tiền: không tự báo cho mình
  select count(*) into n from notifications where kind = 'cash_handover';
  perform fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 1, 'amount_vnd', 300000));
  perform t.eq((select count(*)::int from notifications where kind = 'cash_handover'), n, 'chủ tự lấy tiền: không sinh thông báo');

  -- Ai đọc được gì
  perform t.login(staff);
  set local role authenticated;
  perform t.eq((select count(*)::int from notifications where outlet_id = a and audience = 'managers'), 0, 'nhân viên không thấy thông báo dành cho chủ');
  perform t.ok((select count(*) from notifications where outlet_id = a and audience = 'user') >= 3, 'nhân viên thấy thông báo gửi riêng mình');
  perform t.eq((select count(*)::int from notifications where outlet_id = a and audience = 'all'), 1, 'nhân viên thấy thông báo chung');
  reset role;
  perform t.login((f->>'owner')::uuid);
  set local role authenticated;
  perform t.ok((select count(*) from notifications where outlet_id = a and audience = 'managers') >= 4, 'chủ thấy thông báo dành cho chủ');
  perform t.throws('select public.fn_job_ops_reminders()', 'người dùng không gọi được việc nền', 'permission denied');
  reset role;
end $$;
rollback;
