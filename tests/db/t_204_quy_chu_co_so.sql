-- 0204 (Tùng 23/12 09:58–11:18): quỹ chủ cơ sở. Khởi tạo, nguồn tiền, bàn giao, nộp rút, kiểm đếm, ghi bù, sửa lần kiểm, phân quyền.
-- Quỹ tính theo giờ ghi, nên giờ bản ghi được lùi bằng tay: mốc khởi tạo 3 ngày trước, lần kiểm 1 ngày trước.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; ow uuid := (f->>'owner')::uuid; st uuid := (f->>'staff')::uuid; ot uuid := (f->>'other')::uuid; ad uuid := (f->>'admin')::uuid;
        org uuid := (f->>'org')::uuid; d date := vn_today(); k uuid; far uuid; c uuid; ing uuid; q jsonb; r jsonb; x expenses; e1 uuid; e2 uuid; e3 uuid; m1 uuid; h uuid; h2 uuid; o1 uuid; o2 uuid; c1 uuid; c2 uuid; pu uuid; g uuid; ini uuid;
begin
  select id into c from expense_categories where org_id = org and group_code = 'van_hanh' and valid_to is null and ingredient_grp is null limit 1;
  insert into org_cash_settings (org_id) values (org) on conflict do nothing;
  update org_cash_settings set expense_cash_source_on = true where org_id = org;
  insert into outlets (org_id, name, model, opened_at) values (org, 'Bếp kiểm thử', 'KITCHEN', d - 60) returning id into k;
  insert into outlets (org_id, name, model) values (org, 'Cụm khác', 'M2_street') returning id into far;
  update outlets set kitchen_id = k where id in (a, b);
  insert into memberships (user_id, outlet_id, role, status) values (ow, b, 'owner', 'active'), (ow, k, 'owner', 'active'), (ow, far, 'owner', 'active');

  -- Cờ tắt: như cũ
  perform t.login(ow);
  perform t.eq((fn_fund(k)->>'on')::boolean, false, 'cờ tắt thì không có quỹ');
  perform t.eq((fn_cash_source_default(a)->>'fund')::boolean, false, 'cờ tắt thì ô nguồn tiền như cũ');
  perform t.ok((fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'amount_vnd', 1000, 'category_id', c))->>'id') is not null, 'cờ tắt: chủ không chọn vẫn lưu được');
  perform t.logout();
  update org_cash_settings set fund_on = true where org_id = org;

  -- Phân quyền
  perform t.login(st);
  perform t.eq((fn_fund(k)->>'on')::boolean, false, 'nhân viên không thấy quỹ');
  perform t.throws(format('select fn_fund_init(jsonb_build_object(''kitchen_id'', %L, ''cash_vnd'', 1, ''bank_vnd'', 1))', k), 'nhân viên không khởi tạo được', 'Chỉ chủ');
  perform t.login(ot);
  perform t.throws(format('select fn_fund_history(%L)', k), 'người ngoài không xem lịch sử', 'Chỉ chủ');
  perform t.login(ow);
  perform t.throws(format('select fn_fund_init(jsonb_build_object(''kitchen_id'', %L, ''cash_vnd'', 1, ''bank_vnd'', 1))', a), 'quỹ chỉ mở ở bếp', 'bếp chính');
  perform t.throws(format('select fn_fund_move(jsonb_build_object(''kitchen_id'', %L, ''kind'', ''deposit'', ''amount_vnd'', 5))', k), 'chưa khởi tạo thì chưa ghi được', 'Khởi tạo');

  -- Khởi tạo: 1.500.000 + 4.000.000
  ini := (fn_fund_init(jsonb_build_object('kitchen_id', k, 'cash_vnd', 1500000, 'bank_vnd', 4000000))->>'id')::uuid;
  perform t.throws(format('select fn_fund_init(jsonb_build_object(''kitchen_id'', %L, ''cash_vnd'', 1, ''bank_vnd'', 1))', k), 'không khởi tạo hai lần', 'đã khởi tạo');
  update fund_counts set at = now() - interval '3 days' where id = ini;
  q := fn_fund(k);
  perform t.eq((q->>'cash')::int, 1500000, 'khởi tạo: tiền mặt'); perform t.eq((q->>'bank')::int, 4000000, 'khởi tạo: tài khoản');

  -- Chủ bắt buộc chọn nguồn
  perform t.throws(format('select fn_post_expense_v2(jsonb_build_object(''outlet_id'', %L, ''amount_vnd'', 1000, ''category_id'', %L))', a, c), 'chủ chưa chọn nguồn thì chưa lưu', 'Chọn nguồn tiền');
  perform t.throws(format('select fn_post_expense_v2(jsonb_build_object(''outlet_id'', %L, ''amount_vnd'', 1000, ''category_id'', %L, ''cash_source'', ''till''))', k, c), 'bếp từ két phải chọn két', 'Bếp không có két');
  perform t.throws(format('select fn_post_expense_v2(jsonb_build_object(''outlet_id'', %L, ''amount_vnd'', 1000, ''category_id'', %L, ''cash_source'', ''till'', ''till_outlet_id'', %L))', k, c, far), 'két cụm khác bị chặn', 'không thuộc');
  e1 := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'amount_vnd', 288000, 'category_id', c, 'cash_source', 'outside', 'fund_place', 'bank'))->>'id')::uuid;
  e2 := (fn_post_expense_v2(jsonb_build_object('outlet_id', k, 'amount_vnd', 116000, 'category_id', c, 'cash_source', 'outside', 'fund_place', 'cash'))->>'id')::uuid;
  e3 := (fn_post_expense_v2(jsonb_build_object('outlet_id', k, 'amount_vnd', 38000, 'category_id', c, 'cash_source', 'till', 'till_outlet_id', a))->>'id')::uuid;
  perform t.eq((select till_outlet_id from expenses where id = e3), a, 'chi phí bếp lấy từ két A');
  perform t.eq(_shift_expense(a, d), 38000, 'két A bị trừ');
  q := fn_fund(k);
  perform t.eq((q->>'cash')::int, 1384000, 'chi tiền mặt trừ tiền mặt'); perform t.eq((q->>'bank')::int, 3712000, 'chi tài khoản trừ tài khoản; chi từ két không trừ quỹ');

  -- Nhân viên chỉ từ két
  perform t.login(st);
  perform t.eq((fn_cash_source_default(a)->>'staff_till_only')::boolean, true, 'nhân viên chỉ từ két');
  perform t.eq(fn_cash_source_default(a)->'balance', 'null'::jsonb, 'nhân viên không thấy số dư quỹ');
  perform t.throws(format('select fn_post_expense_v2(jsonb_build_object(''outlet_id'', %L, ''amount_vnd'', 1000, ''category_id'', %L, ''cash_source'', ''outside'', ''fund_place'', ''bank''))', a, c), 'máy chủ chặn nhân viên chọn quỹ', 'từ két');
  perform t.eq(fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'amount_vnd', 5000, 'category_id', c))->>'cash_source', 'till', 'nhân viên không gửi nguồn: từ két');
  perform t.logout();

  -- Bàn giao: chưa nhận chưa vào quỹ; nhận thì vào theo số thực nhận
  insert into cash_handovers (outlet_id, business_date, box_vnd, keep_vnd, declared_vnd, created_by) values (a, d, 320000, 200000, 120000, st) returning id into h;
  perform t.login(ow);
  perform t.eq((fn_fund(k)->>'cash')::int, 1384000, 'chưa nhận thì chưa vào quỹ');
  perform fn_confirm_cash_handover(jsonb_build_object('handover_id', h));
  perform t.eq((fn_fund(k)->>'cash')::int, 1504000, 'nhận bàn giao cộng tiền mặt');
  g := (fn_post_cash_give(jsonb_build_object('outlet_id', b, 'from_outlet', k, 'amount_vnd', 4000))->>'id')::uuid;
  perform t.eq((fn_fund(k)->>'cash')::int, 1500000, 'chủ giao tiền lẻ trừ tiền mặt');

  -- Đơn chuyển khoản
  o1 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', t.product('md'), 'qty', 1))))->>'id')::uuid;
  perform t.eq((fn_fund(k)->>'bank')::int, 3712000, 'đơn chưa đánh dấu chưa vào quỹ');
  perform t.eq((fn_fund(k)->'unmarked'->0->>'n')::int, 1, 'đơn chưa đánh dấu hiện riêng');
  perform fn_set_order_info(o1, 'transfer');
  perform t.eq((fn_fund(k)->>'bank')::int, 3712000 + (select total_vnd from orders where id = o1), 'đánh dấu chuyển khoản thì vào tài khoản');
  perform fn_set_order_info(o1, 'cash');
  perform t.eq((select transfer_at from orders where id = o1), null, 'đổi sang tiền mặt thì bỏ giờ chuyển khoản');
  perform t.eq((fn_fund(k)->>'bank')::int, 3712000, 'đổi sang tiền mặt thì ra khỏi tài khoản');

  -- Nộp, rút, nhập, lấy ra, hủy
  perform fn_fund_move(jsonb_build_object('kitchen_id', k, 'kind', 'deposit', 'amount_vnd', 1000000));
  q := fn_fund(k); perform t.eq((q->>'cash')::int, 500000, 'nộp: tiền mặt giảm'); perform t.eq((q->>'bank')::int, 4712000, 'nộp: tài khoản tăng');
  perform fn_fund_move(jsonb_build_object('kitchen_id', k, 'kind', 'withdraw', 'amount_vnd', 200000));
  q := fn_fund(k); perform t.eq((q->>'cash')::int, 700000, 'rút: tiền mặt tăng'); perform t.eq((q->>'bank')::int, 4512000, 'rút: tài khoản giảm');
  perform t.throws(format('select fn_fund_move(jsonb_build_object(''kitchen_id'', %L, ''kind'', ''in'', ''amount_vnd'', 5, ''place'', ''cash''))', k), 'nhập phải chọn nguồn', 'từ đâu');
  perform fn_fund_move(jsonb_build_object('kitchen_id', k, 'kind', 'in', 'source', 'investor', 'place', 'bank', 'amount_vnd', 488000));
  m1 := (fn_fund_move(jsonb_build_object('kitchen_id', k, 'kind', 'out', 'place', 'cash', 'amount_vnd', 100000))->>'id')::uuid;
  q := fn_fund(k); perform t.eq((q->>'cash')::int, 600000, 'lấy ra trừ tiền mặt'); perform t.eq((q->>'bank')::int, 5000000, 'nhập từ quỹ chủ đầu tư cộng tài khoản');
  perform fn_fund_cancel_move(m1, 'Ghi nhầm');
  perform t.eq((fn_fund(k)->>'cash')::int, 700000, 'hủy lần ghi thì trả lại');

  -- Sửa, chuyển khoản chi trước khi có lần kiểm: không trừ hai lần
  e1 := (fn_edit_expense(e1, jsonb_build_object('amount_vnd', 300000, 'category_id', c))->>'id')::uuid;
  perform t.eq((select fund_place from expenses where id = e1), 'bank', 'sửa không gửi nguồn thì giữ tài khoản');
  perform t.eq((fn_fund(k)->>'bank')::int, 4988000, 'sửa 288.000 thành 300.000: trừ thêm 12.000');
  e1 := (fn_edit_expense(e1, jsonb_build_object('amount_vnd', 300000, 'category_id', c, 'cash_source', 'outside', 'fund_place', 'cash'))->>'id')::uuid;
  q := fn_fund(k); perform t.eq((q->>'bank')::int, 5288000, 'đổi sang tiền mặt: trả lại tài khoản'); perform t.eq((q->>'cash')::int, 400000, 'đổi sang tiền mặt: trừ tiền mặt');
  e1 := (fn_move_expense(e1, k, 'Mua hộ', gen_random_uuid())->>'id')::uuid;
  perform t.eq((fn_fund(k)->>'cash')::int, 400000, 'chuyển khoản chi sang bếp không đổi quỹ');
  perform t.eq((select sum((v->>'cash')::int)::int from jsonb_array_elements(fn_fund(k)->'lines') v) + 1500000, 400000, 'các dòng Vì sao ra số này cộng lại bằng số dư');

  -- Phiếu nhập
  select i.id into ing from ingredients i where i.org_id = org and i.status = 'active' and i.kind = 'purchased' limit 1;
  perform t.throws(format('select fn_post_purchase(jsonb_build_object(''outlet_id'', %L, ''total_vnd'', 50000, ''lines'', jsonb_build_array(jsonb_build_object(''ingredient_id'', %L, ''qty'', 10, ''unit_cost_vnd'', 5000))))', k, ing), 'phiếu có tiền phải chọn nguồn', 'Chọn nguồn tiền');
  perform t.ok((fn_post_purchase(jsonb_build_object('outlet_id', k, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 1))))->>'id') is not null, 'phiếu không có tiền thì không cần nguồn');
  pu := (fn_post_purchase(jsonb_build_object('outlet_id', k, 'total_vnd', 50000, 'cash_source', 'outside', 'fund_place', 'bank', 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 10, 'unit_cost_vnd', 5000))))->>'id')::uuid;
  perform t.eq((fn_fund(k)->>'bank')::int, 5238000, 'phiếu nhập trừ tài khoản một lần');
  pu := (fn_edit_purchase(pu, 'Sửa số', jsonb_build_object('total_vnd', 60000, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 10, 'unit_cost_vnd', 6000))))->>'id')::uuid;
  perform t.eq((fn_fund(k)->>'bank')::int, 5228000, 'sửa phiếu nhập: trừ theo số mới');

  -- Lùi mọi khoản về 2 ngày trước, rồi kiểm (mốc 1 ngày trước)
  update expenses set created_at = now() - interval '2 days', fund_at = null where outlet_id in (a, b, k);
  update fund_moves set created_at = now() - interval '2 days' where kitchen_id = k;
  update cash_handover_events set created_at = now() - interval '2 days' where handover_id = h;
  update cash_gives set created_at = now() - interval '2 days' where id = g;
  perform t.eq((fn_fund(k)->>'cash')::int, 400000, 'lùi giờ không đổi số dư');
  perform t.throws(format('select fn_fund_count(jsonb_build_object(''kitchen_id'', %L, ''cash_vnd'', 380000, ''bank_vnd'', 5228000, ''app_cash_vnd'', 1, ''app_bank_vnd'', 5228000, ''action'', ''adjust'', ''reason'', ''x''))', k), 'số trên app đã đổi thì xem lại', 'vừa đổi');
  perform t.throws(format('select fn_fund_count(jsonb_build_object(''kitchen_id'', %L, ''cash_vnd'', 380000, ''bank_vnd'', 5228000, ''app_cash_vnd'', 400000, ''app_bank_vnd'', 5228000))', k), 'lệch thì phải chọn cách xử lý', 'khác số trên app');
  -- Để đó: không đổi quỹ, không làm mốc
  c1 := (fn_fund_count(jsonb_build_object('kitchen_id', k, 'cash_vnd', 380000, 'bank_vnd', 5228000, 'app_cash_vnd', 400000, 'app_bank_vnd', 5228000, 'action', 'keep'))->>'id')::uuid;
  update fund_counts set at = now() - interval '30 hours' where id = c1;
  q := fn_fund(k); perform t.eq((q->>'cash')::int, 400000, 'để đó: quỹ giữ nguyên'); perform t.eq(q->'anchor'->>'kind', 'init', 'để đó: mốc vẫn là lúc khởi tạo');
  -- Sửa theo số đếm
  perform t.throws(format('select fn_fund_count(jsonb_build_object(''kitchen_id'', %L, ''cash_vnd'', 380000, ''bank_vnd'', 5228000, ''app_cash_vnd'', 400000, ''app_bank_vnd'', 5228000, ''action'', ''adjust''))', k), 'sửa quỹ phải có lý do', 'lý do');
  c2 := (fn_fund_count(jsonb_build_object('kitchen_id', k, 'cash_vnd', 380000, 'bank_vnd', 5228000, 'app_cash_vnd', 400000, 'app_bank_vnd', 5228000, 'action', 'adjust', 'reason', 'Không rõ'))->>'id')::uuid;
  update fund_counts set at = now() - interval '1 day' where id = c2;
  perform t.eq((fn_fund(k)->>'cash')::int, 380000, 'sửa theo số đếm: quỹ theo số đếm');

  -- Sau mốc: sửa, hủy khoản cũ không đổi quỹ
  e2 := (fn_edit_expense(e2, jsonb_build_object('amount_vnd', 100000, 'category_id', c))->>'id')::uuid;
  perform t.eq((fn_fund(k)->>'cash')::int, 380000, 'sửa khoản chi có trước lần kiểm: quỹ không đổi');
  pu := (fn_edit_purchase(pu, 'Sửa', jsonb_build_object('total_vnd', 70000, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 10, 'unit_cost_vnd', 7000))))->>'id')::uuid;
  perform t.eq((fn_fund(k)->>'bank')::int, 5228000, 'sửa phiếu nhập có trước lần kiểm: quỹ không đổi');
  h2 := (fn_edit_cash_handover(jsonb_build_object('id', h, 'box_vnd', 330000, 'keep_vnd', 200000, 'reason', 'Đếm lại'))->>'id')::uuid;
  perform t.eq((fn_fund(k)->>'cash')::int, 380000, 'sửa lần bàn giao đã nhận trước lần kiểm: quỹ không đổi');

  -- Ghi bù khoản của ngày trước lần kiểm: mặc định không trừ, chủ đổi được
  e3 := (fn_post_expense_v2(jsonb_build_object('outlet_id', k, 'amount_vnd', 50000, 'category_id', c, 'spent_on', d - 2, 'cash_source', 'outside', 'fund_place', 'cash'))->>'id')::uuid;
  perform t.eq((select fund_skip from expenses where id = e3), true, 'ghi bù mặc định không trừ quỹ');
  perform t.eq((fn_fund(k)->>'cash')::int, 380000, 'ghi bù mặc định: quỹ giữ nguyên');
  perform t.eq((fn_fund(k)->'skipped'->>'vnd')::int, 50000, 'khoản không trừ quỹ hiện riêng');
  e3 := (fn_edit_expense(e3, jsonb_build_object('amount_vnd', 50000, 'category_id', c, 'spent_on', d - 2, 'cash_source', 'outside', 'fund_place', 'cash', 'fund_skip', false))->>'id')::uuid;
  perform t.eq((fn_fund(k)->>'cash')::int, 330000, 'chủ đổi sang vẫn trừ quỹ');
  perform fn_reverse_expense(e3, 'Hủy thử');
  e3 := (fn_post_expense_v2(jsonb_build_object('outlet_id', k, 'amount_vnd', 10000, 'category_id', c, 'spent_on', d, 'cash_source', 'outside', 'fund_place', 'cash', 'fund_skip', true))->>'id')::uuid;
  perform t.eq((select fund_skip from expenses where id = e3), false, 'khoản sau lần kiểm luôn trừ quỹ');
  perform t.eq((fn_fund(k)->>'cash')::int, 370000, 'khoản hôm nay trừ quỹ');

  -- Sửa lần kiểm: 380.000 thành 400.000 thì khớp, quỹ tăng 20.000
  perform t.throws(format('select fn_fund_edit_count(jsonb_build_object(''id'', %L, ''cash_vnd'', 400000, ''bank_vnd'', 5228000))', c2), 'sửa lần kiểm phải có lý do', 'lý do');
  r := fn_fund_edit_count(jsonb_build_object('id', c2, 'cash_vnd', 400000, 'bank_vnd', 5228000, 'edit_reason', 'Đếm sót một tờ 20.000'));
  perform t.eq(r->>'action', 'match', 'sửa xong thì khớp'); perform t.eq((r->>'cash')::int, 390000, 'quỹ tính lại từ số đã sửa');
  perform t.eq((select at from fund_counts where id = (r->>'id')::uuid), (select at from fund_counts where id = c2), 'giữ giờ kiểm gốc');
  perform t.eq((select status from fund_counts where id = c2), 'replaced', 'bản cũ vẫn còn');
  perform t.throws(format('select fn_fund_edit_count(jsonb_build_object(''id'', %L, ''cash_vnd'', 1, ''bank_vnd'', 1, ''edit_reason'', ''x''))', c2), 'không sửa bản cũ', 'đã được sửa');
  -- Sửa số khởi tạo khi đã có mốc sau: quỹ bây giờ không đổi
  r := fn_fund_edit_count(jsonb_build_object('id', ini, 'cash_vnd', 1600000, 'bank_vnd', 4000000, 'edit_reason', 'Ghi nhầm'));
  perform t.eq((r->>'cash')::int, 390000, 'sửa số khởi tạo cũ không đổi quỹ bây giờ');

  -- Lịch sử: số cuối ngày hôm nay bằng số dư
  q := fn_fund_history(k);
  perform t.eq((q->'days'->0->>'cash')::int, 390000, 'lịch sử: cuối ngày hôm nay bằng số dư');
  perform t.eq(jsonb_array_length(q->'counts'), 3, 'lịch sử có khởi tạo và hai lần kiểm, không có bản đã thay');
  perform t.eq(jsonb_array_length(q->'cancelled'), 1, 'lịch sử giữ lần ghi đã hủy');
  perform t.logout();

  -- RLS
  set local role authenticated;
  perform t.login(st);
  perform t.eq((select count(*)::int from fund_counts), 0, 'nhân viên không đọc được bảng kiểm quỹ');
  perform t.throws(format('insert into fund_moves (kitchen_id, kind, amount_vnd) values (%L, ''deposit'', 1)', k), 'không ghi thẳng vào bảng', 'permission denied');
  reset role;
end $$;
rollback;
