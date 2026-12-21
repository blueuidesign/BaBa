-- 0187: "Ảnh mỗi lần chấm" là công tắc chụp ảnh khi chấm ra; chỉ admin đổi được, chủ cơ sở và nhân viên bị chặn
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ow uuid := (f->>'owner')::uuid; ad uuid := (f->>'admin')::uuid; st uuid := (f->>'staff')::uuid;
begin
  perform t.login(ad);
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'attendance.photos_per_check', 'value', '0'));
  perform t.eq((fn_org_settings(a)->'attendance'->>'photos_per_check'), '0', 'admin tắt chụp ảnh khi chấm ra');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'attendance.photos_per_check', 'value', '2'));
  perform t.eq((fn_org_settings(a)->'attendance'->>'photos_per_check'), '2', 'admin bật lại');

  perform t.login(ow);
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"attendance.photos_per_check","value":"0"}')$q$, a), 'chủ cơ sở không đổi được', 'Chỉ admin');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'attendance.checkout_deadline', 'value', '11:35'));
  perform t.eq((fn_org_settings(a)->'attendance'->>'checkout_deadline'), '11:35', 'chủ vẫn sửa được mốc giờ khác');

  perform t.login(st);
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"attendance.photos_per_check","value":"0"}')$q$, a), 'nhân viên không đổi được', 'Chỉ admin');
  perform t.logout();
end $$;
rollback;
