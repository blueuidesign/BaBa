-- 0148: chủ giao tiền mặt cho chi nhánh, nhân viên xác nhận; tính vào két ngày chủ giao
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  g1 uuid; g2 uuid; g3 uuid; d uuid; ok boolean;
begin
  update org_attendance_settings set day_end_open = '00:00';
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (a, st, vn_today(), 'in');
  -- Nhân viên không giao được
  perform t.login(st);
  begin perform fn_post_cash_give(jsonb_build_object('outlet_id', a, 'amount_vnd', 100000)); ok := false; exception when others then ok := sqlerrm like 'Chỉ chủ cơ sở%'; end;
  perform t.ok(ok, 'nhân viên không lập được phiếu giao tiền');
  perform t.logout();
  -- Chủ giao 100k trước lúc đếm két, nhân viên nhận đủ
  perform t.login(ow);
  g1 := (fn_post_cash_give(jsonb_build_object('outlet_id', a, 'amount_vnd', 100000, 'note', 'tiền lẻ'))->>'id')::uuid;
  perform t.logout();
  perform t.eq((select count(*)::int from notifications where outlet_id = a and kind = 'cash_give'), 1, 'chi nhánh nhận thông báo');
  perform t.login(st);
  perform fn_receive_cash_give(jsonb_build_object('give_id', g1));
  begin perform fn_receive_cash_give(jsonb_build_object('give_id', g1)); ok := false; exception when others then ok := sqlerrm like 'Phiếu này đã nhận%'; end;
  perform t.ok(ok, 'không nhận một phiếu hai lần');
  perform t.logout();
  insert into cash_opens (outlet_id, business_date, amount_vnd, created_by, created_at) values (a, vn_today(), 300000, st, clock_timestamp());
  -- Trong ca: giao 50k, nhân viên nhận thiếu 40k phải có lý do
  perform t.login(ow);
  g2 := (fn_post_cash_give(jsonb_build_object('outlet_id', a, 'amount_vnd', 50000))->>'id')::uuid;
  g3 := (fn_post_cash_give(jsonb_build_object('outlet_id', a, 'amount_vnd', 70000))->>'id')::uuid;
  perform fn_cancel_cash_give(jsonb_build_object('give_id', g3, 'reason', 'giao nhầm'));
  perform t.logout();
  perform t.login(st);
  begin perform fn_receive_cash_give(jsonb_build_object('give_id', g2, 'received_vnd', 40000)); ok := false; exception when others then ok := sqlerrm like 'Số nhận khác%'; end;
  perform t.ok(ok, 'nhận khác số phải có lý do');
  perform fn_receive_cash_give(jsonb_build_object('give_id', g2, 'received_vnd', 40000, 'reason', 'thiếu 1 tờ'));
  perform t.eq(_cash_given(a, vn_today(), false), 100000, 'giao trước lúc đếm két: nằm trong két đầu ca');
  perform t.eq(_cash_given(a, vn_today(), true), 40000, 'trong ca: tính theo số thực nhận, phiếu hủy không tính');
  -- Két: 300k đầu ca + 40k chủ giao trong ca = 340k, đếm 340k là khớp
  d := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 340000, 'lines', '[]'::jsonb))->>'id')::uuid;
  perform t.logout();
  perform t.eq((select cash_given_vnd from day_ends where id = d), 40000, 'ghi cuối ngày chụp lại chủ giao trong ca');
  perform t.eq((select cash_given_open_vnd from day_ends where id = d), 100000, 'và phần nằm trong két đầu ca');
  perform t.eq((select severity from notifications where outlet_id = a and kind = 'day_end_posted' order by created_at desc limit 1), 'ok', 'két khớp khi cộng chủ giao trong ca');
  perform t.login(ow);
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') e where e->>'title' like '%nhận tiền chủ giao thiếu 10.000%'), 'Cần xử lý: nhận tiền chủ giao thiếu');
  perform t.eq(jsonb_array_length(fn_cash_gives(a, vn_today(), vn_today())), 3, 'lịch sử có đủ 3 phiếu');
  perform t.logout();
end $$;
rollback;
