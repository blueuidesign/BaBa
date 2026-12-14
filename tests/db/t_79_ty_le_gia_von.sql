-- 0174, 0175: tỷ lệ sẵn dùng/gốc vào giá vốn món, giá đồ đã nấu trong kho, trừ kho hàng tươi theo gam mua về; đơn cũ giữ số cũ ở cột riêng
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); dd uuid; tl uuid; cooked uuid;
  d jsonb; base int; prod uuid; q numeric; oid uuid; bal numeric; org uuid := (f->>'org')::uuid;
begin
  select id into dd from ingredients where code = 'dau_do' and org_id = org;
  select id into tl from ingredients where code = 'thanh_long' and org_id = org;
  perform t.eq((select cook_ratio from ingredients where id = tl), 0.65::numeric, 'thanh long tỷ lệ 0,65');
  perform t.ok(exists (select 1 from information_schema.columns where table_name = 'order_lines' and column_name = 'unit_cost_before_0174'), 'có cột giữ giá vốn cũ');

  -- Giá vốn món: gam sẵn dùng × giá gốc ÷ tỷ lệ
  update ingredients set cook_ratio = 1 where id = dd;
  base := (fn_unit_cost_detail(md, 'chai', vn_today())->>'ingredients')::int;
  perform t.eq(base, 3720, 'tỷ lệ 1: Mầm Đỏ 60 g × 62 đ như cũ');
  update ingredients set cook_ratio = 2.2 where id = dd;
  d := fn_unit_cost_detail(md, 'chai', vn_today());
  perform t.eq((d->>'ingredients')::int, round(60 * 62 / 2.2)::int, 'tỷ lệ 2,2: 60 g sẵn dùng × 62 ÷ 2,2');
  perform t.eq((d->>'total')::int, fn_unit_cost(md, 'chai', vn_today()), 'hai hàm giá vốn cùng một số');
  perform t.eq((d->>'ingredients')::int + (d->>'syrup')::int + (d->>'packaging')::int, (d->>'total')::int, 'tổng = nguyên liệu + syrup + bao bì');

  -- Đồ đã nấu trong kho: giá gốc ÷ tỷ lệ
  cooked := public._cooked_item(dd);
  perform t.eq(round(public._std_unit_cost(cooked, vn_today()), 2), round(62 / 2.2, 2), 'giá đồ đã nấu = giá khô ÷ tỷ lệ');
  perform t.eq(round(public._std_unit_cost(dd, vn_today()), 2), 62::numeric, 'giá hàng khô giữ nguyên');
  perform t.eq(round(public._waste_unit_cost(org, cooked, vn_today()), 2), round(62 / 2.2, 2), 'hủy đồ đã nấu tính giá khô ÷ tỷ lệ');

  -- Trừ kho: hàng gốc chia tỷ lệ, đồ đã nấu giữ gam công thức
  perform t.eq(public._stock_qty(a, tl, 60), 60 / 0.65, 'chi nhánh trừ thanh long theo gam trái');
  update ingredients set cooked_at_kitchen = true where id = dd;
  update outlets set sells_cooked = true where id = a;
  perform t.eq(public._stock_qty(a, dd, 60), 60::numeric, 'đổi sang đồ đã nấu thì trừ đúng gam công thức');

  select ri.recipe_id, ri.qty, rc.product_id into oid, q, prod
    from recipe_items ri join recipes rc on rc.id = ri.recipe_id and rc.status = 'approved' and rc.valid_to is null
    join outlet_menu om on om.product_id = rc.product_id and om.outlet_id = a and om.enabled
   where ri.ingredient_id = tl limit 1;
  if prod is not null then
    perform t.login((f->>'staff')::uuid);
    oid := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))))->>'id')::uuid;
    select sum(qty_delta) into bal from stock_movements where ref_id = oid and ingredient_id = tl;
    perform t.eq(round(bal, 2), round(-2 * q / 0.65, 2), 'bán 2 chai trừ thanh long = 2 × gam công thức ÷ 0,65');
    perform t.logout();
    -- 0175: Chi tiết giá vốn theo nguyên liệu dùng giá sẵn dùng, cộng lại khớp giá vốn theo món
    perform t.login((f->>'owner')::uuid);
    d := fn_cogs_detail(a, vn_today(), vn_today());
    perform t.ok(abs((d->>'mon')::numeric - (d->>'recomputed')::numeric) <= 4, 'tổng theo nguyên liệu khớp tổng theo món');
    perform t.eq((select round((x->>'price')::numeric, 2) from jsonb_array_elements(d->'by_item') x where (x->>'ingredient_id')::uuid = tl),
                 (select round((x->>'raw_price')::numeric / 0.65, 2) from jsonb_array_elements(d->'by_item') x where (x->>'ingredient_id')::uuid = tl), 'đơn giá thanh long = giá mua ÷ 0,65');
    perform t.logout();
  end if;

  -- Thiết lập: admin sửa tỷ lệ hàng tươi
  perform t.login((f->>'admin')::uuid);
  perform t.ok(jsonb_array_length(fn_org_settings(a)->'fresh_items') > 0, 'Thiết lập có danh sách hàng tươi');
  perform fn_set_org_setting(jsonb_build_object('outlet_id', a, 'key', 'cook_ratio:' || tl, 'value', '0,7'));
  perform t.eq((select cook_ratio from ingredients where id = tl), 0.7::numeric, 'admin sửa tỷ lệ thanh long');
  perform t.logout();
end $$;
rollback;
