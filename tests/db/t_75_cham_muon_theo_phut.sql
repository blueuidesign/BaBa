-- 0169 (Tùng 12/12/2026 08:44: "6h11 mới coi là muộn"): hạn chấm vào 06:10 tính theo giờ:phút, chấm trong phút 06:10 vẫn đúng giờ
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; s uuid := (f->>'staff')::uuid; r jsonb; d date := vn_today() - 3;
begin
  perform t.eq(att_minute_end('06:10'), time '06:10:59.999999', 'hết phút 06:10');
  perform t.eq(att_minute_end('23:59'), time '23:59:59.999999', 'mốc 23:59 không vòng sang ngày mới');

  insert into attendance_events (outlet_id, user_id, business_date, kind, at, note) values
    (a, s, d, 'in', (d + time '06:10:56') at time zone 'Asia/Ho_Chi_Minh', null), (a, s, d, 'out', (d + time '11:05') at time zone 'Asia/Ho_Chi_Minh', null),
    (a, s, d + 1, 'in', (d + 1 + time '06:11:00') at time zone 'Asia/Ho_Chi_Minh', 'kẹt xe'), (a, s, d + 1, 'out', (d + 1 + time '11:05') at time zone 'Asia/Ho_Chi_Minh', null);
  perform t.login((f->>'owner')::uuid);
  r := fn_attendance(a, d, d + 1);
  perform t.eq((select (x->>'in_late')::boolean from jsonb_array_elements(r) x where x->>'business_date' = d::text), false, 'vào 06:10:56: không trễ');
  perform t.eq((select (x->>'penalty_vnd')::int from jsonb_array_elements(r) x where x->>'business_date' = d::text), 0, 'vào 06:10:56: không trừ');
  perform t.eq((select (x->>'in_late')::boolean from jsonb_array_elements(r) x where x->>'business_date' = (d + 1)::text), true, 'vào 06:11:00: trễ');
  perform t.eq((select (x->>'penalty_vnd')::int from jsonb_array_elements(r) x where x->>'business_date' = (d + 1)::text), 30000, 'vào 06:11:00: trừ 30.000');

  -- Chấm ngay trong phút của hạn: không cần lý do, không trễ
  perform t.logout();
  update org_attendance_settings set checkin_deadline = date_trunc('minute', (now() at time zone 'Asia/Ho_Chi_Minh')::time::interval)::time,
    late_cutoff = '23:59:59', checkin_earliest = '00:00';
  perform t.login((f->>'admin')::uuid);
  r := fn_check_attendance(jsonb_build_object('outlet_id', f->>'b', 'client_id', gen_random_uuid()));
  perform t.eq((r->>'late')::boolean, false, 'chấm trong phút của hạn: đúng giờ, không đòi lý do');
  perform t.eq((r->>'penalty_vnd')::int, 0, 'chấm trong phút của hạn: không trừ');
end $$;
rollback;
