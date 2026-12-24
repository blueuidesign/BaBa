-- Buffet gõ số gam (0179, Tùng 16/12/2026 G1–G6): số gam gõ vào lưu và trừ kho đúng.
-- Từ 0209 (Tùng 24/12) database không chặn quá 200 g nữa, chỉ màn Buffet chặn
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; bf uuid := t.product('buffet');
  dieu uuid; r jsonb; s0 numeric;
begin
  select id into dieu from ingredients where code = 'dieu';
  perform t.login((f->>'staff')::uuid);

  s0 := t.stock(a, 'dieu');
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
        jsonb_build_object('product_id', bf, 'qty', 1, 'price', 30000, 'custom', jsonb_build_array(
          jsonb_build_object('ingredient_id', dieu, 'qty', 37))))));
  perform t.eq(s0 - t.stock(a, 'dieu'), 37::numeric, 'gõ 37 g: trừ kho đúng 37 g');
  perform t.eq((r->>'total_vnd')::int, 30000, 'giá không đổi theo gam');

  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
        jsonb_build_object('product_id', bf, 'qty', 1, 'price', 30000, 'custom', jsonb_build_array(
          jsonb_build_object('ingredient_id', dieu, 'qty', 200))))));
  perform t.eq((r->>'total_vnd')::int, 30000, '200 g vẫn lưu được');

  s0 := t.stock(a, 'dieu');
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
        jsonb_build_object('product_id', bf, 'qty', 1, 'price', 30000, 'custom', jsonb_build_array(
          jsonb_build_object('ingredient_id', dieu, 'qty', 201))))));
  perform t.eq(s0 - t.stock(a, 'dieu'), 201::numeric, '201 g: database không chặn, trừ kho đúng 201 g');
end $$;
rollback;
