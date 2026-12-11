-- Luật chấm công (0115, Tùng 09/12/2026 14:47, 14:57): vào trễ 06:10–07:00 trừ 30.000; sau 07:00, trước 05:45, ra sau 11:30, quên ra thì chờ chủ duyệt
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; s uuid := (f->>'staff')::uuid; r jsonb; d date := vn_today() - 4;
begin
  perform t.eq(att_pending('05:50', '11:20', true, '05:45', '07:00', '11:30'), null::text, 'chấm trong khung: tính công bình thường');
  perform t.eq(att_pending('06:40', '11:20', true, '05:45', '07:00', '11:30'), null::text, 'vào 06:40: không chờ duyệt');
  perform t.eq(att_pending('05:40', '11:20', true, '05:45', '07:00', '11:30'), 'in_early', 'vào trước 05:45: chờ duyệt');
  perform t.eq(att_pending('07:05', '11:20', true, '05:45', '07:00', '11:30'), 'in_too_late', 'vào sau 07:00: chờ duyệt');
  perform t.eq(att_pending('05:50', '11:35', true, '05:45', '07:00', '11:30'), 'out_late', 'ra sau 11:30: chờ duyệt');
  perform t.eq(att_pending('05:50', null, true, '05:45', '07:00', '11:30'), 'out_missing', 'quá hạn chưa chấm ra: chờ duyệt');
  perform t.eq(att_pending('05:50', null, false, '05:45', '07:00', '11:30'), null::text, 'chưa tới hạn chấm ra: chưa chờ duyệt');

  insert into attendance_events (outlet_id, user_id, business_date, kind, at, note) values
    (a, s, d, 'in', (d + time '05:40') at time zone 'Asia/Ho_Chi_Minh', null), (a, s, d, 'out', (d + time '11:10') at time zone 'Asia/Ho_Chi_Minh', null),
    (a, s, d + 1, 'in', (d + 1 + time '06:30') at time zone 'Asia/Ho_Chi_Minh', 'kẹt xe'), (a, s, d + 1, 'out', (d + 1 + time '11:10') at time zone 'Asia/Ho_Chi_Minh', null),
    (a, s, d + 2, 'in', (d + 2 + time '07:20') at time zone 'Asia/Ho_Chi_Minh', 'ốm'), (a, s, d + 2, 'out', (d + 2 + time '11:00') at time zone 'Asia/Ho_Chi_Minh', null),
    (a, s, d + 3, 'in', (d + 3 + time '06:00') at time zone 'Asia/Ho_Chi_Minh', null), (a, s, d + 3, 'out', (d + 3 + time '10:40') at time zone 'Asia/Ho_Chi_Minh', null),
    (a, s, d + 4, 'in', (d + 4 + time '06:02') at time zone 'Asia/Ho_Chi_Minh', null), (a, s, d + 4, 'out', (d + 4 + time '11:56') at time zone 'Asia/Ho_Chi_Minh', null);
  perform t.login((f->>'owner')::uuid);
  r := fn_attendance(a, d, d + 3);
  perform t.eq((select x->>'pending' from jsonb_array_elements(r) x where x->>'business_date' = d::text), 'in_early', 'vào sớm: chờ duyệt');
  perform t.eq((select (x->>'work_minutes')::int from jsonb_array_elements(r) x where x->>'business_date' = d::text), 300, '0166: vào sớm chưa duyệt vẫn tính 06:00–11:00');
  perform t.eq((select (x->>'work_minutes')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 1)::text), 300, 'vào 06:30: vẫn tính đủ từ 06:00');
  perform t.eq((select (x->>'penalty_vnd')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 1)::text), 30000, 'vào 06:30: trừ 30.000');
  perform t.eq((select x->>'pending' from jsonb_array_elements(r) x where x->>'business_date' = (d + 2)::text), 'in_too_late', 'vào 07:20: chờ duyệt');
  perform t.eq((select (x->>'penalty_vnd')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 2)::text), 0, 'chưa duyệt: không tính công, không trừ');
  perform t.eq((select (x->>'work_minutes')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 3)::text), 280, 'về sớm 10:40: 280 phút');
  perform t.eq((select x->>'approve_from' || '-' || (x->>'approve_to') from jsonb_array_elements(r) x where x->>'business_date' = (d + 2)::text), '06:00-11:00', 'duyệt: 06:00 tới 11:00');
  r := fn_attendance(a, d, d + 4);
  perform t.eq((select x->>'pending' from jsonb_array_elements(r) x where x->>'business_date' = (d + 4)::text), 'out_late', 'ra 11:56: vẫn chờ chủ xem lại');
  perform t.eq((select (x->>'work_minutes')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 4)::text), 300, '0166: ra 11:56 vẫn tính 5 giờ');
  perform t.eq((select (x->>'work_minutes')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 2)::text), 0, 'vào sau 07:00 chưa duyệt vẫn 0 phút');

  -- Chủ duyệt ngày vào 07:20, chọn trừ 30.000
  perform fn_adjust_attendance(jsonb_build_object('outlet_id', a, 'user_id', s, 'business_date', d + 2, 'work_from', '06:00', 'work_to', '11:00', 'penalty_vnd', 30000, 'reason', 'Chủ duyệt công', 'client_id', gen_random_uuid()));
  -- Chủ duyệt ngày vào sớm, không trừ
  perform fn_adjust_attendance(jsonb_build_object('outlet_id', a, 'user_id', s, 'business_date', d, 'work_from', '06:00', 'work_to', '11:00', 'penalty_vnd', 0, 'reason', 'Chủ duyệt công', 'client_id', gen_random_uuid()));
  -- Chủ bỏ tiền trừ ngày vào 06:30
  perform fn_adjust_attendance(jsonb_build_object('outlet_id', a, 'user_id', s, 'business_date', d + 1, 'work_from', '06:00', 'work_to', '11:00', 'penalty_vnd', 0, 'reason', 'Có báo trước', 'client_id', gen_random_uuid()));
  r := fn_attendance(a, d, d + 3);
  perform t.eq((select (x->>'work_minutes')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 2)::text), 300, 'đã duyệt: 5 giờ công');
  perform t.eq((select (x->>'penalty_vnd')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 2)::text), 30000, 'đã duyệt có trừ: 30.000');
  perform t.ok((select x->>'pending' is null from jsonb_array_elements(r) x where x->>'business_date' = (d + 2)::text), 'đã duyệt: hết chờ duyệt');
  perform t.eq((select (x->>'penalty_vnd')::int from jsonb_array_elements(r) x where x->>'business_date' = d::text), 0, 'duyệt không trừ: 0');
  perform t.eq((select (x->>'penalty_vnd')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 1)::text), 0, 'chủ bỏ tiền trừ: 0');

  -- Chấm vào sau 06:10 mà không ghi lý do thì bị chặn
  perform t.logout();
  update org_attendance_settings set checkin_deadline = '00:00', late_cutoff = '23:59:59', checkin_earliest = '00:00';
  -- Cơ sở B chưa có ngày nào còn thiếu ghi cuối ngày
  perform t.login((f->>'admin')::uuid);
  perform t.throws(format($q$select fn_check_attendance('{"outlet_id":"%s"}')$q$, f->>'b'), 'chấm muộn không lý do bị chặn', 'ghi lý do');
  r := fn_check_attendance(jsonb_build_object('outlet_id', f->>'b', 'note', 'xe hỏng', 'client_id', gen_random_uuid()));
  perform t.eq((r->>'penalty_vnd')::int, 30000, 'chấm muộn có lý do: báo trừ 30.000');
  perform t.eq((fn_attendance_settings(a)->>'late_penalty_vnd')::int, 30000, 'tiền trừ chấm muộn 30.000');
end $$;
rollback;
