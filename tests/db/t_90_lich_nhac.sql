-- Lịch nhắc (0190): chủ, admin đặt; nhân viên chỉ xem; sửa giữ bản cũ; nhắc đúng thứ, đúng người đã chấm công, một lần mỗi ngày; giờ chụp ảnh tới 08:00
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; ad uuid := (f->>'admin')::uuid;
  c uuid := gen_random_uuid(); r1 uuid; r2 uuid; r3 uuid; k uuid; j jsonb;
  mon timestamptz := '2026-12-21 00:00+07';  -- thứ Hai
begin
  perform t.eq((public._att_settings(a)).photo_until, time '08:00', 'chụp ảnh cơ sở tới 08:00');
  delete from outlet_reminders;  -- chỉ kiểm nhắc việc của bài này
  j := jsonb_build_object('client_id', c, 'outlet_ids', jsonb_build_array(a), 'weekdays', '[6,2,4,2]'::jsonb, 'at', '06:10', 'at_label', 'sau khi dọn hàng', 'items', '[" Ngâm hạt điều ", "", "Hấp bắp"]'::jsonb, 'note', '');

  perform t.login(st);
  perform t.throws(format('select fn_save_reminder(%L)', j), 'nhân viên không đặt được', 'Chỉ chủ cơ sở');
  perform t.login(ow);
  perform t.throws(format('select fn_save_reminder(%L)', j || jsonb_build_object('outlet_ids', jsonb_build_array(a, b))), 'chủ A không đặt cho B', 'Chỉ chủ cơ sở');
  perform t.throws(format('select fn_save_reminder(%L)', j || '{"weekdays":[]}'), 'thiếu ngày', 'Chưa chọn ngày');
  perform t.throws(format('select fn_save_reminder(%L)', j || '{"weekdays":[1]}'), 'ngày sai', 'không hợp lệ');
  perform t.throws(format('select fn_save_reminder(%L)', j || '{"items":["  "]}'), 'thiếu việc', 'Chưa ghi việc');
  perform t.throws(format('select fn_save_reminder(%L)', j || '{"outlet_ids":[]}'), 'thiếu chi nhánh', 'Chưa chọn chi nhánh');
  r1 := fn_save_reminder(j);
  perform t.eq(fn_save_reminder(j), r1, 'gửi lại không tạo trùng');
  perform t.eq((select items from outlet_reminders where id = r1), array['Ngâm hạt điều', 'Hấp bắp'], 'bỏ dòng trống, cắt khoảng trắng');
  perform t.eq((select weekdays from outlet_reminders where id = r1), '{2,4,6}'::smallint[], 'ngày xếp thứ tự, không trùng');

  perform t.login(ad);
  k := fn_create_outlet('Bếp kiểm thử nhắc', 'KITCHEN');
  perform t.throws(format('select fn_save_reminder(%L)', j || jsonb_build_object('client_id', gen_random_uuid(), 'outlet_ids', jsonb_build_array(k))), 'bếp không dùng lịch nhắc', 'không dùng cho bếp');

  -- Gửi thông báo
  perform t.logout();
  perform t.eq(fn_job_weekly_reminders(mon + interval '6 hours 20 minutes'), 0, 'chưa ai chấm công: không gửi');
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values (a, st, '2026-12-21', 'in', mon + interval '6 hours 2 minutes'), (b, ow, '2026-12-21', 'in', mon + interval '6 hours');
  perform t.eq(fn_job_weekly_reminders(mon + interval '6 hours'), 0, 'chưa tới 06:10: không gửi');
  perform t.eq(fn_job_weekly_reminders(mon + interval '6 hours 10 minutes'), 1, '06:10 gửi đúng một người ở chi nhánh A');
  perform t.ok(exists (select 1 from notifications where outlet_id = a and dedupe_key like 'reminder-%' and audience = 'user' and target_user = st and title = 'Nhắc việc: Ngâm hạt điều; Hấp bắp' and link = '/lich-nhac'), 'gửi riêng người đã chấm công');
  perform t.eq(fn_job_weekly_reminders(mon + interval '6 hours 20 minutes'), 0, 'không gửi lần hai');
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values (a, st, '2026-12-22', 'in', mon + interval '1 day 6 hours');
  perform t.eq(fn_job_weekly_reminders(mon + interval '1 day 6 hours 20 minutes'), 0, 'thứ Ba không gửi nhắc của thứ 2, 4, 6');

  -- Sửa: đóng bản cũ, bản mới cùng gốc; sửa rồi cũng không gửi lại trong ngày
  perform t.login(ow);
  r2 := fn_save_reminder(j || jsonb_build_object('id', r1, 'client_id', gen_random_uuid(), 'items', '["Ngâm óc chó"]'::jsonb));
  perform t.eq((select status from outlet_reminders where id = r1), 'replaced', 'bản cũ còn, đã đóng');
  perform t.eq((select root_id from outlet_reminders where id = r2), r1, 'bản mới giữ gốc');
  perform t.throws(format('select fn_save_reminder(%L)', j || jsonb_build_object('id', r1, 'client_id', gen_random_uuid())), 'sửa bản đã đóng', 'máy khác');
  perform t.logout();
  perform t.eq(fn_job_weekly_reminders(mon + interval '7 hours'), 0, 'sửa giữa ngày không gửi lại');

  -- Đã chấm ra thì thôi; không giờ thì không gửi
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values (a, st, '2026-12-23', 'in', mon + interval '2 days 6 hours'), (a, st, '2026-12-23', 'out', mon + interval '2 days 6 hours 5 minutes');
  perform t.eq(fn_job_weekly_reminders(mon + interval '2 days 7 hours'), 0, 'đã chấm ra: không gửi');
  perform t.login(ow);
  perform fn_save_reminder(j || jsonb_build_object('client_id', gen_random_uuid(), 'at', null, 'weekdays', '[3]'::jsonb));
  perform t.logout();
  perform t.eq(fn_job_weekly_reminders(mon + interval '1 day 9 hours'), 0, 'lúc vắng khách: không gửi');

  -- Nhắc chung hai chi nhánh: chủ của một chi nhánh không sửa, không ngừng được
  perform t.login(ad);
  r3 := fn_save_reminder(j || jsonb_build_object('client_id', gen_random_uuid(), 'outlet_ids', jsonb_build_array(a, b)));
  perform t.login(ow);
  perform t.throws(format('select fn_cancel_reminder(%L)', r3), 'ngừng nhắc chung', 'mọi chi nhánh');
  perform t.throws(format('select fn_save_reminder(%L)', j || jsonb_build_object('id', r3, 'client_id', gen_random_uuid())), 'sửa nhắc chung', 'mọi chi nhánh');
  perform t.login(st);
  perform t.throws(format('select fn_cancel_reminder(%L)', r2), 'nhân viên không ngừng được', 'mọi chi nhánh');
  perform t.login(ow);
  perform fn_cancel_reminder(r2); perform fn_cancel_reminder(r2);
  perform t.eq((select status from outlet_reminders where id = r2), 'stopped', 'ngừng: giữ dòng');
end $$;

-- RLS: nhân viên A thấy nhắc của A, người ngoài không thấy, không ai ghi thẳng, không ai gọi được việc nền
do $$ begin perform t.login((select id from profiles where email = 'nhanvien@test.local')); end $$;
set local role authenticated;
do $$ begin
  perform t.ok((select count(*) from outlet_reminders) > 0, 'nhân viên xem được lịch nhắc của chi nhánh mình');
  perform t.throws('insert into outlet_reminders (root_id, org_id, outlet_ids, weekdays, items) select root_id, org_id, outlet_ids, weekdays, items from outlet_reminders limit 1', 'không ghi thẳng vào bảng', 'row-level security');
  perform t.throws('select fn_job_weekly_reminders()', 'không gọi được việc nền', 'permission denied');
end $$;
reset role;
do $$ begin perform t.login((select id from profiles where email = 'nguoila@test.local')); end $$;
set local role authenticated;
do $$ begin perform t.eq((select count(*)::int from outlet_reminders), 0, 'người ngoài không thấy'); end $$;
rollback;
