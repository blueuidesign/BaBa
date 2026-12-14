-- Thiết lập (0106): đọc đủ nhóm số, sửa trong khoảng cho phép và ghi lịch sử, nhân viên không sửa được, chỉ admin bật dùng bếp, danh sách hộp
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; ad uuid := (f->>'admin')::uuid;
  s jsonb; bid uuid; n int; kx uuid; ky uuid;
begin
  perform t.login(st);
  s := fn_org_settings(a);
  perform t.ok(not (s->>'can_edit')::boolean, 'nhân viên chỉ xem thiết lập');
  perform t.ok(s->'kitchen' ? 'cooked_sell_days' and s->'attendance' ? 'checkin_deadline' and s->'cash' ? 'keep_vnd', 'đủ ba nhóm số');
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"kitchen.low_cups","value":"2"}')$q$, a), 'nhân viên không sửa được', 'Chỉ admin và chủ');

  perform t.login(ow);
  perform t.ok((fn_org_settings(a)->>'can_edit')::boolean, 'chủ cơ sở sửa được');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'kitchen.low_cups', 'value', '2'));
  perform t.eq((select low_cups from org_kitchen_settings where org_id = (f->>'org')::uuid), 2, 'đổi mốc sắp hết thành 2 ly');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'attendance.checkin_deadline', 'value', '06:15'));
  perform t.eq((fn_org_settings(a)->'attendance'->>'checkin_deadline'), '06:15', 'đổi giờ chấm vào');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'kitchen.diff_min_g', 'value', '2,5'));
  perform t.eq((select diff_min_g from org_kitchen_settings where org_id = (f->>'org')::uuid), 2.5, 'nhận dấu phẩy thập phân');
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"kitchen.plan_days","value":"40"}')$q$, a), 'ngoài khoảng thì từ chối', 'Số phải từ');
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"kitchen.low_cups","value":"1.5"}')$q$, a), 'số nguyên', 'số nguyên');
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"attendance.work_end","value":"25:00"}')$q$, a), 'giờ sai dạng', 'HH:MM');
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"orgs.name","value":"x"}')$q$, a), 'khóa lạ bị từ chối', 'Không có mục');
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"sells_cooked:%s","value":"true"}')$q$, a, b), 'chủ không bật dùng bếp được', 'Chỉ admin');
  select count(*) into n from org_settings_log where org_id = (f->>'org')::uuid and key not like 'cook_ratio:%'; -- 0174 ghi sẵn tỷ lệ thanh long
  perform t.eq(n, 3, 'mỗi lần đổi ghi một dòng lịch sử');
  perform t.eq((select old_value || '>' || new_value from org_settings_log where key = 'kitchen.low_cups'), '1>2', 'lịch sử có số cũ và số mới');

  -- Danh sách hộp
  perform fn_save_box(jsonb_build_object('outlet_id', a, 'name', 'Hộp vuông lớn', 'tare_g', '110'));
  select id into bid from org_boxes where name = 'Hộp vuông lớn';
  perform fn_save_box(jsonb_build_object('outlet_id', a, 'id', bid, 'name', 'Hộp vuông lớn', 'tare_g', '112'));
  perform t.eq((select tare_g from org_boxes where name = 'Hộp vuông lớn' and status = 'active'), 112::numeric, 'sửa hộp: dòng mới có số mới');
  perform t.eq((select status from org_boxes where id = bid), 'retired', 'sửa hộp: dòng cũ ngừng dùng, không xóa');
  perform t.throws(format($q$select fn_save_box('{"outlet_id":"%s","name":"","tare_g":"10"}')$q$, a), 'hộp phải có tên', 'Cần tên hộp');
  perform t.eq(jsonb_array_length(fn_org_settings(a)->'boxes'), 1, 'chỉ hiện hộp đang dùng');

  perform t.login(ad);
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'sells_cooked:' || b, 'value', 'true'));
  perform t.ok((select sells_cooked from outlets where id = b), 'admin bật chi nhánh dùng bếp');
  -- 0117: gắn chi nhánh với bếp; bếp khác không thấy chi nhánh này trong kế hoạch
  kx := fn_create_outlet('Bếp kiểm thử gắn', 'KITCHEN');
  ky := fn_create_outlet('Bếp kiểm thử khác', 'KITCHEN');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'kitchen_of:' || b, 'value', kx));
  perform t.eq((select kitchen_id from outlets where id = b), kx, 'admin gắn chi nhánh với bếp');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_kitchen_stock(kx)->'branches') x where (x->>'id')::uuid = b), 'bếp được gắn thấy chi nhánh');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_kitchen_stock(ky)->'branches') x where (x->>'id')::uuid = b), 'bếp khác không thấy chi nhánh');
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"kitchen_of:%s","value":"%s"}')$q$, a, b, a), 'chỉ gắn được với bếp', 'Chọn một bếp');
  perform t.logout();
end $$;
rollback;
-- 0122: tỷ lệ nấu từng loại hạt
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; raw uuid; s jsonb;
begin
  select id into raw from ingredients where cooked_at_kitchen and status = 'active' limit 1;
  perform t.login((f->>'owner')::uuid);
  s := fn_org_settings(a);
  perform t.ok(exists (select 1 from jsonb_array_elements(s->'cook_items') x where (x->>'id')::uuid = raw and (x->>'cook_ratio')::numeric = 1), 'mặc định 1:1');
  -- 0123 (Tùng 09/12 16:36): tỷ lệ nấu chỉ admin đặt
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"cook_ratio:%s","value":"2"}')$q$, a, raw), 'chủ không sửa tỷ lệ nấu', 'Chỉ admin');
  perform t.login((f->>'admin')::uuid);
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'cook_ratio:' || raw, 'value', '2,3'));
  perform t.eq((select cook_ratio from ingredients where id = raw), 2.3::numeric, 'admin sửa tỷ lệ 2,3');
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"cook_ratio:%s","value":"9"}')$q$, a, raw), 'tỷ lệ ngoài khoảng bị chặn', '0,1 đến 5');
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"cook_ratio:%s","value":"1"}')$q$, a, raw), 'nhân viên không sửa tỷ lệ', 'Chỉ admin');
end $$;
rollback;
