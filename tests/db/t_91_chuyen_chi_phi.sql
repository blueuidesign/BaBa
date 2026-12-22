-- 0191 (Tùng 22/12 14:04): chuyển khoản chi sang cơ sở khác. C1–C6.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; ow uuid := (f->>'owner')::uuid; st uuid := (f->>'staff')::uuid; ad uuid := (f->>'admin')::uuid;
        org uuid := (f->>'org')::uuid; d date := vn_today(); k uuid; far uuid; c uuid; cn uuid; ing ingredients; cid uuid := gen_random_uuid();
        e1 uuid; e2 uuid; e3 uuid; m uuid; m2 uuid; r jsonb; x expenses; live0 jsonb; tot int; s_a numeric; s_k numeric; msg text; pu uuid;
begin
  select id into c from expense_categories where org_id = org and code = 'dien_nuoc' and valid_to is null limit 1;
  if c is null then select id into c from expense_categories where org_id = org and group_code = 'van_hanh' and valid_to is null limit 1; end if;
  insert into org_cash_settings (org_id) values (org) on conflict do nothing;
  update org_cash_settings set expense_cash_source_on = true where org_id = org;
  insert into outlets (org_id, name, model, opened_at) values (org, 'Bếp kiểm thử', 'KITCHEN', d) returning id into k;
  insert into outlets (org_id, name, model) values (org, 'Cụm khác', 'M2_street') returning id into far;
  update outlets set kitchen_id = k where id in (a, b);
  insert into memberships (user_id, outlet_id, role, status) values (ow, b, 'owner', 'active'), (ow, k, 'owner', 'active'), (ow, far, 'owner', 'active');

  -- Nhân viên ghi, Tiền két
  perform t.login(st);
  e1 := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'amount_vnd', 60000, 'category_id', c, 'item_name', 'Dây gai'))->>'id')::uuid;
  begin perform fn_move_expense(e1, k, 'Mua hộ', gen_random_uuid()); raise exception 'KHÔNG CHẶN';
  exception when others then msg := sqlerrm; end;
  perform t.eq(msg like '%Không tìm thấy%', true, 'C2: nhân viên không chuyển được');
  perform t.logout();
  perform t.eq((select count(*)::int from expenses where moved_from_id = e1), 0, 'bị chặn thì không ghi dòng nào');
  live0 := _cash_live(a, d);

  -- C1: khác cụm bị từ chối, không có trong danh sách; C5: bắt buộc lý do
  perform t.login(ow);
  r := fn_expense_move_info(e1);
  perform t.eq(jsonb_array_length(r->'targets'), 2, 'nơi nhận: bếp và chi nhánh cùng bếp');
  perform t.eq(r->'targets'->0->>'name', 'Bếp kiểm thử', 'bếp đứng đầu');
  begin perform fn_move_expense(e1, far, 'Mua hộ', gen_random_uuid()); msg := 'KHÔNG CHẶN'; exception when others then msg := sqlerrm; end;
  perform t.eq(msg like '%cùng một bếp%', true, 'C1: khác cụm bị từ chối');
  begin perform fn_move_expense(e1, k, ' ', gen_random_uuid()); msg := 'KHÔNG CHẶN'; exception when others then msg := sqlerrm; end;
  perform t.eq(msg like '%lý do%', true, 'C5: bắt buộc lý do');

  -- Sang bếp: két chi nhánh không đổi
  m := (fn_move_expense(e1, k, 'Mua hộ', cid)->>'id')::uuid;
  perform t.eq((fn_move_expense(e1, k, 'Mua hộ', cid)->>'duplicate')::boolean, true, 'gửi lại cùng client_id: không tạo khoản trùng');
  perform t.logout();
  select * into x from expenses where id = m;
  perform t.eq(x.outlet_id, k, 'khoản mới ở bếp');
  perform t.eq(x.created_by, st, 'C5: giữ người ghi gốc');
  perform t.eq(x.created_at, (select created_at from expenses where id = e1), 'C5: giữ giờ ghi gốc');
  perform t.eq(x.moved_by, ow, 'C5: lưu người chuyển');
  perform t.eq(x.till_outlet_id, a, 'C3: két chi nhánh đã trả');
  perform t.eq((select status from expenses where id = e1), 'reversed', 'khoản cũ đã hủy bằng bản đảo');
  perform t.eq((select reversal_reason from expenses where id = e1), 'Chuyển sang Bếp kiểm thử: Mua hộ', 'lý do ghi nơi nhận');
  perform t.eq(_cash_live(a, d), live0, 'két chi nhánh trước và sau khi chuyển giống hệt');
  perform t.eq(_shift_expense(k, d), 0, 'bếp không bị trừ két');
  perform t.eq((select sum(amount_vnd)::int from expenses where outlet_id = a), 0, 'chi phí chi nhánh về 0');
  perform t.eq((select sum(amount_vnd)::int from expenses where outlet_id = k), 60000, 'chi phí bếp tăng đúng số');

  -- Nhân viên không đọc được khoản của bếp nhưng vẫn thấy tên khoản trừ két của mình
  perform t.login(st);
  set local role authenticated;
  select count(*)::int into tot from expenses where id = m;
  reset role;
  perform t.eq(tot, 0, 'RLS: nhân viên không đọc khoản của bếp');
  perform t.eq(fn_till_expenses(a, d), jsonb_build_array(jsonb_build_object('name', 'Dây gai', 'amount_vnd', 60000, 'for_outlet', 'Bếp kiểm thử')), 'Kiểm tiền có tên khoản chi cho bếp');
  begin perform fn_till_expenses(k, d); msg := 'KHÔNG CHẶN'; exception when others then msg := sqlerrm; end;
  perform t.eq(msg like '%không có quyền%', true, 'không xem két cơ sở khác');
  perform t.eq((select expense_move(e)->>'to' from expenses e where id = e1), 'Bếp kiểm thử', 'khoản cũ ghi đã chuyển sang đâu');

  -- Sửa số tiền ở bếp: két chi nhánh đổi theo, vẫn giữ két đã trả; đổi sang Không lấy từ két thì thôi trừ
  perform t.login(ow);
  m2 := (fn_edit_expense(m, jsonb_build_object('amount_vnd', 50000, 'category_id', c, 'item_name', 'Dây gai'))->>'id')::uuid;
  perform t.eq((select till_outlet_id from expenses where id = m2), a, 'sửa xong vẫn là két chi nhánh');
  perform t.eq(fn_shift_expense(a, d), 50000, 'sửa số tiền: két chi nhánh theo số mới');
  -- Chuyển về: như đầu
  m := (fn_move_expense(m2, a, 'Ghi nhầm cơ sở', gen_random_uuid())->>'id')::uuid;
  perform t.eq((select till_outlet_id from expenses where id = m), null::uuid, 'chuyển về: két của chính mình');
  perform t.eq(fn_shift_expense(a, d), 50000, 'chuyển về: két không đổi');
  perform t.eq((fn_history_detail('expense', m2)->>'moved_into')::uuid, m, 'Lịch sử: khoản cũ trỏ tới khoản mới');

  -- C3: giữa hai chi nhánh phải chọn két
  begin perform fn_move_expense(m, b, 'Ghi nhầm cơ sở', gen_random_uuid()); msg := 'KHÔNG CHẶN'; exception when others then msg := sqlerrm; end;
  perform t.eq(msg like '%két nào%', true, 'C3: chưa chọn két thì từ chối');
  begin perform fn_move_expense(m, b, 'Ghi nhầm cơ sở', gen_random_uuid(), k); msg := 'KHÔNG CHẶN'; exception when others then msg := sqlerrm; end;
  perform t.eq(msg like '%không thuộc%', true, 'C3: két thứ ba bị từ chối');
  m2 := (fn_move_expense(m, b, 'Mua hộ', gen_random_uuid(), a)->>'id')::uuid;
  perform t.eq(fn_shift_expense(a, d) || '/' || fn_shift_expense(b, d), '50000/0', 'giữ két cũ: hai két không đổi');
  m := (fn_move_expense(m2, a, 'Khác', gen_random_uuid())->>'id')::uuid;
  m2 := (fn_move_expense(m, b, 'Ghi nhầm cơ sở', gen_random_uuid(), b)->>'id')::uuid;
  perform t.eq(fn_shift_expense(a, d) || '/' || fn_shift_expense(b, d), '0/50000', 'chọn két nơi nhận: két cũ thôi trừ, két nhận trừ');

  -- Không lấy từ két: không hỏi két; giữ khoảng tháng
  e2 := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 90000, 'category_id', c, 'item_name', 'Điện', 'cash_source', 'outside'))->>'id')::uuid;
  perform t.logout();
  update expenses set period_from = date_trunc('month', d)::date, period_to = (date_trunc('month', d) + interval '2 months')::date where id = e2;
  perform t.login(ow);
  m := (fn_move_expense(e2, b, 'Ghi nhầm cơ sở', gen_random_uuid())->>'id')::uuid;
  select * into x from expenses where id = m;
  perform t.eq(x.cash_source || coalesce(x.till_outlet_id::text, ''), 'outside', 'Không lấy từ két: không gắn két nào');
  perform t.eq(x.period_to, (date_trunc('month', d) + interval '2 months')::date, 'giữ khoảng tháng');
  perform t.logout();

  -- C4: có cộng kho, thiếu hàng vẫn chuyển, tồn âm
  select i.* into ing from ingredients i where i.org_id = org and i.grp = 'main' and i.kind = 'purchased' and i.status = 'active' order by i.code limit 1;
  select id into cn from expense_categories where org_id = org and ingredient_grp = ing.grp and valid_to is null limit 1;
  perform t.login(ow);
  e3 := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 40000, 'category_id', cn, 'item_name', ing.name, 'ingredient_id', ing.id,
          'qty', 1100 / ing.purchase_factor, 'cash_source', 'till'))->>'id')::uuid;
  perform t.logout();
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select a, ing.id, -sum(qty_delta), 'count_adjust', 'stock_counts', gen_random_uuid(), d from stock_movements where outlet_id = a and ingredient_id = ing.id having sum(qty_delta) <> 0;
  select coalesce(sum(qty_delta), 0) into s_a from stock_movements where outlet_id = a and ingredient_id = ing.id;
  select coalesce(sum(qty_delta), 0) into s_k from stock_movements where outlet_id = k and ingredient_id = ing.id;
  perform t.login(ow);
  r := fn_expense_move_info(e3);
  perform t.eq(trim_scale((r->'items'->0->>'qty')::numeric) || '/' || trim_scale((r->'items'->0->>'stock')::numeric), '1100' || '/' || trim_scale(s_a), 'màn chuyển báo trước số hàng và tồn');
  r := fn_move_expense(e3, k, 'Ghi nhầm cơ sở', gen_random_uuid());
  perform t.logout();
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = ing.id), -1100::numeric, 'thiếu hàng vẫn chuyển, tồn âm 1.100');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = k and ingredient_id = ing.id), s_k + 1100, 'kho bếp cộng 1.100');
  perform t.eq(jsonb_array_length(r->'negative_stock'), 1, 'trả về hàng bị âm để app nhắc');
  pu := (r->>'purchase_id')::uuid; m := (r->>'id')::uuid;
  -- Sửa phiếu nhập kèm: vẫn giữ két đã trả
  perform t.login(ow);
  perform fn_edit_purchase(pu, 'Sửa giá', jsonb_build_object('total_vnd', 45000, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing.id, 'qty', 1100, 'unit_cost_vnd', 41))));
  perform t.logout();
  perform t.eq((select till_outlet_id from expenses where replaces_id = m and status = 'active'), a, 'sửa phiếu nhập: vẫn là két chi nhánh');

  -- C6: khoản từ phiếu nhập, khoản trước ngày bếp mở
  insert into expenses (outlet_id, spent_on, category, amount_vnd, created_by, cash_source) values (a, d - 1, 'khac', 1000, ow, 'outside') returning id into e1;
  insert into expenses (outlet_id, spent_on, category, amount_vnd, created_by, cash_source, source) values (a, d, 'khac', 1000, ow, 'outside', 'purchase') returning id into e2;
  perform t.login(ow);
  begin perform fn_move_expense(e1, k, 'Mua hộ', gen_random_uuid()); msg := 'KHÔNG CHẶN'; exception when others then msg := sqlerrm; end;
  perform t.eq(msg like '%mở từ%', true, 'C6: trước ngày bếp mở bị từ chối');
  perform t.eq((fn_move_expense(e1, b, 'Mua hộ', gen_random_uuid())->>'id') is not null, true, 'C6: giữa hai chi nhánh không giới hạn ngày');
  begin perform fn_move_expense(e2, b, 'Mua hộ', gen_random_uuid()); msg := 'KHÔNG CHẶN'; exception when others then msg := sqlerrm; end;
  perform t.eq(msg like '%ghi tay%', true, 'C6: khoản từ phiếu nhập không chuyển');
  perform t.logout();

  -- Khoản két nơi khác trả: chủ chỉ quản lý một nơi không hủy được
  select id into m from expenses where outlet_id = k and status = 'active' and till_outlet_id = a limit 1;
  update memberships set status = 'removed' where user_id = ow and outlet_id = a;
  perform t.login(ow);
  begin perform fn_reverse_expense(m, 'thử'); msg := 'KHÔNG CHẶN'; exception when others then msg := sqlerrm; end;
  perform t.eq(msg like '%cả hai cơ sở%', true, 'hủy khoản trừ két nơi khác: phải quản lý cả hai nơi');
  perform t.logout();
end $$;
rollback;
