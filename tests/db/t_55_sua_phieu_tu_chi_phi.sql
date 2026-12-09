-- 0131: phiếu ghi từ màn Chi phí sửa được ở Phiếu đã nhập, đổi dòng sang đồ đã nấu; khoản chi giữ loại cũ, theo số tiền mới
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; cat uuid; ing uuid; cooked uuid; r jsonb; pur uuid; e jsonb; nid uuid;
  b_raw numeric; b_cooked numeric;
begin
  perform t.login((f->>'owner')::uuid);
  select id into ing from ingredients where code = 'dieu';
  select c.id into cat from expense_categories c join outlets o on o.org_id = c.org_id where o.id = a and c.code = 'nl_chinh' and c.valid_to is null;
  cooked := public._cooked_item(ing);
  b_raw := t.stock(a, 'dieu');
  b_cooked := coalesce((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = cooked), 0);
  r := fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'category_id', cat, 'amount_vnd', 300000,
        'ingredient_id', ing, 'qty', 1, 'spent_on', vn_today()));
  pur := (r->>'purchase_id')::uuid;
  perform t.ok(pur is not null, 'khoản chi có cộng kho sinh phiếu nhập');
  e := fn_edit_purchase(pur, 'thực ra là hạt đã nấu', jsonb_build_object('client_id', gen_random_uuid(), 'total_vnd', 200000,
        'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', 800, 'unit_cost_vnd', 250))));
  nid := (e->>'id')::uuid;
  perform t.eq(t.stock(a, 'dieu'), b_raw, 'hạt gốc trả lại như trước');
  perform t.eq(coalesce((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = cooked), 0), b_cooked + 800::numeric, 'đồ đã nấu cộng 800 g');
  perform t.eq((select count(*) from expenses where purchase_id in (pur, nid) and status = 'active')::int, 1, 'còn đúng một khoản chi');
  perform t.eq((select amount_vnd from expenses where purchase_id = nid and status = 'active'), 200000, 'khoản chi theo số tiền mới');
  perform t.ok((select category_id from expenses where purchase_id = nid and status = 'active') = cat, 'giữ loại chi Nguyên liệu chính');
  perform t.ok((select source from expenses where purchase_id = nid and status = 'active') = 'manual', 'vẫn là khoản chi tay');
end $$;
rollback;

-- Đồ đã nấu nhập thẳng có giá: khoản chi tính theo nhóm hàng gốc (nguyên liệu chính), không vào phụ liệu
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ing uuid; cooked uuid; r jsonb;
begin
  perform t.login((f->>'owner')::uuid);
  select id into ing from ingredients where code = 'dieu';
  cooked := public._cooked_item(ing);
  r := fn_post_purchase(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'total_vnd', 100000,
        'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', 400, 'unit_cost_vnd', 250))));
  perform t.ok((select c.code from expenses e join expense_categories c on c.id = e.category_id where e.purchase_id = (r->>'id')::uuid) = 'nl_chinh', 'đồ đã nấu có giá vào Nguyên liệu chính');
end $$;
rollback;
