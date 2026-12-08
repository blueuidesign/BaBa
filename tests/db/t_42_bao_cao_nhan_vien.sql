-- Báo cáo một nhân viên trong tháng (0111, CC05)
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; r jsonb;
begin
  -- Hai ca của nhân viên; một lần bán khi sổ báo hết, một lần bán trước khi nhận hàng
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (a, st, vn_today() - 1, 'in'), (a, st, vn_today(), 'in');
  insert into stock_out_sales (outlet_id, business_date, kind, reason, created_by) values
    (a, vn_today(), 'out_of_stock', 'Trong hộp vẫn còn đủ', st), (a, vn_today(), 'not_received', 'Bếp chưa giao tới', st), (a, vn_today(), 'out_of_stock', 'người khác bấm', ow);

  perform t.login(ow);
  r := fn_staff_month(a, st, vn_today() - 30, vn_today());
  perform t.eq((r->>'shifts')::int, 2, 'đếm hai ca');
  perform t.eq((r->>'out_of_stock')::int, 1, 'chỉ đếm lần chính nhân viên bấm khi sổ hết');
  perform t.eq((r->>'not_received')::int, 1, 'một lần bán trước khi nhận hàng');
  perform t.eq(jsonb_array_length(r->'events'), 2, 'việc đã ghi nhận có hai dòng');
  perform t.logout();

  perform t.login(st);
  perform t.eq((fn_staff_month(a, st, vn_today() - 30, vn_today())->>'shifts')::int, 2, 'nhân viên xem được của mình');
  perform t.throws(format($q$select fn_staff_month('%s', '%s', vn_today() - 30, vn_today())$q$, a, ow), 'nhân viên không xem của người khác', 'không có quyền');
  perform t.logout();

  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_staff_month('%s', '%s', vn_today() - 30, vn_today())$q$, a, st), 'người lạ bị chặn', 'không có quyền');
  perform t.logout();
end $$;
rollback;
