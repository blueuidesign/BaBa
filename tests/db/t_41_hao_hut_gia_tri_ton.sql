-- Hao hụt (0110, BK07) và Giá trị hàng tồn (BK09)
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ing uuid; book numeric; cost numeric; r jsonb; v jsonb; before numeric;
begin
  -- Một nguyên liệu có giá chuẩn và đang có số dương trên sổ ở cơ sở a
  select i.id into ing from ingredients i join ingredient_std_costs c on c.ingredient_id = i.id
   where i.org_id = (f->>'org')::uuid and i.cooked_of is null and i.frozen_of is null and c.cost_per_unit > 0 order by i.code limit 1;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    values (a, ing, 1000, 'purchase', 'purchases', gen_random_uuid(), vn_today());
  select sum(qty_delta) into book from stock_movements where outlet_id = a and ingredient_id = ing;
  cost := public._std_unit_cost(ing, vn_today());

  perform t.login((f->>'owner')::uuid);
  v := fn_stock_value(vn_today());
  before := (v->>'total')::numeric;
  perform t.ok(before >= round(book * cost), 'giá trị hàng tồn có phần của nguyên liệu vừa nhập');

  -- Kiểm kho thấy thiếu 100: hao hụt có một dòng "Kiểm kho ở chi nhánh" đúng 100 × giá chuẩn
  perform fn_post_count(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty_actual', book - 100))));
  r := fn_shrinkage(vn_today(), vn_today());
  perform t.eq((select (e->>'vnd')::numeric from jsonb_array_elements(r->'diff_kinds') e where e->>'kind' = 'count'), round(100 * cost), 'kiểm kho thiếu 100 thành hao hụt');
  perform t.eq((select (e->>'diff')::numeric from jsonb_array_elements(r->'places') e where (e->>'id')::uuid = a), round(100 * cost), 'nơi chịu là cơ sở a');
  perform t.eq((fn_stock_value(vn_today())->>'total')::numeric, before - round(book * cost) + round((book - 100) * cost), 'giá trị hàng tồn giảm theo số đếm');
  perform t.logout();

  perform t.login((f->>'staff')::uuid);
  perform t.eq((fn_shrinkage(vn_today(), vn_today())->>'outlets')::int, 0, 'nhân viên không thấy cơ sở nào trong hao hụt');
  perform t.throws(format($q$select fn_shrinkage(vn_today(), vn_today(), '%s')$q$, a), 'nhân viên không xem hao hụt của cơ sở', 'không có quyền');
  perform t.eq((fn_stock_value(vn_today())->>'total')::numeric, 0::numeric, 'nhân viên không thấy giá trị hàng tồn');
  perform t.logout();
end $$;
rollback;
