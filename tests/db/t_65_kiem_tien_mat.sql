-- 0145: kiểm tiền chỉ tiền mặt; lệch ≤ 1.000 bỏ qua; lệch hơn bắt buộc lý do; chuyển khoản không vào két lệch
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; d uuid; ok boolean;
begin
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (a, st, vn_today(), 'in');
  insert into cash_opens (outlet_id, business_date, amount_vnd, created_by) values (a, vn_today(), 200000, st);
  update org_attendance_settings set day_end_open = '00:00';
  perform t.login(st);
  -- Lệch 50.000 không lý do: chặn
  begin
    perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 150000, 'lines', '[]'::jsonb));
    ok := false;
  exception when others then ok := sqlerrm like 'Tiền mặt lệch 50.000%';
  end;
  perform t.ok(ok, 'lệch quá 1.000 mà không có lý do thì bị chặn');
  -- Lệch 500: bỏ qua, không cần lý do, thông báo ok
  d := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 199500, 'transfer_counted_vnd', 999999, 'lines', '[]'::jsonb))->>'id')::uuid;
  perform t.logout();
  perform t.eq((select severity from notifications where outlet_id = a and kind = 'day_end_posted' order by created_at desc limit 1), 'ok', 'lệch 500 đ bỏ qua, không báo két lệch');
  perform t.ok((select body from notifications where outlet_id = a and kind = 'day_end_posted' order by created_at desc limit 1) like '%lệch nhỏ 500%', 'thông báo vẫn ghi lệch nhỏ');
  perform t.login(ow);
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') e where e->>'kind' = 'tien'), 'lệch nhỏ không vào Cần xử lý; chuyển khoản không tính vào két');
  perform t.logout();
end $$;
rollback;
