-- Buffet nhiều chai giống nhau trong một dòng (BF06, 07/12/2026): qty 3 thì tiền, trừ kho, số phần gấp 3; nguyên liệu lưu cho 1 chai;
-- giá vốn mỗi chai bằng dòng qty 1; giảm giá theo phần tính đủ 3 phần
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; bf uuid := t.product('buffet');
  dau uuid; dieu uuid; r jsonb; r1 jsonb; l uuid; l1 uuid; s0 numeric; s1 numeric;
begin
  select id into dau from ingredients where code = 'dau_do'; select id into dieu from ingredients where code = 'dieu';
  perform t.login((f->>'staff')::uuid);

  s0 := t.stock(a, 'dieu');
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
        jsonb_build_object('product_id', bf, 'qty', 3, 'price', 30000, 'custom', jsonb_build_array(
          jsonb_build_object('ingredient_id', dau, 'qty', 20), jsonb_build_object('ingredient_id', dieu, 'qty', 20))))));
  s1 := t.stock(a, 'dieu');
  perform t.eq((r->>'total_vnd')::int, 90000, '3 chai × 30.000');
  select id into l from order_lines where order_id = (r->>'id')::uuid;
  perform t.eq((select qty from order_lines where id = l), 3, 'một dòng, số lượng 3');
  perform t.eq((select qty from order_line_items where order_line_id = l and ingredient_id = dieu), 20::numeric, 'nguyên liệu lưu cho 1 chai');
  perform t.eq(s0 - s1, 60::numeric, 'trừ kho hạt điều 3 × 20 g');

  r1 := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
        jsonb_build_object('product_id', bf, 'qty', 1, 'price', 30000, 'custom', jsonb_build_array(
          jsonb_build_object('ingredient_id', dau, 'qty', 20), jsonb_build_object('ingredient_id', dieu, 'qty', 20))))));
  select id into l1 from order_lines where order_id = (r1->>'id')::uuid;
  perform t.eq((select unit_cost_vnd from order_lines where id = l), (select unit_cost_vnd from order_lines where id = l1), 'giá vốn mỗi chai như dòng 1 chai');

  -- Giảm 5.000 đ mỗi phần: đủ 3 phần
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'discount_kind', 'per_part', 'discount_amount', 5000, 'lines', jsonb_build_array(
        jsonb_build_object('product_id', bf, 'qty', 3, 'price', 30000, 'container', 'coc', 'custom', jsonb_build_array(jsonb_build_object('ingredient_id', dieu, 'qty', 25))))));
  perform t.eq((r->>'total_vnd')::int, 75000, 'giảm 5.000 đ × 3 phần');
end $$;
rollback;
