-- 0141, đổi ở 0163 (Tùng 11/12 15:05): chi trong ca = mọi khoản chi của chi nhánh hôm đó, trừ khỏi két; chụp lại vào day_ends.shift_expense_vnd; két lệch tính cả phần này
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; d uuid;
begin
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (a, st, vn_today(), 'in');
  insert into cash_opens (outlet_id, business_date, amount_vnd, created_by) values (a, vn_today(), 200000, st);
  insert into expenses (outlet_id, spent_on, category, amount_vnd, created_by) values (a, vn_today(), 'khac', 30000, st), (a, vn_today(), 'khac', 20000, ow), (a, vn_today() - 1, 'khac', 40000, st);
  perform t.eq(_shift_expense(a, vn_today()), 50000, 'tính mọi khoản chi trong ngày, cả khoản chủ ghi; không tính ngày khác');
  -- 0165: ngày trước 10/12/2026 giữ cách cũ, chỉ khoản người chấm công ghi
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (a, st, date '2026-12-01', 'in');
  insert into expenses (outlet_id, spent_on, category, amount_vnd, created_by) values (a, date '2026-12-01', 'khac', 7000, st), (a, date '2026-12-01', 'khac', 90000, ow);
  perform t.eq(_shift_expense(a, date '2026-12-01'), 7000, 'trước 10/12: chỉ khoản người chấm công ghi');
  -- 0168 (Tùng 11/12 16:40): khoản ghi sau lúc chấm ra không tính vào chi trong ca; ghi trước vẫn tính
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values (a, st, vn_today(), 'out', now() + interval '1 minute');
  insert into expenses (outlet_id, spent_on, category, amount_vnd, created_by, created_at) values (a, vn_today(), 'khac', 284000, ow, now() + interval '2 hours');
  perform t.eq(_shift_expense(a, vn_today()), 50000, 'khoản ghi sau chấm ra không tính vào chi trong ca');
  perform t.login(st);
  perform t.eq(fn_shift_expense(a, vn_today()), 50000, 'nhân viên xem được chi trong ca');
  d := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 150000, 'lines', '[]'::jsonb))->>'id')::uuid;
  perform t.logout();
  perform t.eq((select shift_expense_vnd from day_ends where id = d), 50000, 'lưu cuối ngày chụp lại chi trong ca');
  -- Két cuối ngày = 200.000 đầu ngày + 0 bán − 50.000 chi trong ca = 150.000: đếm 150.000 là khớp, không báo két lệch
  perform t.eq((select severity from notifications where outlet_id = a and kind = 'day_end_posted' order by created_at desc limit 1), 'ok', 'két khớp khi đã trừ chi trong ca');
end $$;
rollback;
