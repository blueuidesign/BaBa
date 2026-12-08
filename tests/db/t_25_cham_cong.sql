-- Chấm công và Ghi đầu ngày (0090): cách tính giờ công; chấm vào, chấm ra; ảnh; tiền có sẵn trong két; bếp không chấm; phân quyền
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb; ev uuid; k uuid; l jsonb;
begin
  -- Cách tính công (Tùng 08/12): chấm không quá 06:10 thì từ 06:00; quá thì từ giờ chấm; kết thúc 11:00
  perform t.eq(att_work_from('05:52', '06:10', '06:00'), '06:00'::time, 'chấm 05:52: công từ 06:00');
  perform t.eq(att_work_from('06:10', '06:10', '06:00'), '06:00'::time, 'chấm đúng 06:10: công từ 06:00');
  perform t.eq(att_work_from('06:21', '06:10', '06:00'), '06:21'::time, 'chấm 06:21: công từ 06:21');
  perform t.eq(att_work_minutes('05:52', '06:10', '06:00', '11:00'), 300, 'đúng giờ: 5 giờ công');
  perform t.eq(att_work_minutes('06:21', '06:10', '06:00', '11:00'), 279, 'trễ 06:21: 4 giờ 39 phút');
  perform t.eq(att_work_minutes('11:30', '06:10', '06:00', '11:00'), 0, 'chấm sau 11:00: 0 phút');

  perform t.login((f->>'staff')::uuid);
  r := fn_attendance_settings(a);
  perform t.eq(r->>'checkin_deadline', '06:10', 'hạn chấm vào 06:10');
  perform t.eq(r->>'work_end', '11:00', 'giờ công kết thúc 11:00');
  perform t.eq((r->>'photo_keep_days')::int, 45, 'ảnh giữ 45 ngày');

  -- Chưa chấm vào thì chưa chấm ra
  perform t.throws(format($q$select fn_check_attendance('{"outlet_id":"%s","kind":"out"}')$q$, a), 'chưa chấm vào thì chưa chấm ra', 'chưa chấm công đầu ngày');
  r := fn_check_attendance(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid()));
  ev := (r->>'id')::uuid;
  perform t.eq(r->>'kind', 'in', 'chấm vào');
  -- Bấm lại: vẫn là lần chấm đó, không tạo dòng mới, giờ không đổi
  perform t.eq((fn_check_attendance(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid()))->>'id')::uuid, ev, 'chấm lại không tạo lần mới');
  perform t.eq((select count(*)::int from attendance_events where outlet_id = a and kind = 'in'), 1, 'mỗi người mỗi ngày một lần chấm vào');

  -- Ảnh: đúng cơ sở mới nhận
  perform t.throws(format($q$select fn_add_attendance_photo('{"event_id":"%s","path":"%s/2026-12-09/x.jpg"}')$q$, ev, f->>'b'), 'ảnh sai cơ sở bị chặn', 'không đúng cơ sở');
  perform fn_add_attendance_photo(jsonb_build_object('event_id', ev, 'path', a::text || '/d/1.jpg', 'client_id', gen_random_uuid()));
  r := fn_add_attendance_photo(jsonb_build_object('event_id', ev, 'path', a::text || '/d/2.jpg', 'client_id', gen_random_uuid()));
  perform t.eq((r->>'count')::int, 2, 'đủ 2 ảnh');

  -- Tiền có sẵn trong két: khác số để lại thì phải ghi chú
  perform t.throws(format($q$select fn_confirm_cash_open('{"outlet_id":"%s","amount_vnd":150000,"expected_vnd":200000}')$q$, a), 'két không đủ mà không ghi chú bị chặn', 'Ghi chú');
  perform fn_confirm_cash_open(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 150000, 'expected_vnd', 200000, 'note', 'trong hộp chỉ có 150k'));
  perform t.eq((select amount_vnd from cash_opens where outlet_id = a and business_date = vn_today() order by created_at desc limit 1), 150000, 'két bắt đầu ngày bằng số đếm được');
  perform fn_confirm_cash_open(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 200000, 'expected_vnd', 200000));

  -- Chấm ra
  r := fn_check_attendance(jsonb_build_object('outlet_id', a, 'kind', 'out', 'client_id', gen_random_uuid()));
  perform t.eq(r->>'kind', 'out', 'chấm ra');

  -- Nhân viên chỉ thấy công của mình
  l := fn_attendance(a, vn_today(), vn_today());
  perform t.eq(jsonb_array_length(l), 1, 'nhân viên thấy 1 dòng công của mình');
  perform t.eq(jsonb_array_length(l->0->'in_photos'), 2, 'dòng công kèm 2 ảnh');
  perform t.ok((l->0->>'out_id') is not null, 'dòng công có giờ ra');

  -- Chủ chấm công riêng; chủ thấy cả hai, không gắn ảnh vào lần chấm của người khác
  perform t.login((f->>'owner')::uuid);
  perform fn_check_attendance(jsonb_build_object('outlet_id', a));
  perform t.eq(jsonb_array_length(fn_attendance(a, vn_today(), vn_today())), 2, 'chủ thấy công của mọi người');
  perform t.throws(format($q$select fn_add_attendance_photo('{"event_id":"%s","path":"%s/d/3.jpg"}')$q$, ev, a), 'không gắn ảnh vào lần chấm của người khác', 'chính mình');
  perform t.login((f->>'staff')::uuid);
  perform t.eq(jsonb_array_length(fn_attendance(a, vn_today(), vn_today())), 1, 'nhân viên vẫn chỉ thấy mình');
  set local role authenticated;
  perform t.eq((select count(*)::int from attendance_events), 2, 'RLS: nhân viên đọc được công của mình (vào, ra), không đọc của chủ');
  perform t.throws(format($q$insert into attendance_events (outlet_id, business_date, kind) values ('%s', vn_today() - 1, 'in')$q$, a), 'không ghi thẳng vào bảng chấm công');
  reset role;

  -- Người ngoài
  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_check_attendance('{"outlet_id":"%s"}')$q$, a), 'người ngoài không chấm công được', 'không có quyền');

  -- Bếp tạm thời không chấm công
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử', 'KITCHEN');
  perform t.throws(format($q$select fn_check_attendance('{"outlet_id":"%s"}')$q$, k), 'bếp không chấm công', 'Bếp chính');
end $$;
rollback;
