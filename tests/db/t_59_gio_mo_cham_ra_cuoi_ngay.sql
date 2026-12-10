-- 0137: chấm ra mở từ checkout_open, ghi cuối ngày hôm nay mở từ day_end_open (Tùng 10/12 10:36)
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid;
begin
  update org_attendance_settings set checkout_open = '23:59:59', day_end_open = '23:59:59' where org_id = (f->>'org')::uuid;
  perform t.login(st);
  perform fn_check_attendance(jsonb_build_object('outlet_id', a, 'kind', 'in', 'note', 'kiểm thử'));
  perform t.throws(format('select fn_check_attendance(%L)', jsonb_build_object('outlet_id', a, 'kind', 'out')), 'chưa tới giờ mở thì chưa chấm ra', 'mở từ');
  perform t.throws(format('select fn_post_day_end(%L)', jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'cash_counted_vnd', 0)), 'chưa tới giờ mở thì chưa ghi cuối ngày hôm nay', 'mở từ');
  perform t.ok((fn_attendance_settings(a)->>'checkout_open') = '23:59' and (fn_attendance_settings(a)->>'day_end_open') = '23:59', 'giờ mở trả về cho app');
end $$;
rollback;
