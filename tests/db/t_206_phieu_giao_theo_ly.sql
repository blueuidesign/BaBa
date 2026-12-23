-- 0206: ly chia sẵn là số ly trên sổ chi nhánh; bếp trừ lùi; bán trừ ly trước; kiểm cuối ngày so ly với ly;
-- trả về bếp chọn kho; chủ nhờ cất đông, mang về; tồn theo đợt giao (việc 23, 20)
begin;
do $$
declare
  f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  k uuid; prod uuid; raw uuid; need numeric; y numeric; cooked uuid; soaked uuid; r jsonb; x jsonb; tid uuid; ln uuid; od uuid; de uuid; ly uuid; lz uuid; w jsonb; n int; tk uuid; b0 numeric; u numeric; cost numeric; ret uuid;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử theo ly', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (st, k, 'staff', 'active'), (ow, k, 'owner', 'active');
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw), cook_ratio = case when id = raw then 2 else cook_ratio end where org_id = org and grp = 'main';
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = org and model <> 'KITCHEN';
  update org_attendance_settings set day_end_open = '00:00', day_end_target = '00:00';
  y := _yield(raw); cooked := _cooked_item(raw); soaked := _soaked_item(raw);
  -- Bếp có 1 ly sẵn dùng, 1 ly sơ chế (ngâm), còn lại gốc
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (k, cooked, need, 'batch_in', 'thu', gen_random_uuid(), vn_today()), (k, soaked, 10, 'batch_in', 'thu', gen_random_uuid(), vn_today());

  perform t.login(st);
  perform t.throws(format($q$select fn_send_transfer('{"from_outlet":"%s","to_outlet":"%s","lines":[{"product_id":"%s","state":"fresh","qty":1.5}]}')$q$, k, a, prod), 'nửa ly thì báo lỗi', 'số nguyên');
  -- Xem lại trước khi gửi: tính y như gửi nhưng không để lại gì
  select count(*) into n from stock_transfers;
  x := fn_transfer_preview(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'state', 'fresh', 'qty', 5, 'cooked_on', vn_today() - 1))));
  perform t.ok(jsonb_array_length(x->'lines'->0->'draws') >= 3, 'xem lại hiện bếp sẽ trừ kho nào');
  perform t.ok((select count(*) from stock_transfers) = n and _item_bal(k, cooked) = need and _item_bal(k, raw) = 0, 'xem lại không tạo phiếu, không đụng kho');
  -- Giao gam theo nguyên liệu gốc + kho: máy chủ tự ra đúng mặt hàng
  x := fn_transfer_preview(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('raw_id', raw, 'state', 'san', 'qty', 12, 'cooked_on', vn_today()))));
  perform t.ok((x->'lines'->0->>'ingredient_id')::uuid = cooked and x->'lines'->0->>'state' = 'san', 'giao gam: chọn hạt và kho thì ra đúng mặt hàng');

  r := fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(
         jsonb_build_object('product_id', prod, 'state', 'fresh', 'qty', 5, 'cooked_on', vn_today() - 1),
         jsonb_build_object('product_id', prod, 'state', 'frozen', 'qty', 2, 'cooked_on', vn_today() - 1),
         jsonb_build_object('ingredient_id', (select id from ingredients where code = 'card_moi' and org_id = org), 'qty', 50))));
  tid := (r->>'id')::uuid;
  select id into ly from ingredients where cup_of = prod and cup_state = 'fresh'; select id into lz from ingredients where cup_of = prod and cup_state = 'frozen';
  perform t.ok((select status = 'hidden' and unit = 'ly' from ingredients where id = ly), 'mặt hàng ly ẩn khỏi danh sách nguyên liệu');
  -- R2: ly sẵn dùng lấy hết 1 ly đã nấu, 10 g sơ chế, phần còn lại từ gốc
  perform t.eq(_item_bal(k, cooked), 0::numeric, 'bếp trừ kho sẵn dùng trước');
  perform t.eq(_item_bal(k, soaked), 0::numeric, 'rồi tới sơ chế');
  perform t.eq(round(_item_bal(k, raw), 1), round(-(need * 6 - 10 * y / coalesce((select nullif(soak_ratio, 0) from ingredients where id = raw), 1)) / y, 1), 'phần còn lại trừ gốc, kể cả âm');
  perform t.eq(_item_bal(k, ly), 0::numeric, 'bếp không có sổ ly âm');
  perform t.eq(t.stock(k, 'card_moi'), -50::numeric, 'vật tư trừ thẳng');
  x := fn_stock_transfers(k, null, tid)->0->'lines'->0;
  perform t.ok(x->>'unit' = 'ly' and (x->>'product_id')::uuid = prod and x->>'state' = 'san' and jsonb_array_length(x->'draws') >= 3, 'phiếu ghi rõ bếp đã trừ kho nào');
  -- Hủy phiếu: trả đúng từng kho
  perform fn_cancel_transfer(jsonb_build_object('transfer_id', tid, 'note', 'thử'));
  perform t.ok(_item_bal(k, cooked) = need and _item_bal(k, soaked) = 10 and _item_bal(k, raw) = 0, 'hủy phiếu: ba kho về như cũ');

  r := fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(
         jsonb_build_object('product_id', prod, 'state', 'fresh', 'qty', 5, 'cooked_on', vn_today() - 1))));
  tid := (r->>'id')::uuid;
  select id into ln from stock_transfer_lines where transfer_id = tid;
  perform t.throws(format($q$select fn_receive_transfer('{"transfer_id":"%s","checks":[{"line_id":"%s","qty":3.5}]}')$q$, tid, ln), 'đếm lại phải số nguyên', 'số nguyên');
  perform fn_receive_transfer(jsonb_build_object('transfer_id', tid));
  perform t.eq(_item_bal(a, ly), 5::numeric, 'chi nhánh cộng 5 ly');
  perform t.eq(_item_bal(a, cooked), 0::numeric, 'chi nhánh không cộng gam');
  x := fn_stock_overview(a);
  perform t.eq((x->'cups'->0->>'fresh')::int, 5, 'Tồn kho hiện 5 ly');
  perform t.ok((x->'cups'->0->'lots'->0->>'sell_until')::date = vn_today() + 1 and (x->'cups'->0->'lots'->0->>'qty')::numeric = 5, 'thuộc đợt giao, hạn = ngày làm + 2');
  x := fn_sale_availability(a);
  perform t.eq((select (e->>'cups')::int from jsonb_array_elements(x->'products') e where (e->>'product_id')::uuid = prod), 5, 'màn Bán còn 5 ly');

  -- R1: bán 6 ly: 5 ly từ sổ ly, 1 ly trừ gam; bao bì trừ đủ 6
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 6))));
  od := (r->>'id')::uuid;
  perform t.eq(_item_bal(a, ly), 0::numeric, 'bán hết ly trên sổ, không âm');
  perform t.eq(_item_bal(a, cooked), -need, 'ly thứ 6 trừ gam');
  perform t.eq(t.stock(a, 'card_moi'), -6::numeric, 'card trừ đủ 6');
  select max(unit_cost_vnd) into cost from order_lines where order_id = od;
  perform fn_reverse_order(od, 'thử');
  perform t.ok(_item_bal(a, ly) = 5 and _item_bal(a, cooked) = 0, 'hủy đơn: 5 ly và gam về lại');
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  perform t.eq((select max(unit_cost_vnd)::numeric from order_lines where order_id = (r->>'id')::uuid), cost, 'giá vốn không phụ thuộc bán từ ly hay từ gam');

  -- R3: sổ còn 4 ly. Đếm 2 ly + 1 chai tồn = thiếu 1 ly
  w := jsonb_build_array(jsonb_build_object('product_id', prod, 'fresh', 2, 'frozen', 0));
  x := jsonb_build_array(jsonb_build_object('product_id', prod, 'left_qty', 1, 'waste_qty', 0));
  perform t.throws(format($q$select fn_post_day_end(%L)$q$, jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', x, 'weighs', t.weigh_rest(a, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'empty', true)))::text), 'chưa đếm ly thì không lưu', 'Chưa đếm ly');
  r := fn_day_end_cup_check(jsonb_build_object('outlet_id', a, 'lines', x, 'weighs', w))->0;
  perform t.ok((r->>'expected')::int = 4 and (r->>'short')::int = 1 and (r->>'money')::int < 0, 'đối chiếu: thiếu 1 ly, có tiền');
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', x, 'weighs', t.weigh_rest(a, w)))->>'id')::uuid;
  perform t.eq(_item_bal(a, ly), 3::numeric, 'sổ ly = 2 đếm được + 1 chai tồn');
  perform t.eq(_item_bal(a, cooked), 0::numeric, 'chai tồn làm từ ly không trừ gam');
  perform t.eq((select left_cups from day_end_lines where day_end_id = de), 1, 'nhớ chai tồn làm từ ly');
  perform t.eq((fn_stock_overview(a)->'cups'->0->>'fresh')::int, 2, 'Tồn kho không tính chai tồn');
  perform t.ok(exists (select 1 from day_end_cups where day_end_id = de and short_qty = 1 and reason is not null), 'lưu số thiếu và lý do');
  perform t.logout(); perform t.login(ow);
  perform t.ok(fn_attention(vn_today())::text like '%thiếu 1 ly chia sẵn%', 'Cần xử lý có dòng thiếu ly');
  perform t.eq((select sum(vnd) from _diff_rows(vn_today(), vn_today()) where outlet_id = a and kind = 'day_end'), _cup_unit_cost(prod, vn_today()), 'Hao hụt = giá vốn 1 ly');
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_stock_check(a, vn_today(), vn_today())->'rows') e where (e->>'cup')::boolean and (e->>'diff')::int = -1), 'Đối chiếu kho có dòng ly');
  update day_ends set weighed_at = now() + interval '1 minute' where id = de;
  -- Đơn bán trước giờ đếm mà ghi sau khi lưu: sổ ly giữ số đếm, chỗ thiếu được giải thích
  r := fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  perform t.ok(_item_bal(a, ly) = 3 and (select short_qty = 0 and expected_qty = 3 from day_end_cups where day_end_id = de), 'đơn ghi muộn: hết thiếu, sổ không đổi');
  perform fn_reverse_order((r->>'id')::uuid, 'thử');
  perform t.ok(_item_bal(a, ly) = 3 and (select short_qty = 1 from day_end_cups where day_end_id = de), 'hủy đơn đó: thiếu lại 1 ly');
  perform fn_reverse_day_end(de);
  perform t.eq(_item_bal(a, ly), 4::numeric, 'hoàn tác: sổ ly về 4');
  -- Dư: đếm 6 ly khi sổ 4, có 3 phần gam để chung → tự chia 2 ly, trừ gam, không lệch
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (a, cooked, need * 3, 'transfer_in', 'thu', gen_random_uuid(), vn_today());
  w := t.weigh_rest(a, jsonb_build_array(jsonb_build_object('product_id', prod, 'fresh', 5, 'frozen', 1), jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', need)))));
  x := (select e from jsonb_array_elements(fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w))) e where (e->>'ingredient_id')::uuid = raw);
  perform t.eq((x->>'diff_qty')::numeric, 0::numeric, 'nguyên liệu: đã trừ 2 ly tự chia nên khớp');
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w))->>'id')::uuid;
  perform t.ok(_item_bal(a, ly) = 5 and _item_bal(a, lz) = 1 and _item_bal(a, cooked) = need, 'sổ về đúng số đếm: 5 ly, 1 ly đông, 1 phần gam');
  perform t.eq((select extra_qty from day_end_cups where day_end_id = de), 2, 'ghi 2 ly tự chia');
  perform t.eq((select round(coalesce(sum(vnd), 0)) from _diff_rows(vn_today(), vn_today()) where outlet_id = a and kind = 'day_end'), 0::numeric, 'tự chia không tính Hao hụt');

  -- R4, R6: chủ nhờ cất đông 2, mang về 3; kho chỉ đổi khi nhân viên xác nhận
  update stock_transfer_lines set cooked_on = vn_today() - 2 where id = ln;
  perform t.eq((select sum((e->>'qty')::numeric)::int from jsonb_array_elements(fn_due_stock(a)) e where (e->>'product_id')::uuid = prod), 5, 'hàng tới hạn hôm nay: 5 ly của đợt giao');
  perform t.logout(); perform t.login(st);
  perform t.throws(format($q$select fn_post_stock_tasks('{"outlet_id":"%s","items":[]}')$q$, a), 'nhân viên không gửi yêu cầu', 'Chỉ chủ');
  perform t.logout(); perform t.login(ow);
  perform fn_post_stock_tasks(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'items', jsonb_build_array(
    jsonb_build_object('item_id', ly, 'action', 'freeze', 'qty', 2, 'cooked_on', vn_today() - 2))));
  perform t.eq(_item_bal(a, ly), 5::numeric, 'gửi yêu cầu chưa đổi kho');
  perform t.ok((fn_due_stock(a)->0->>'asked')::boolean, 'đợt này đã có việc nhờ');
  perform t.logout(); perform t.login(st);
  tk := (fn_stock_tasks(a)->0->>'id')::uuid;
  perform fn_finish_stock_task(jsonb_build_object('task_id', tk, 'qty', 2));
  perform t.ok(_item_bal(a, ly) = 3 and _item_bal(a, lz) = 3, 'nhân viên xác nhận: 2 ly sang cấp đông');
  perform t.throws(format($q$select fn_post_freeze('{"outlet_id":"%s","item_id":"%s","qty":9}')$q$, a, ly), 'cất đông quá số có', 'chỉ còn 3');
  r := fn_post_freeze(jsonb_build_object('outlet_id', a, 'item_id', ly, 'qty', 1, 'client_id', gen_random_uuid()));
  perform fn_reverse_freeze((r->>'id')::uuid, 'nhầm');
  perform t.eq(_item_bal(a, ly), 3::numeric, 'hoàn tác cất đông');
  perform t.logout(); perform t.login(ow);
  perform fn_post_stock_tasks(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'items', jsonb_build_array(
    jsonb_build_object('item_id', ly, 'action', 'return', 'qty', 3, 'cooked_on', vn_today() - 2))));
  perform t.logout(); perform t.login(st);
  tk := (select (e->>'id')::uuid from jsonb_array_elements(fn_stock_tasks(a)) e where e->>'action' = 'return');
  perform t.throws(format($q$select fn_finish_stock_task('{"task_id":"%s"}')$q$, tk), 'mang về bếp thì xong bằng phiếu trả', 'phiếu trả');
  -- R5: trả 3 ly và gam đã nấu; bếp chọn ly vào cấp đông (mặc định), gam vào sẵn dùng
  b0 := _item_bal(k, cooked);
  r := fn_send_transfer(jsonb_build_object('from_outlet', a, 'to_outlet', k, 'kind', 'return_expired', 'task_ids', jsonb_build_array(tk), 'lines', jsonb_build_array(
         jsonb_build_object('product_id', prod, 'state', 'fresh', 'qty', 3, 'cooked_on', vn_today() - 2),
         jsonb_build_object('ingredient_id', cooked, 'qty', need, 'cooked_on', vn_today() - 2))));
  ret := (r->>'id')::uuid;
  perform t.ok(_item_bal(a, ly) = 0 and _item_bal(a, cooked) = 0, 'gửi phiếu trả thì kho chi nhánh trừ ngay');
  perform t.ok((select status = 'done' and done_qty = 3 from stock_tasks where id = tk), 'việc chủ nhờ xong');
  perform fn_receive_transfer(jsonb_build_object('transfer_id', ret, 'dests', jsonb_build_array(jsonb_build_object('line_id', (select id from stock_transfer_lines where transfer_id = ret and ingredient_id = cooked), 'dest', 'ready'))));
  perform t.eq(_item_bal(k, lz), 3::numeric, 'bếp nhận ly: giữ theo ly, vào cấp đông');
  perform t.eq(_item_bal(k, cooked) - b0, need, 'gam bếp chọn kho sẵn dùng');
  perform t.eq(fn_stock_transfers(k, null, ret)->0->'lines'->0->>'dest', 'frozen', 'phiếu nhớ đã nhận vào kho nào');
  -- Giao lại 3 ly đông đó: trừ đúng ly, không trừ gốc
  b0 := _item_bal(k, raw);
  perform fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'state', 'frozen', 'qty', 3))));
  perform t.ok(_item_bal(k, lz) = 0 and _item_bal(k, raw) = b0, 'giao lại ly trả về: chỉ trừ sổ ly');

  perform t.ok((select unit_cost > 0 from fn_waste_unit_costs(a, vn_today()) where ingredient_id = ly), 'hủy ly có giá vốn');
  -- Kiểm kho đếm ly
  x := fn_count_preview(jsonb_build_object('outlet_id', a, 'cups', jsonb_build_array(jsonb_build_object('product_id', prod, 'fresh', 4, 'frozen', 3))))->0;
  perform t.ok((x->>'actual')::int = 4 and (x->>'book')::int = 0, 'xem lệch trước khi lưu');
  perform fn_post_count(jsonb_build_object('outlet_id', a, 'mode', 'count', 'cups', jsonb_build_array(jsonb_build_object('product_id', prod, 'fresh', 4, 'frozen', 3))));
  perform t.ok(_item_bal(a, ly) = 4 and _item_bal(a, lz) = 3, 'kiểm kho: sổ ly về đúng số đếm');
  x := fn_stock_item_lots(a, ly);
  perform t.ok((x->>'qty')::numeric = 4 and x->'moves' is not null, 'chi tiết món đọc được');
  perform t.logout();
  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_due_stock(%L)$q$, a), 'người ngoài không xem được', 'quyền');
  perform t.throws(format($q$select fn_stock_tasks(%L)$q$, a), 'người ngoài không xem được việc', 'quyền');
  perform t.throws(format($q$select fn_post_freeze('{"outlet_id":"%s","item_id":"%s","qty":1}')$q$, a, ly), 'người ngoài không cất đông', 'quyền');
  perform t.logout();
end $$;
rollback;
