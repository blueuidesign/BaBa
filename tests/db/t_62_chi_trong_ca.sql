-- 0141: chi trong ca = khoản chi người chấm công ghi hôm đó, trừ khỏi két; chụp lại vào day_ends.shift_expense_vnd; két lệch tính cả phần này
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; d uuid;
begin
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (a, st, vn_today(), 'in');
  insert into cash_opens (outlet_id, business_date, amount_vnd, created_by) values (a, vn_today(), 200000, st);
  insert into expenses (outlet_id, spent_on, category, amount_vnd, created_by) values (a, vn_today(), 'khac', 30000, st), (a, vn_today(), 'khac', 500000, ow);
  perform t.eq(_shift_expense(a, vn_today()), 30000, 'chỉ tính khoản người chấm công ghi, không tính khoản chủ ghi');
  perform t.login(st);
  perform t.eq(fn_shift_expense(a, vn_today()), 30000, 'nhân viên xem được chi trong ca');
  d := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 170000, 'lines', '[]'::jsonb))->>'id')::uuid;
  perform t.logout();
  perform t.eq((select shift_expense_vnd from day_ends where id = d), 30000, 'lưu cuối ngày chụp lại chi trong ca');
  -- Két cuối ngày = 200.000 đầu ngày + 0 bán − 30.000 chi trong ca = 170.000: đếm 170.000 là khớp, không báo két lệch
  perform t.eq((select severity from notifications where outlet_id = a and kind = 'day_end_posted' order by created_at desc limit 1), 'ok', 'két khớp khi đã trừ chi trong ca');
end $$;
rollback;
