-- 0177 (Tùng 14/12 10:48, 11:09): Nguồn tiền khi ghi chi phí và nhập hàng.
-- Cờ tắt: như cũ (cash_source null). Cờ bật: chủ mặc định Không lấy từ két, nhân viên mặc định Tiền két;
-- chỉ khoản Tiền két trừ két, không xét giờ chấm ra; sửa không gửi nguồn thì giữ nguồn cũ; phiếu nhập mang nguồn sang khoản chi.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; org uuid := (f->>'org')::uuid;
        c uuid; e1 uuid; e2 uuid; e3 uuid; e4 uuid; ing uuid; pu uuid; pu2 uuid; r jsonb; old_id uuid;
begin
  select id into c from expense_categories where group_code = 'van_hanh' and valid_to is null limit 1;
  insert into org_cash_settings (org_id) values (org) on conflict do nothing;
  insert into attendance_events (outlet_id, user_id, business_date, kind) values (a, st, vn_today(), 'in');

  -- Cờ tắt: không lưu nguồn tiền, tính như cũ
  perform t.login(st);
  old_id := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 7000, 'category_id', c, 'item_name', 'Đá cũ', 'cash_source', 'outside'))->>'id')::uuid;
  perform t.eq((select cash_source from expenses where id = old_id), null::text, 'cờ tắt: không lưu nguồn tiền');
  perform t.eq((fn_cash_source_default(a)->>'on')::boolean, false, 'cờ tắt: màn ghi chi phí không hiện ô Nguồn tiền');
  perform t.logout();
  perform t.eq(_shift_expense(a, vn_today()), 7000, 'khoản cũ (null) tính như cũ: ghi trước giờ chấm ra thì trừ két');

  update org_cash_settings set expense_cash_source_on = true where org_id = org;

  -- Mặc định theo vai trò
  perform t.login(st);
  perform t.eq(fn_cash_source_default(a)->>'default', 'till', 'nhân viên mặc định Tiền két');
  e1 := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 30000, 'category_id', c, 'item_name', 'Đá'))->>'id')::uuid;
  e2 := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 15000, 'category_id', c, 'item_name', 'Ly nhựa', 'cash_source', 'outside'))->>'id')::uuid;
  perform t.logout();
  perform t.login(ow);
  perform t.eq(fn_cash_source_default(a)->>'default', 'outside', 'chủ cơ sở mặc định Không lấy từ két');
  e3 := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 5000, 'category_id', c, 'item_name', 'Đá chủ'))->>'id')::uuid;
  e4 := (fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 10000, 'category_id', c, 'item_name', 'Đá két', 'cash_source', 'till'))->>'id')::uuid;
  perform t.logout();
  perform t.eq((select cash_source from expenses where id = e1), 'till', 'nhân viên không chọn: lưu Tiền két');
  perform t.eq((select cash_source from expenses where id = e3), 'outside', 'chủ không chọn: lưu Không lấy từ két');
  -- Chi từ két = 7.000 (khoản cũ) + 30.000 (nhân viên) + 10.000 (chủ chọn Tiền két)
  perform t.eq(_shift_expense(a, vn_today()), 47000, 'chỉ khoản Tiền két trừ két');

  -- Không xét giờ chấm ra: khoản Tiền két ghi sau lúc chấm ra vẫn trừ két
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values (a, st, vn_today(), 'out', now() + interval '1 minute');
  insert into expenses (outlet_id, spent_on, category, amount_vnd, created_by, created_at, cash_source)
  values (a, vn_today(), 'khac', 2000, st, now() + interval '2 hours', 'till'), (a, vn_today(), 'khac', 3000, st, now() + interval '2 hours', null);
  perform t.eq(_shift_expense(a, vn_today()), 49000, 'Tiền két ghi sau chấm ra vẫn trừ; khoản cũ ghi sau chấm ra vẫn không trừ');
  perform t.eq((select in_till(e) from expenses e where id = e2), false, 'in_till: Không lấy từ két');
  perform t.eq((select in_till(e) from expenses e where id = old_id), true, 'in_till: khoản cũ theo cách cũ');

  -- Sửa không gửi nguồn tiền: giữ nguồn cũ; gửi thì đổi
  perform t.login(ow);
  r := fn_edit_expense(e1, jsonb_build_object('client_id', gen_random_uuid(), 'amount_vnd', 31000, 'category_id', c, 'item_name', 'Đá'));
  perform t.eq((select cash_source from expenses where id = (r->>'id')::uuid), 'till', 'chủ sửa số tiền khoản của nhân viên: vẫn Tiền két, không về mặc định của chủ');
  r := fn_edit_expense((r->>'id')::uuid, jsonb_build_object('client_id', gen_random_uuid(), 'amount_vnd', 31000, 'category_id', c, 'item_name', 'Đá', 'cash_source', 'outside'));
  perform t.eq((select cash_source from expenses where id = (r->>'id')::uuid), 'outside', 'sửa đổi được nguồn tiền');
  r := fn_edit_expense(old_id, jsonb_build_object('client_id', gen_random_uuid(), 'amount_vnd', 7000, 'category_id', c, 'item_name', 'Đá cũ'));
  perform t.eq((select cash_source from expenses where id = (r->>'id')::uuid), 'till', 'sửa khoản cũ: nguồn theo cách tính cũ');
  perform t.logout();
  perform t.eq(_shift_expense(a, vn_today()), 19000, 'sau khi sửa: 7.000 (khoản cũ, nay ghi rõ Tiền két) + 10.000 + 2.000; khoản Đá 31.000 đã đổi sang Không lấy từ két');

  -- Phiếu nhập: nguồn tiền lưu ở phiếu và khoản chi phiếu sinh ra
  select i.id into ing from ingredients i join outlets o on o.org_id = i.org_id where o.id = a and i.status = 'active' limit 1;
  perform t.login(st);
  pu := (fn_post_purchase(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'total_vnd', 50000,
          'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 1000, 'unit_cost_vnd', 50))))->>'id')::uuid;
  perform t.logout();
  perform t.eq((select cash_source from purchases where id = pu), 'till', 'nhân viên nhập hàng: mặc định Tiền két');
  perform t.eq((select string_agg(distinct cash_source, ',') from expenses where purchase_id = pu), 'till', 'khoản chi của phiếu mang nguồn tiền của phiếu');
  perform t.login(ow);
  pu2 := (fn_edit_purchase(pu, 'Sửa số', jsonb_build_object('client_id', gen_random_uuid(), 'total_vnd', 60000,
          'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 1000, 'unit_cost_vnd', 60))))->>'id')::uuid;
  perform t.eq((select cash_source from purchases where id = pu2), 'till', 'chủ sửa phiếu không đổi nguồn: giữ Tiền két');
  perform t.logout();
end $$;
rollback;
