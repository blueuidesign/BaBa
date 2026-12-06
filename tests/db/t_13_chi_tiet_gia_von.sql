-- Chi tiết giá vốn (0068): túi tính theo đơn; tổng chi tiết = giá vốn báo cáo; tính lại khớp số đã chốt; đơn tặng không vào giá vốn
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); mv uuid := t.product('mv');
  pr jsonb; cd jsonb; g uuid; n int;
begin
  perform t.login((f->>'staff')::uuid);
  -- Đơn 1: 3 phần (1 túi 2 ly + 1 túi 1 ly = 700 đ); đơn 2: 2 phần (1 túi 2 ly = 350 đ); đơn tặng 1 phần (1 túi 1 ly, vào tiền tặng)
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
            jsonb_build_object('product_id', md, 'qty', 2), jsonb_build_object('product_id', mv, 'qty', 1))));
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
            jsonb_build_object('product_id', md, 'qty', 1), jsonb_build_object('product_id', md, 'qty', 1, 'sugar', 'less'))));
  g := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'is_gift', true, 'lines', jsonb_build_array(
            jsonb_build_object('product_id', mv, 'qty', 1))))->>'id')::uuid;

  perform t.throws(format('select fn_cogs_detail(%L, vn_today(), vn_today())', a), 'nhân viên không xem được chi tiết giá vốn', 'không có quyền');

  perform t.login((f->>'owner')::uuid);
  pr := fn_profit_report(a, vn_today(), vn_today());
  cd := fn_cogs_detail(a, vn_today(), vn_today());
  perform t.eq((cd->>'bag')::int, 1050, 'tiền túi đơn bán: 700 + 350');
  perform t.eq((pr->>'bag_cost')::int, 1050, 'báo cáo lãi cùng tiền túi');
  perform t.eq((cd->>'mon')::int + (cd->>'bag')::int, (pr->>'cogs')::int, 'chi tiết: giá vốn món + túi = giá vốn hàng đã bán của báo cáo');
  perform t.eq((pr->>'gift_cost')::int, fn_unit_cost(mv, 'chai', vn_today()) + 350, 'đơn tặng: giá vốn chai + túi vào tiền tặng');
  perform t.eq((cd->>'parts')::int, 5, 'chi tiết chỉ tính 5 phần bán, không tính đơn tặng');
  perform t.ok(abs((cd->>'mon')::int - (cd->>'recomputed')::int) <= 5, 'tính lại theo nguyên liệu, syrup, bao bì khớp số đã chốt (sai số làm tròn)');
  perform t.eq((select sum((x->>'amount')::int)::int from jsonb_array_elements(cd->'by_product') x), (cd->>'mon')::int, 'theo món cộng lại bằng giá vốn món');
  -- Mầm Đỏ có 2 mức giá vốn một phần trong ngày: thường và ít đường
  select jsonb_array_length(x->'segments') into n from jsonb_array_elements(cd->'by_product') x where (x->>'product_id')::uuid = md;
  perform t.eq(n, 2, 'Mầm Đỏ: 2 đoạn giá (đường thường, ít đường)');
  perform t.ok(exists (select 1 from jsonb_array_elements(cd->'by_item') x where x->>'kind' = 'pack' and x->>'name' like 'Chai 330%'), 'có dòng bao bì chai');
  perform t.ok(not exists (select 1 from jsonb_array_elements(cd->'by_item') x where x->>'name' ilike '%túi%' or x->>'name' ilike '%bịch%'), 'bao bì không còn túi, túi nằm ở mục riêng');
  perform t.eq((select sum((x->>'qty')::numeric)::int from jsonb_array_elements(cd->'bags') x), 3, 'số túi đơn bán: 2 túi 2 ly + 1 túi 1 ly');

  perform t.login((f->>'other')::uuid);
  perform t.throws(format('select fn_cogs_detail(%L, vn_today(), vn_today())', a), 'người ngoài không xem được', 'không có quyền');
end $$;
rollback;
