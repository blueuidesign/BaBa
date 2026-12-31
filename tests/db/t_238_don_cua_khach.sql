-- 0238 Các đơn của một khách: đủ đơn, đủ món, đơn hủy không có, đơn tặng có dấu, nhân viên chỉ thấy chi nhánh mình.
begin;
do $$
declare f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; ad uuid := (f->>'admin')::uuid; st uuid := (f->>'staff')::uuid;
        p1 uuid; p2 uuid; k uuid; o1 uuid; o2 uuid; o3 uuid; o4 uuid; r jsonb; x jsonb; ln jsonb; n int;
begin
  select pr.id into p1 from products pr where pr.org_id = org and pr.status = 'active' and not coalesce(pr.is_custom, false) and current_price(a, pr.id, vn_today()) is not null and current_price(b, pr.id, vn_today()) is not null order by pr.code limit 1;
  select pr.id into p2 from products pr where pr.org_id = org and pr.status = 'active' and not coalesce(pr.is_custom, false) and pr.id <> p1 and current_price(a, pr.id, vn_today()) is not null order by pr.code limit 1;
  ln := jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 2), jsonb_build_object('product_id', p2, 'qty', 1));
  perform t.login(ad);
  o1 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'Khách 238'))->>'id')::uuid;
  select customer_id into k from orders where id = o1;
  ln := jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 1));
  o2 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'Khách 238', 'customer_id', k))->>'id')::uuid;
  update orders set is_gift = true where id = o2;
  o3 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'Khách 238', 'customer_id', k))->>'id')::uuid;
  perform fn_reverse_order(o3, 'ghi nhầm');
  o4 := (fn_post_order(jsonb_build_object('outlet_id', b, 'client_id', gen_random_uuid(), 'lines', ln, 'customer_name', 'Khách 238', 'customer_id', k))->>'id')::uuid;
  update products set merged_into = p2 where id = p1;

  r := fn_customer(k, a, true);
  perform t.eq(jsonb_array_length(r->'orders'), 3, 'chủ thấy cả hai chi nhánh, đơn hủy không có');
  select e into x from jsonb_array_elements(r->'orders') e where e->>'id' = o1::text;
  perform t.eq((select sum((l->>'qty')::int)::int from jsonb_array_elements(x->'lines') l), 3, 'đủ số phần');
  perform t.eq((x->>'total_vnd')::int, (select total_vnd::int from orders where id = o1), 'đúng tiền của đơn');
  perform t.eq((select count(distinct l->>'dish')::int from jsonb_array_elements(x->'lines') l), 1, 'món đã gộp tính chung tên');
  perform t.eq((select count(distinct l->>'name')::int from jsonb_array_elements(x->'lines') l), 2, 'trong đơn vẫn ghi tên món lúc bán');
  perform t.ok((select (e->>'is_gift')::boolean from jsonb_array_elements(r->'orders') e where e->>'id' = o2::text), 'đơn tặng có dấu');
  select count(*)::int into n from jsonb_array_elements(r->'orders') e where not (e->>'is_gift')::boolean;
  perform t.eq(n, (select sum((e->>'orders')::int)::int from jsonb_array_elements(r->'outlets') e), 'bằng số đơn ở danh sách khách');
  perform t.eq(jsonb_array_length(r->'recent'), 3, 'bản app cũ vẫn đọc được recent');

  perform t.login(st);
  r := fn_customer(k, a, true);
  perform t.ok(jsonb_array_length(r->'orders') = 2 and not exists (select 1 from jsonb_array_elements(r->'orders') e where e->>'outlet_id' <> a::text), 'nhân viên chỉ thấy đơn chi nhánh mình');
end $$;
rollback;
