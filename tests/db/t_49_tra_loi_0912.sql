-- 0123 (Tùng 09/12/2026 16:36): báo chấm trễ gửi bếp; tỷ lệ nấu chỉ admin; lương giờ; đồ cấp đông quá 30 ngày; đánh dấu đã sao chép báo cáo
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; org uuid := (f->>'org')::uuid; k uuid; raw uuid; fz uuid; s uuid := (f->>'staff')::uuid; r jsonb;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử 0123', 'KITCHEN');
  update outlets set kitchen_id = k where id = a;

  -- 1. Chấm vào trễ ở chi nhánh A: thông báo nằm ở bếp, có tên chi nhánh, link mở Bảng công của A
  perform t.logout();
  insert into attendance_events (outlet_id, user_id, business_date, kind, at, note)
  values (a, s, vn_today(), 'in', (vn_today() + time '06:30') at time zone 'Asia/Ho_Chi_Minh', 'kẹt xe');
  perform t.eq((select count(*)::int from notifications where outlet_id = k and kind = 'attendance_late'), 1, 'báo chấm vào trễ gửi bếp');
  perform t.eq((select count(*)::int from notifications where outlet_id = a and kind = 'attendance_late'), 0, 'không báo ở chi nhánh');
  perform t.ok((select title like (select name from outlets where id = a) || ': %' from notifications where outlet_id = k and kind = 'attendance_late'), 'tiêu đề có tên chi nhánh');
  perform t.eq((select link from notifications where outlet_id = k and kind = 'attendance_late'), '/bang-cong?o=' || a, 'link Bảng công của chi nhánh');

  -- 18. Lương giờ mặc định 30.000, chủ sửa được ở Thiết lập
  perform t.login((f->>'owner')::uuid);
  perform t.eq((fn_attendance_settings(a)->>'hourly_wage_vnd')::int, 30000, 'lương giờ mặc định 30.000');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'attendance.hourly_wage_vnd', 'value', '32000'));
  perform t.eq((fn_org_settings(a)->'attendance'->>'hourly_wage_vnd')::int, 32000, 'chủ sửa lương giờ');

  -- 6. Tỷ lệ nấu: chủ không sửa được, admin sửa được
  perform t.logout();
  select id into raw from ingredients where org_id = org and cooked_of is null and frozen_of is null and grp = 'main' order by code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = org;
  perform t.login((f->>'owner')::uuid);
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"cook_ratio:%s","value":"1.2"}')$q$, a, raw), 'chủ không sửa tỷ lệ nấu', 'Chỉ admin');
  perform t.login((f->>'admin')::uuid);
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'cook_ratio:' || raw, 'value', '1.2'));
  perform t.eq((select cook_ratio from ingredients where id = raw), 1.2::numeric, 'admin sửa tỷ lệ nấu');

  -- 9. Đồ cấp đông nhận 40 ngày trước: Cần xử lý của bếp có dòng, việc nền báo một lần
  perform t.logout();
  insert into ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, sort_order, frozen_of)
  values (org, 'T0123_DONG', 'Thử (cấp đông)', 'made', 'g', 'g', 1, 'made', 0, raw) returning id into fz;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  values (k, fz, 100, 'transfer_in', 'stock_transfers', gen_random_uuid(), vn_today() - 40),
         (k, fz, 50, 'transfer_in', 'stock_transfers', gen_random_uuid(), vn_today() - 3);
  perform t.login((f->>'admin')::uuid);
  r := fn_attention(vn_today());
  perform t.eq((select count(*)::int from jsonb_array_elements(r->'items') x where x->>'kind' = 'han' and (x->>'outlet_id')::uuid = k), 1, 'Cần xử lý: một lô cấp đông quá 30 ngày');
  perform t.logout();
  perform fn_job_ops_reminders();
  perform fn_job_ops_reminders();
  perform t.eq((select count(*)::int from notifications where outlet_id = k and dedupe_key like 'frozen-old-%'), 1, 'báo chủ bếp một lần cho lô cũ');

  -- 7. Đánh dấu đã sao chép: không có báo cáo thì báo lỗi
  perform t.login(s);
  perform t.throws(format($q$select fn_mark_report_copied('{"day_end_id":"%s"}')$q$, gen_random_uuid()), 'không có báo cáo thì báo lỗi', 'Không tìm thấy');
end $$;
rollback;
