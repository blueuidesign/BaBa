-- Nhóm Buffet (0151): 4 loại phổ thông mới hiện trong Buffet; admin gắn, bỏ nhóm ở Thiết lập; chủ cơ sở không sửa được; ghi lịch sử
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; opt jsonb; s jsonb; hs uuid; card uuid;
begin
  -- Đậu đen (u_f07d2f0a) chỉ có ở production (tạo từ app), database kiểm thử có 3 loại còn lại
  perform t.eq((select count(*)::int from ingredients where code in ('gao_lut', 'dau_phong', 'khoai') and buffet_tier = 'regular'), 3,
               'gạo lứt, đậu phộng, khoai lang mật là phổ thông');
  perform t.ok(not exists (select 1 from ingredients where code in ('u_f07d2f0a', 'gao_lut', 'dau_phong', 'khoai') and status = 'active' and buffet_tier is distinct from 'regular'),
               'không loại nào trong 4 loại còn thiếu nhóm');
  perform t.login((f->>'staff')::uuid);
  opt := fn_buffet_options(a);
  perform t.ok(exists (select 1 from jsonb_array_elements(opt->'ingredients') x where x->>'name' = 'Gạo lứt' and x->>'tier' = 'regular'), 'Buffet hiện Gạo lứt');
  perform t.ok(exists (select 1 from jsonb_array_elements(opt->'ingredients') x where x->>'name' = 'Gạo lứt' and (x->>'seed')::boolean), 'Gạo lứt là hạt (0152)');
  perform t.ok(exists (select 1 from jsonb_array_elements(opt->'ingredients') x where x->>'name' = 'Bí đỏ' and not (x->>'seed')::boolean), 'Bí đỏ không phải hạt (0152)');
  perform t.eq((select count(*)::int from ingredients where is_seed), 8, '8 loại hạt ở database kiểm thử (đậu đen chỉ có ở production)');

  -- Hạt sen ngừng dùng từ 0183; bật lại trong giao dịch kiểm thử để thử gắn, bỏ nhóm (rollback ở cuối)
  update ingredients set status = 'active' where code = 'hat_sen';
  select id into hs from ingredients where code = 'hat_sen';
  perform t.login((f->>'owner')::uuid);
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"buffet_tier:%s","value":"regular"}')$q$, a, hs), 'chủ cơ sở không sửa nhóm Buffet', 'Chỉ admin');

  perform t.login((f->>'admin')::uuid);
  s := fn_org_settings(a);
  perform t.ok(exists (select 1 from jsonb_array_elements(s->'buffet_items') x where (x->>'id')::uuid = hs and x->'tier' = 'null'::jsonb), 'Thiết lập liệt kê Hạt sen chưa có nhóm');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'buffet_tier:' || hs, 'value', 'premium'));
  perform t.eq((select buffet_tier from ingredients where id = hs), 'premium', 'admin gắn Hạt sen cao cấp');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_buffet_options(a)->'ingredients') x where (x->>'ingredient_id')::uuid = hs), 'Buffet hiện Hạt sen');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'buffet_tier:' || hs, 'value', ''));
  perform t.ok((select buffet_tier is null from ingredients where id = hs), 'bỏ Hạt sen khỏi Buffet');
  perform t.eq((select old_value || '>' || coalesce(new_value, 'bỏ') from org_settings_log where key = 'buffet_tier:' || hs and new_value is null), 'premium>bỏ', 'lịch sử có số cũ và số mới');
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"buffet_tier:%s","value":"vip"}')$q$, a, hs), 'giá trị lạ bị từ chối', 'Nhóm Buffet phải là');
  select id into card from ingredients where code = 'card_trang';
  perform t.throws(format($q$select fn_set_org_setting('{"outlet_id":"%s","key":"buffet_tier:%s","value":"regular"}')$q$, a, card), 'vật tư không gắn được', 'Chọn một nguyên liệu khô');
end $$;
rollback;
