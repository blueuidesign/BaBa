-- 0153 (Tùng 11/12 10:06): nhân viên tự hủy hàng hỏng ở màn riêng; hoàn tác phiếu hủy, sửa, hủy khoản chi do chính mình ghi trong 7 ngày;
-- khoản chi mua nguyên liệu thì hủy luôn phiếu nhập kèm; phiếu nhập khác và bản ghi của người khác vẫn chặn; chủ không đổi
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; owner uuid := (f->>'owner')::uuid; staff uuid := (f->>'staff')::uuid;
  dau uuid; me uuid; cat uuid; icat uuid; r jsonb; w_own uuid; w_owner uuid; e_own uuid; e_old uuid; e_owner uuid; e_ing uuid; pur uuid; p2 uuid; s0 numeric;
begin
  select id into dau from ingredients where code = 'dau_do'; select id into me from ingredients where code = 'me';
  select id into cat from expense_categories where code = 'dien_nuoc';
  select c.id into icat from expense_categories c join ingredients i on i.grp = c.ingredient_grp
   where i.code = 'dau_do' and c.valid_to is null and c.status = 'active' limit 1;

  -- Hủy hàng hỏng ở màn riêng
  perform t.login(owner);
  w_owner := (fn_post_ingredient_waste(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(),
      'lines', jsonb_build_array(jsonb_build_object('ingredient_id', me, 'qty', 5, 'reason_code', 'hong')))) ->> 'id')::uuid;
  perform t.login(staff);
  s0 := t.stock(a, 'dau_do');
  w_own := (fn_post_ingredient_waste(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(),
      'lines', jsonb_build_array(jsonb_build_object('ingredient_id', dau, 'qty', 30, 'reason_code', 'hong')))) ->> 'id')::uuid;
  perform t.eq(s0 - t.stock(a, 'dau_do'), 30::numeric, 'nhân viên ghi hủy hàng ở màn riêng, kho trừ');
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","business_date":"%s","lines":[{"ingredient_id":"%s","qty":5,"reason_code":"hong"}]}')$q$, a, vn_today() - 7, dau),
                   'nhân viên: quá 7 ngày bị từ chối', '7 ngày');
  perform t.throws(format('select fn_reverse_ingredient_waste(%L, %L)', w_owner, 'thử'), 'nhân viên không hoàn tác phiếu của chủ', 'người khác ghi');
  perform fn_reverse_ingredient_waste(w_own, 'Ghi nhầm');
  perform t.eq(t.stock(a, 'dau_do'), s0, 'nhân viên hoàn tác phiếu của mình, kho cộng lại');

  -- Khoản chi thường
  perform t.login(owner);
  e_owner := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'category_id', cat, 'amount_vnd', 70000, 'item_name', 'Nước')) ->> 'id')::uuid;
  perform t.login(staff);
  e_own := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'category_id', cat, 'amount_vnd', 50000, 'item_name', 'Điện')) ->> 'id')::uuid;
  e_old := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'category_id', cat, 'amount_vnd', 40000, 'item_name', 'Cũ', 'spent_on', vn_today() - 7)) ->> 'id')::uuid;
  perform t.throws(format('select fn_reverse_expense(%L, %L)', e_owner, 'thử'), 'nhân viên không hủy khoản chủ ghi', 'chính mình ghi');
  perform t.throws(format('select fn_edit_expense(%L, %L)', e_owner, jsonb_build_object('category_id', cat, 'amount_vnd', 1000, 'item_name', 'x')), 'nhân viên không sửa khoản chủ ghi', 'chính mình ghi');
  perform t.throws(format('select fn_reverse_expense(%L, %L)', e_old, 'thử'), 'nhân viên không hủy khoản quá 7 ngày', '7 ngày');
  update expenses set created_by = null where id = e_owner;   -- như khoản nhập từ file cũ
  perform t.throws(format('select fn_reverse_expense(%L, %L)', e_owner, 'thử'), 'nhân viên không hủy khoản không rõ người ghi', 'chính mình ghi');
  r := fn_edit_expense(e_own, jsonb_build_object('client_id', gen_random_uuid(), 'category_id', cat, 'amount_vnd', 55000, 'item_name', 'Điện', 'spent_on', vn_today(), 'reason', 'Gõ nhầm số'));
  perform t.eq((select status from expenses where id = e_own), 'reversed', 'nhân viên sửa khoản của mình: bản cũ thành đã sửa');
  perform t.eq((select amount_vnd from expenses where id = (r->>'id')::uuid), 55000, 'nhân viên sửa khoản của mình: bản mới đúng số');
  perform fn_reverse_expense((r->>'id')::uuid, 'Ghi nhầm');
  perform t.eq((select status from expenses where id = (r->>'id')::uuid), 'reversed', 'nhân viên hủy khoản của mình');

  -- Khoản chi mua nguyên liệu kèm phiếu nhập
  s0 := t.stock(a, 'dau_do');
  r := fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'category_id', icat, 'amount_vnd', 60000,
         'item_name', 'Đậu đỏ', 'ingredient_id', dau, 'qty', 1));
  e_ing := (r->>'id')::uuid; pur := (r->>'purchase_id')::uuid;
  perform t.ok(pur is not null, 'khoản chi mua nguyên liệu có phiếu nhập kèm');
  perform t.ok(t.stock(a, 'dau_do') > s0, 'phiếu nhập kèm cộng kho');
  perform t.throws(format('select fn_reverse_purchase(%L, %L)', pur, 'thử'), 'nhân viên không hủy thẳng phiếu nhập', 'phiếu nhập');
  perform fn_reverse_expense(e_ing, 'Ghi nhầm');
  perform t.eq((select status from purchases where id = pur), 'reversed', 'nhân viên hủy khoản chi: phiếu nhập kèm cũng hủy');
  perform t.eq(t.stock(a, 'dau_do'), s0, 'nhân viên hủy khoản chi: kho đảo về như cũ');

  -- Phiếu nhập ghi thẳng: nhân viên vẫn không hủy
  p2 := (fn_post_purchase(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'total_vnd', 6200,
          'lines', jsonb_build_array(jsonb_build_object('ingredient_id', dau, 'qty', 100, 'unit_cost_vnd', 62)))) ->> 'id')::uuid;
  perform t.throws(format('select fn_reverse_purchase(%L, %L)', p2, 'thử'), 'nhân viên không hủy phiếu nhập của mình ngoài khoản chi', 'phiếu nhập');

  -- Chủ vẫn như cũ
  perform t.login(owner);
  perform fn_reverse_expense(e_old, 'Chủ hủy');
  perform t.eq((select status from expenses where id = e_old), 'reversed', 'chủ hủy khoản nhân viên ghi quá 7 ngày');
  perform fn_reverse_purchase(p2, 'Chủ hủy');
  perform t.eq((select status from purchases where id = p2), 'reversed', 'chủ hủy phiếu nhập');

  -- Người ngoài
  perform t.login((f->>'other')::uuid);
  perform t.throws(format('select fn_reverse_expense(%L, %L)', e_owner, 'thử'), 'người ngoài không hủy chi phí', 'Không tìm thấy');
end $$;
rollback;
