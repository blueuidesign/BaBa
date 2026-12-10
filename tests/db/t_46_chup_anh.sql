-- Chụp ảnh cơ sở (0118): 3 ảnh, đủ thì xong; chụp sau 07:15 báo chủ; chưa chụp hiện ở Cần xử lý; đúng cơ sở; bếp không chụp
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; r jsonb; k uuid; n int;
begin
  insert into org_attendance_settings (org_id) select id from orgs on conflict do nothing;
  perform t.login(st);
  perform t.throws(format($q$select fn_add_outlet_photo('{"outlet_id":"%s","kind":"quay","path":"%s/x.jpg"}')$q$, a, f->>'b'), 'ảnh sai cơ sở bị chặn', 'không đúng cơ sở');
  perform t.throws(format($q$select fn_add_outlet_photo('{"outlet_id":"%s","kind":"khac","path":"%s/x.jpg"}')$q$, a, a), 'loại ảnh lạ bị chặn', 'Loại ảnh');
  r := fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'quay', 'path', a::text || '/d/1.jpg', 'client_id', gen_random_uuid()));
  perform t.ok(not (r->>'done')::boolean, '1 ảnh: chưa xong');
  perform fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'quay', 'path', a::text || '/d/1b.jpg', 'client_id', gen_random_uuid()));
  perform t.logout(); update org_attendance_settings set photo_until = '00:00'; perform t.login(st);
  -- 0140 (Tùng 10/12 11:17): quầy và bảng hiệu bắt buộc, card không bắt buộc
  r := fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'bang_hieu', 'path', a::text || '/d/2.jpg', 'client_id', gen_random_uuid()));
  perform t.ok((r->>'done')::boolean, 'có quầy và bảng hiệu: xong, không cần ảnh card');
  r := fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'card', 'path', a::text || '/d/3.jpg', 'client_id', gen_random_uuid()));
  perform t.ok((r->>'done')::boolean, 'chụp thêm card vẫn là xong');
  r := fn_outlet_photos(a);
  perform t.eq(r->'photos'->'quay'->>'path', a::text || '/d/1b.jpg', 'chụp lại: dùng ảnh mới nhất');
  perform t.logout();
  perform t.eq((select count(*)::int from notifications where outlet_id = a and dedupe_key like 'photo-late-%' and audience = 'managers'), 1, 'chụp sau hạn: báo chủ');

  -- Cần xử lý: có chấm công hôm nay, chụp trễ
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (a, st, vn_today(), 'in');
  perform t.login((f->>'owner')::uuid);
  if vn_today() >= date '2026-12-10' then  -- bước Chụp ảnh tính từ 10/12
    perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'kind' = 'anh' and (x->>'outlet_id')::uuid = a), 'chụp trễ hiện ở Cần xử lý');
  end if;
  perform t.logout();

  -- Bếp không chụp
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử ảnh', 'KITCHEN');
  perform t.throws(format($q$select fn_add_outlet_photo('{"outlet_id":"%s","kind":"quay","path":"%s/x.jpg"}')$q$, k, k), 'bếp không chụp ảnh cơ sở', 'Bếp không');
end $$;
rollback;
-- 0121: nhân viên thấy việc cần xử lý của cơ sở mình (chấm vào trễ), không thấy cơ sở khác
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; st uuid := (f->>'staff')::uuid;
begin
  insert into org_attendance_settings (org_id) select id from orgs on conflict do nothing;
  insert into attendance_events (outlet_id, user_id, business_date, kind, at, note) values
    (a, st, vn_today(), 'in', (vn_today() + time '06:30') at time zone 'Asia/Ho_Chi_Minh', 'kẹt xe'),
    (b, (f->>'owner')::uuid, vn_today(), 'in', (vn_today() + time '06:40') at time zone 'Asia/Ho_Chi_Minh', 'trễ');
  perform t.login(st);
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'kind' = 'cong' and (x->>'outlet_id')::uuid = a), 'nhân viên thấy chấm vào trễ ở cơ sở mình');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where (x->>'outlet_id')::uuid = b), 'nhân viên không thấy cơ sở khác');
end $$;
rollback;
