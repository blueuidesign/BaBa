-- 0221 (Tùng 25/12/2026 10:16): mốc 07:00 và 11:30 tính hết phút đó, giống hạn 06:10 (0169)
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; s uuid := (f->>'staff')::uuid; r jsonb; d date := vn_today() - 4; x jsonb;
begin
  insert into attendance_events (outlet_id, user_id, business_date, kind, at, note) values
    (a, s, d, 'in', (d + time '07:00:30') at time zone 'Asia/Ho_Chi_Minh', 'kẹt xe'), (a, s, d, 'out', (d + time '11:30:30') at time zone 'Asia/Ho_Chi_Minh', null),
    (a, s, d + 1, 'in', (d + 1 + time '07:01:00') at time zone 'Asia/Ho_Chi_Minh', 'kẹt xe'), (a, s, d + 1, 'out', (d + 1 + time '11:05') at time zone 'Asia/Ho_Chi_Minh', null),
    (a, s, d + 2, 'in', (d + 2 + time '06:00') at time zone 'Asia/Ho_Chi_Minh', null), (a, s, d + 2, 'out', (d + 2 + time '11:31:00') at time zone 'Asia/Ho_Chi_Minh', null);
  perform t.login((f->>'owner')::uuid);
  r := fn_attendance(a, d, d + 2);
  select v into x from jsonb_array_elements(r) v where v->>'business_date' = d::text;
  perform t.eq(x->>'pending', null, 'vào 07:00:30, ra 11:30:30: không chờ duyệt');
  perform t.eq((x->>'penalty_vnd')::int, 30000, 'vào 07:00:30: vẫn là trễ, trừ 30.000');
  perform t.eq((x->>'in_too_late')::boolean, false, 'vào 07:00:30: chưa quá mốc 07:00');
  select v into x from jsonb_array_elements(r) v where v->>'business_date' = (d + 1)::text;
  perform t.eq(x->>'pending', 'in_too_late', 'vào 07:01: chờ chủ duyệt');
  select v into x from jsonb_array_elements(r) v where v->>'business_date' = (d + 2)::text;
  perform t.eq(x->>'pending', 'out_late', 'ra 11:31: chủ xem lại');
end $$;
rollback;
