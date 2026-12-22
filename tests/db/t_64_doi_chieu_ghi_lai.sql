-- 0146: kiểm đối chiếu khi ghi lại báo cáo cuối ngày đã lưu không trừ chai hủy hai lần
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); sy uuid; c jsonb; e1 numeric; e2 numeric; lines jsonb;
begin
  update outlets set sells_cooked = true where id = a;
  select id into sy from ingredients where code = 'syrup' and org_id = (f->>'org')::uuid;
  update ingredients set day_end_weigh = true where id = sy;  -- 0193 bỏ syrup khỏi bước cân; bài này mượn syrup để kiểm phép tính
  lines := jsonb_build_array(jsonb_build_object('product_id', md, 'left_qty', 0, 'waste_qty', 1));
  perform t.login((f->>'owner')::uuid);
  perform fn_post_count(jsonb_build_object('outlet_id', a, 'reason', 'Có sẵn syrup', 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', sy, 'qty_actual', 1000))));
  perform t.logout();
  perform t.login((f->>'staff')::uuid);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 1))));
  c := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'business_date', vn_today(), 'lines', lines,
        'weighs', t.weigh_rest(a, jsonb_build_array(jsonb_build_object('ingredient_id', sy, 'gross', 0, 'tare', 0)))));
  e1 := (select (x->>'expected_qty')::numeric from jsonb_array_elements(c) x where (x->>'ingredient_id')::uuid = sy);
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 0, 'lines', lines,
        'weighs', t.weigh_rest(a, jsonb_build_array(jsonb_build_object('ingredient_id', sy, 'gross', e1, 'tare', 0)))));
  perform t.logout();
  -- Ghi lại (chủ cơ sở sửa) với cùng chai hủy: lẽ ra còn phải như lần đầu, không trừ chai hủy thêm lần nữa
  perform t.login((f->>'owner')::uuid);
  c := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'business_date', vn_today(), 'lines', lines,
        'weighs', t.weigh_rest(a, jsonb_build_array(jsonb_build_object('ingredient_id', sy, 'gross', 0, 'tare', 0)))));
  e2 := (select (x->>'expected_qty')::numeric from jsonb_array_elements(c) x where (x->>'ingredient_id')::uuid = sy);
  perform t.logout();
  perform t.ok(e1 is not null, 'có dòng đối chiếu để so');
  perform t.eq(e2, e1, 'ghi lại: lẽ ra còn giống lần ghi đầu');
end $$;
rollback;
