-- 0178 (Tùng 15/12 11:36, 12:08): xem lại Dán tem, Chụp ảnh cơ sở theo ngày.
-- Mỗi ngày một dòng, mới nhất trên; bỏ lần đã hoàn tác; ảnh đã gỡ không tính; có ca hay không; nhân viên chỉ xem chi nhánh mình; bếp rỗng.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
        md uuid := t.product('md'); r jsonb; d jsonb; l1 jsonb; card uuid; k uuid; t0 date := vn_today();
begin
  insert into org_attendance_settings (org_id) select id from orgs on conflict do nothing;

  -- Dán tem
  perform t.login(st);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
    jsonb_build_object('product_id', md, 'qty', 3), jsonb_build_object('product_id', md, 'qty', 2, 'container', 'coc'))));
  l1 := fn_post_label(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cups', 4, 'bottles', 10));
  perform fn_post_label(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cups', 1, 'bottles', 2));
  perform fn_reverse_label((l1->>'id')::uuid, 'gõ nhầm');
  r := fn_label_days(a, t0 - 2, t0);
  perform t.eq(r->'days'->0->>'date', t0::text, 'ngày mới nhất đứng đầu');
  d := r->'days'->0;
  perform t.eq((d->>'cups')::int, 1, 'tổng ly bỏ lần đã hoàn tác');
  perform t.eq((d->>'bottles')::int, 2, 'tổng chai bỏ lần đã hoàn tác');
  perform t.eq((d->>'sold_cups')::int, 2, 'đã bán 2 ly');
  perform t.eq((d->>'sold_bottles')::int, 3, 'đã bán 3 chai');
  perform t.eq((d->>'entries')::int, 2, 'hai lần ghi');
  perform t.eq((d->>'undone')::int, 1, 'một lần đã hoàn tác');
  perform t.eq((d->>'shift')::boolean, false, 'chưa ai chấm công: không có ca');
  if t0 - 2 >= date '2026-12-10' then
    perform t.eq(jsonb_array_length(r->'days'), 3, 'ba ngày, kể cả ngày không có bản ghi');
    perform t.eq((r->'days'->1->>'entries')::int, 0, 'hôm qua chưa ghi');
  end if;
  perform t.eq(jsonb_array_length(fn_label_days(a, date '2026-11-01', date '2026-12-09')->'days'), 0, 'trước 10/12 không có ngày nào');
  perform t.throws(format('select fn_label_days(%L, %L, %L)', a, t0 - 70, t0), 'quá 62 ngày bị từ chối', 'tối đa 62');
  perform t.throws(format('select fn_label_days(%L, %L, %L)', b, t0, t0), 'nhân viên không xem cơ sở khác', 'quyền');
  perform t.throws(format('select fn_photo_days(%L, %L, %L)', b, t0, t0), 'nhân viên không xem ảnh cơ sở khác', 'quyền');
  perform t.logout();
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (a, st, t0, 'in');
  perform t.login(st);
  perform t.eq((fn_label_days(a, t0, t0)->'days'->0->>'shift')::boolean, true, 'có người chấm vào: có ca');

  -- Ảnh cơ sở
  r := fn_photo_days(a, t0, t0);
  perform t.eq((r->'days'->0->>'count')::int, 0, 'chưa chụp: 0 ảnh');
  perform t.ok(r->'days'->0->>'done_at' is null, 'chưa chụp: chưa xong');
  perform fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'quay', 'path', a::text || '/d/1.jpg', 'client_id', gen_random_uuid()));
  perform fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'quay', 'path', a::text || '/d/1b.jpg', 'client_id', gen_random_uuid()));
  perform fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'bang_hieu', 'path', a::text || '/d/2.jpg', 'client_id', gen_random_uuid()));
  card := (fn_add_outlet_photo(jsonb_build_object('outlet_id', a, 'kind', 'card', 'path', a::text || '/d/3.jpg', 'client_id', gen_random_uuid()))->>'id')::uuid;
  d := fn_photo_days(a, t0, t0)->'days'->0;
  perform t.ok(d->>'done_at' is not null, 'đủ quầy và bảng hiệu: xong');
  perform t.eq((d->>'count')::int, 3, 'ba loại ảnh đang dùng');
  perform t.eq(d->>'quay', a::text || '/d/1b.jpg', 'ảnh quầy là ảnh mới nhất');
  perform t.eq(d->>'bang_hieu', a::text || '/d/2.jpg', 'ảnh bảng hiệu');
  perform t.logout();
  perform t.login(ow);
  perform fn_remove_outlet_photo(card, 'chụp nhầm');
  perform t.eq((fn_photo_days(a, t0, t0)->'days'->0->>'count')::int, 2, 'ảnh đã gỡ không tính');
  perform t.logout();

  -- Bếp không có hai bước này
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử xem lại', 'KITCHEN');
  perform t.eq(jsonb_array_length(fn_label_days(k, t0, t0)->'days'), 0, 'bếp: không có ngày dán tem');
  perform t.eq(jsonb_array_length(fn_photo_days(k, t0, t0)->'days'), 0, 'bếp: không có ngày ảnh');
end $$;
rollback;
