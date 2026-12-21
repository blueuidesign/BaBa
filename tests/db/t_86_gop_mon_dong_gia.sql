-- 0185: gộp Mầm Sáng Trí Tuệ vào Mầm Lành Trí Tuệ khi báo cáo; đóng giá, công thức món ngừng bán theo ngày cuối còn đơn;
-- Lãi gộp theo món vẫn có chi phí một chai cho món đã đóng công thức trước cuối kỳ
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); pr jsonb; row jsonb;
begin
  perform t.eq((select merged_into from products where code = 'stt'), t.product('tp_stt'), 'Mầm Sáng Trí Tuệ gộp vào Mầm Lành Trí Tuệ');
  perform t.eq((select count(*)::int from products where merged_into is not null), 1, 'chỉ một món được gộp');
  perform t.throws(format('update products set merged_into = id where id = %L', md), 'món không gộp vào chính nó', 'products_merged_into_not_self');

  -- Bán Mầm Đỏ hôm nay, rồi đóng công thức, giá như 0185 làm với món ngừng bán (ngày sau lần bán cuối)
  perform t.login((f->>'staff')::uuid);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2))));
  perform t.logout();
  update recipes set valid_to = vn_today() + 1 where product_id = md and valid_to is null;
  update product_prices set valid_to = vn_today() + 1 where product_id = md and valid_to is null;
  perform t.ok(current_recipe(md, vn_today()) is not null, 'ngày bán cuối vẫn có công thức');
  perform t.ok(current_price(a, md, vn_today()) is not null, 'ngày bán cuối vẫn có giá');
  perform t.ok(current_recipe(md, vn_today() + 1) is null, 'sau ngày đóng không còn công thức');
  perform t.ok(current_price(a, md, vn_today() + 1) is null, 'sau ngày đóng không còn giá');

  perform t.login((f->>'owner')::uuid);
  pr := fn_profit_report(a, vn_today(), vn_today() + 10);
  select x into row from jsonb_array_elements(pr->'by_product') x where (x->>'product_id')::uuid = md;
  perform t.eq((row->>'qty')::int, 2, 'Lãi gộp theo món: đếm đủ chai món đã đóng');
  perform t.ok(row->'detail'->>'total' is not null, 'Lãi gộp theo món: chi phí một chai lấy theo ngày bán cuối trong kỳ, không báo thiếu công thức');
end $$;
rollback;
