-- 0130: sửa phiếu nhập = hủy phiếu cũ + ghi phiếu mới; kho và chi phí theo số mới; nhân viên không sửa được
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ing uuid; icode text; before numeric; r jsonb; e jsonb; old uuid;
begin
  perform t.login((f->>'owner')::uuid);
  select id, code into ing, icode from ingredients where code = 'dieu';
  before := t.stock(a, icode);
  r := fn_post_purchase(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'total_vnd', 300000,
        'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 1000, 'unit_cost_vnd', 300))));
  old := (r->>'id')::uuid;
  perform t.eq(t.stock(a, icode), before + 1000::numeric, 'nhập 1000 g');
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format('select fn_edit_purchase(%L, %L, %L)', old, 'gõ nhầm',
    jsonb_build_object('client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 500)))),
    'nhân viên không sửa được', 'Chỉ chủ');
  perform t.login((f->>'owner')::uuid);
  perform t.throws(format('select fn_edit_purchase(%L, %L, %L)', old, ' ',
    jsonb_build_object('client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 500)))),
    'phải có lý do', 'lý do');
  e := fn_edit_purchase(old, 'gõ nhầm', jsonb_build_object('client_id', gen_random_uuid(), 'total_vnd', 150000,
        'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 500, 'unit_cost_vnd', 300))));
  perform t.eq(t.stock(a, icode), before + 500::numeric, 'sửa thành 500 g thì kho còn +500');
  perform t.ok((select status from purchases where id = old) = 'reversed', 'phiếu cũ thành đã hủy');
  perform t.ok((select edit_of from purchases where id = (e->>'id')::uuid) = old, 'phiếu mới trỏ về phiếu cũ');
  perform t.eq((select coalesce(sum(amount_vnd), 0) from expenses where purchase_id in (old, (e->>'id')::uuid) and status = 'active')::numeric, 150000::numeric, 'chi phí theo số mới');
  perform t.throws(format('select fn_edit_purchase(%L, %L, %L)', old, 'lần nữa',
    jsonb_build_object('client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 1)))),
    'không sửa phiếu đã hủy', 'đã được hủy');
end $$;
rollback;
