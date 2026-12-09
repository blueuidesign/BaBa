-- Luật chấm công mới (0115, Tùng 09/12/2026 14:47): chấm vào trước 05:45, chấm ra sau 11:30, quá hạn chưa chấm ra thì chờ chủ duyệt
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; s uuid := (f->>'staff')::uuid; r jsonb; d date := vn_today() - 3;
begin
  perform t.eq(att_pending('05:50', '11:20', true, '05:45', '11:30'), null::text, 'chấm trong khung: tính công bình thường');
  perform t.eq(att_pending('05:40', '11:20', true, '05:45', '11:30'), 'in_early', 'chấm vào trước 05:45: chờ duyệt');
  perform t.eq(att_pending('05:50', '11:35', true, '05:45', '11:30'), 'out_late', 'chấm ra sau 11:30: chờ duyệt');
  perform t.eq(att_pending('05:50', null, true, '05:45', '11:30'), 'out_missing', 'quá hạn chưa chấm ra: chờ duyệt');
  perform t.eq(att_pending('05:50', null, false, '05:45', '11:30'), null::text, 'chưa tới hạn chấm ra: chưa chờ duyệt');
  perform t.eq(att_pending('06:20', '10:40', true, '05:45', '11:30'), null::text, 'vào trễ, về sớm: tính theo phút thật');

  -- Ba ngày: vào 05:40 ra 11:10; vào 06:20 ra 11:40; vào 06:00 ra 10:40
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values
    (a, s, d, 'in', (d + time '05:40') at time zone 'Asia/Ho_Chi_Minh'), (a, s, d, 'out', (d + time '11:10') at time zone 'Asia/Ho_Chi_Minh'),
    (a, s, d + 1, 'in', (d + 1 + time '06:20') at time zone 'Asia/Ho_Chi_Minh'), (a, s, d + 1, 'out', (d + 1 + time '11:40') at time zone 'Asia/Ho_Chi_Minh'),
    (a, s, d + 2, 'in', (d + 2 + time '06:00') at time zone 'Asia/Ho_Chi_Minh'), (a, s, d + 2, 'out', (d + 2 + time '10:40') at time zone 'Asia/Ho_Chi_Minh');
  perform t.login((f->>'owner')::uuid);
  r := fn_attendance(a, d, d + 2);
  perform t.eq((select x->>'pending' from jsonb_array_elements(r) x where x->>'business_date' = d::text), 'in_early', 'ngày vào sớm: chờ duyệt');
  perform t.eq((select (x->>'work_minutes')::int from jsonb_array_elements(r) x where x->>'business_date' = d::text), 0, 'chưa duyệt: 0 phút');
  perform t.eq((select x->>'approve_from' || '-' || (x->>'approve_to') from jsonb_array_elements(r) x where x->>'business_date' = d::text), '06:00-11:00', 'duyệt ngày vào sớm: 06:00 tới 11:00');
  perform t.eq((select x->>'approve_from' || '-' || (x->>'approve_to') from jsonb_array_elements(r) x where x->>'business_date' = (d + 1)::text), '06:20-11:00', 'duyệt ngày ra muộn: giữ giờ vào trễ, ra tính 11:00');
  perform t.eq((select (x->>'work_minutes')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 2)::text), 280, 'về sớm 10:40: 280 phút, không chờ duyệt');
  perform t.ok((select x->>'pending' is null from jsonb_array_elements(r) x where x->>'business_date' = (d + 2)::text), 'về sớm không chờ duyệt');

  -- Chủ duyệt bằng một lần sửa công
  perform fn_adjust_attendance(jsonb_build_object('outlet_id', a, 'user_id', s, 'business_date', d, 'work_from', '06:00', 'work_to', '11:00', 'reason', 'Chủ duyệt công', 'client_id', gen_random_uuid()));
  r := fn_attendance(a, d, d);
  perform t.eq((r->0->>'work_minutes')::int, 300, 'đã duyệt: 5 giờ công');
  perform t.ok(r->0->>'pending' is null, 'đã duyệt: hết chờ duyệt');
  perform t.eq((fn_attendance_settings(a)->>'checkin_earliest'), '05:45', 'giờ chấm vào sớm nhất 05:45');
end $$;
rollback;
