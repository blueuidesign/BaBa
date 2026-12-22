-- 0167 (Tùng 11/12/2026 15:14, 15:47): chấm ra trước giờ kết thúc ca thì chờ chủ duyệt; ghi cuối ngày trước mốc (10:20 từ 0195) thì hiện ở Cần xử lý
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; s uuid := (f->>'staff')::uuid; r jsonb; d date := vn_today() - 3; de uuid;
begin
  insert into attendance_events (outlet_id, user_id, business_date, kind, at, note) values
    (a, s, d, 'in', (d + time '06:00') at time zone 'Asia/Ho_Chi_Minh', null), (a, s, d, 'out', (d + time '10:40') at time zone 'Asia/Ho_Chi_Minh', null),
    (a, s, d + 1, 'in', (d + 1 + time '06:00') at time zone 'Asia/Ho_Chi_Minh', null), (a, s, d + 1, 'out', (d + 1 + time '11:05') at time zone 'Asia/Ho_Chi_Minh', null);
  perform t.login((f->>'owner')::uuid);
  r := fn_attendance(a, d, d + 1);
  perform t.eq((select x->>'pending' from jsonb_array_elements(r) x where x->>'business_date' = d::text), 'out_early', 'chấm ra 10:40: chờ chủ duyệt');
  perform t.eq((select (x->>'work_minutes')::int from jsonb_array_elements(r) x where x->>'business_date' = d::text), 280, 'chấm ra 10:40: tính công tới giờ chấm ra');
  perform t.eq((select (x->>'penalty_vnd')::int from jsonb_array_elements(r) x where x->>'business_date' = d::text), 0, 'chưa duyệt: chưa trừ');
  perform t.eq((select x->>'approve_to' from jsonb_array_elements(r) x where x->>'business_date' = d::text), '10:40', 'duyệt tính tới 10:40');
  perform t.eq((select x->>'pending' from jsonb_array_elements(r) x where x->>'business_date' = (d + 1)::text), null::text, 'chấm ra 11:05: không chờ duyệt');
  -- Chủ duyệt, chọn trừ 30.000
  perform fn_adjust_attendance(jsonb_build_object('outlet_id', a, 'user_id', s, 'business_date', d, 'work_from', '06:00', 'work_to', '10:40', 'penalty_vnd', 30000, 'reason', 'Chủ duyệt công (chấm ra trước giờ kết thúc ca)', 'client_id', gen_random_uuid()));
  r := fn_attendance(a, d, d);
  perform t.ok((r->0->>'pending') is null, 'đã duyệt: hết chờ duyệt');
  perform t.eq((r->0->>'penalty_vnd')::int, 30000, 'đã duyệt có trừ: 30.000');

  perform t.eq(fn_attendance_settings(a)->>'day_end_target', '10:20', 'mốc ghi cuối ngày 10:20');

  -- Ghi cuối ngày sớm hơn mốc: hiện ở Cần xử lý (áp dụng từ 12/12)
  perform t.login((f->>'admin')::uuid);
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb))->>'id')::uuid;
  perform t.logout();
  update day_ends set business_date = date '2026-12-20', created_at = (timestamp '2026-12-20 09:15') at time zone 'Asia/Ho_Chi_Minh' where id = de;
  perform t.login((f->>'owner')::uuid);
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention(date '2026-12-20')->'items') x where x->>'title' like '%ghi cuối ngày sớm 09:15'), 'ghi 09:15: hiện ở Cần xử lý');
  perform t.logout();
  update day_ends set created_at = (timestamp '2026-12-20 10:22') at time zone 'Asia/Ho_Chi_Minh' where id = de;
  perform t.login((f->>'owner')::uuid);
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention(date '2026-12-20')->'items') x where x->>'title' like '%ghi cuối ngày sớm%'), 'ghi 10:22: không báo');
end $$;
rollback;
