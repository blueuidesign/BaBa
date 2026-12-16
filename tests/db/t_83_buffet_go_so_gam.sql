-- Buffet gõ số gam (0179, Tùng 16/12/2026 G1–G6): số nguyên 1–200 g lưu được; số lẻ, quá 200 g bị chặn
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; bf uuid := t.product('buffet');
  dieu uuid; r jsonb; s0 numeric; ok boolean;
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

  ok := false;
  begin
    perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
          jsonb_build_object('product_id', bf, 'qty', 1, 'price', 30000, 'custom', jsonb_build_array(
            jsonb_build_object('ingredient_id', dieu, 'qty', 201))))));
  exception when others then ok := sqlerrm like '%tối đa 200 g%';
  end;
  perform t.ok(ok, '201 g bị chặn');

  ok := false;
  begin
    perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
          jsonb_build_object('product_id', bf, 'qty', 1, 'price', 30000, 'custom', jsonb_build_array(
            jsonb_build_object('ingredient_id', dieu, 'qty', 12.5))))));
  exception when others then ok := sqlerrm like '%số nguyên%';
  end;
  perform t.ok(ok, '12,5 g bị chặn');
end $$;
rollback;
