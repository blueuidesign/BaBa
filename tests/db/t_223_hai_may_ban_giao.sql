-- 0223: hai máy cùng bàn giao một lần tiền; hai máy cùng sửa báo cáo cuối ngày
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ow uuid := (f->>'owner')::uuid; d0 date := vn_today(); de uuid; g int := 325000; q jsonb;
begin
  perform t.login(ow);
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', d0, 'lines', '[]'::jsonb, 'cash_counted_vnd', g, 'cash_diff_reason', 'Không rõ'))->>'id')::uuid;
  q := jsonb_build_object('outlet_id', a, 'counted_vnd', g, 'keep_vnd', 200000, 'expected_seen', g, 'short_reason', 'Không rõ');
  -- phần lệch lúc đếm không đổi số lẽ ra trong két khi đếm thừa
  perform fn_declare_cash_handover(q || jsonb_build_object('client_id', gen_random_uuid()));
  perform t.throws(format('select fn_declare_cash_handover(%L)', q || jsonb_build_object('client_id', gen_random_uuid())), 'máy thứ hai còn nhìn số cũ thì không ghi thêm lần nữa');
  perform t.eq((select count(*) from cash_handovers where outlet_id = a and business_date = d0)::int, 1, 'chỉ một lần bàn giao');
  perform fn_declare_cash_handover(q || jsonb_build_object('client_id', gen_random_uuid(), 'counted_vnd', 200000, 'keep_vnd', 100000, 'expected_seen', 200000));
  perform t.eq((select count(*) from cash_handovers where outlet_id = a and business_date = d0)::int, 2, 'nhìn đúng số mới thì bàn giao tiếp được');
  perform fn_edit_day_end(de, jsonb_build_object('client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', g + 5000, 'cash_diff_reason', 'Không rõ'));
  perform t.throws(format('select fn_edit_day_end(%L, %L)', de, jsonb_build_object('client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', g, 'cash_diff_reason', 'Không rõ')), 'máy khác đã sửa trước thì bản sửa sau bị từ chối');
end $$;
rollback;
