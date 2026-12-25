-- 0220 (Tùng 24/12 17:07): Bỏ qua lúc cân giữ số đã trừ phần bán, không lệch (D5); nguyên liệu trong sữa lẻ để sang mai tính vào lẽ ra còn (D1);
-- màn Bán biết phiếu chưa nhận gồm gì, đã bán mấy ly, ai đã chọn Bán trước (B10)
begin;
do $$
declare
  f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  k uuid; prod uuid; raw uuid; need numeric; cooked uuid; de uuid; w jsonb; x jsonb; p jsonb; od uuid; tr uuid; tr2 uuid; n numeric; m numeric; bal numeric; pk uuid; d0 date := vn_today();
begin
  perform t.login((f->>'admin')::uuid); k := fn_create_outlet('Bếp thử 0220', 'KITCHEN'); perform t.logout();
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, d0) join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = org;
  update ingredients set cook_ratio = 2, weigh_states = array['goc', 'san', 'dong'] where id = raw;
  update ingredients set day_end_weigh = (id = raw) where org_id = org;
  update outlets set sells_cooked = true, kitchen_id = k where id = a;
  update org_attendance_settings set day_end_open = '00:00', day_end_target = '00:00';
  cooked := _cooked_item(raw);
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at) values (a, cooked, need * 20, 'transfer_in', 'thu', gen_random_uuid(), d0 - 1, now() - interval '1 day');
  perform t.login(ow);
  od := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 4))))->>'id')::uuid;

  -- (1) Bỏ qua: phép tính cho nhân viên thấy, theo gam gốc (tỷ lệ 2)
  x := (select e->'today' from jsonb_array_elements(fn_day_end_weigh_items(a)) e where (e->>'ingredient_id')::uuid = raw);
  perform t.eq((x->>'open')::numeric, round(need * 10, 1), 'đầu ngày');
  perform t.eq((x->>'sold')::numeric, round(need * 2, 1), 'đã bán hôm nay');
  perform t.eq((x->>'got')::numeric + (x->>'other')::numeric, 0::numeric, 'không nhận thêm, không có khoản khác');
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'skip', true));
  -- có 1 chai tồn: nguyên liệu trong chai không còn trong hộp
  p := jsonb_build_object('outlet_id', a, 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'left_qty', 1, 'waste_qty', 0)), 'weighs', w);
  x := (select e from jsonb_array_elements(fn_day_end_weigh_check(p)) e where (e->>'ingredient_id')::uuid = raw);
  perform t.eq((x->>'net_qty')::numeric, round(need * 7.5, 1), 'app tính còn = 20 − 4 bán − 1 chai tồn');
  perform t.ok((x->>'diff_qty')::numeric = 0 and not (x->>'over')::boolean and (x->>'estimated')::boolean and (x->>'money')::numeric = 0, 'loại bỏ qua không lệch');
  -- hàng hỏng vừa ghi, chưa trừ sổ
  x := (select e from jsonb_array_elements(fn_day_end_weigh_check(p || jsonb_build_object('damage', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', need))))) e where (e->>'ingredient_id')::uuid = raw);
  perform t.ok((x->>'net_qty')::numeric = round(need * 7, 1) and (x->>'diff_qty')::numeric = 0, 'trừ cả hàng hỏng vừa ghi');
  bal := _item_bal(a, cooked);
  de := (fn_post_day_end(p || jsonb_build_object('client_id', gen_random_uuid()))->>'id')::uuid;
  perform t.eq(_item_bal(a, cooked), bal, 'lưu xong sổ không bị chỉnh, vẫn là số đã trừ phần bán');
  perform t.ok((select estimated and not over and diff_qty = 0 and net_qty = round(need * 7.5, 1) from day_end_weighs where day_end_id = de and ingredient_id = raw), 'lưu đúng số app tính');
  perform t.eq((select round(sum(raw_qty), 1) from day_end_weigh_parts where day_end_id = de and ingredient_id = raw), round(need * 7.5, 1), 'chi tiết theo trạng thái cộng lại đúng');
  perform t.eq((select coalesce(sum(vnd), 0) from _diff_rows(d0, d0) where outlet_id = a), 0::numeric, 'không vào lệch kho');
  -- hủy muộn đơn bán trước giờ đong: loại bỏ qua thì sổ cứ theo đơn, không chỉnh ngược
  update day_ends set weighed_at = now() + interval '1 minute' where id = de;
  perform fn_reverse_order(od, 'thử');
  perform t.eq(_item_bal(a, cooked), need * 20, 'hủy đơn: hàng về lại sổ');
  perform t.ok((select diff_qty = 0 and net_qty = round(need * 9.5, 1) and expected_qty = net_qty from day_end_weighs where day_end_id = de and ingredient_id = raw), 'số app tính đổi theo, vẫn không lệch');
  perform fn_reverse_day_end(de);

  -- (2) Sữa lẻ 100 ml để sang mai: phần nằm trong sữa đã trừ khỏi lẽ ra còn
  m := round(need * 100 / 330.0, 3); n := need * 20 - m;
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', n))));
  p := jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w, 'leftovers', jsonb_build_array(jsonb_build_object('product_id', prod, 'ml', 100)));
  x := (select e from jsonb_array_elements(fn_day_end_weigh_check(p)) e where (e->>'ingredient_id')::uuid = raw);
  perform t.ok(abs((x->>'diff_qty')::numeric) <= 0.1, 'cân đúng phần còn trong hộp thì khớp');
  perform t.ok((x->>'milk_qty')::numeric = round(m / 2, 1) and (x->>'milk_ml')::numeric = 100, 'trả phần nằm trong sữa lẻ để hiện');
  de := (fn_post_day_end(p || jsonb_build_object('client_id', gen_random_uuid(), 'business_date', d0 - 1))->>'id')::uuid;
  perform t.ok((select abs(diff_qty) <= 0.1 from day_end_weighs where day_end_id = de and ingredient_id = raw), 'lưu cũng khớp');
  perform t.ok(abs(_item_bal(a, cooked) - need * 20) < 0.01, 'sổ vẫn giữ phần nằm trong sữa lẻ');
  -- hôm sau đổ đi: chưa lưu thì Đối chiếu đã tính, lưu xong vẫn khớp
  p := jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w, 'leftover_uses', jsonb_build_array(jsonb_build_object('product_id', prod, 'action', 'discard')));
  x := (select e from jsonb_array_elements(fn_day_end_weigh_check(p)) e where (e->>'ingredient_id')::uuid = raw);
  perform t.ok(abs((x->>'diff_qty')::numeric) <= 0.1 and (x->>'milk_qty')::numeric = 0, 'hôm sau đổ đi: không báo thừa');
  de := (fn_post_day_end(p || jsonb_build_object('client_id', gen_random_uuid()))->>'id')::uuid;
  perform t.ok((select abs(diff_qty) <= 0.1 from day_end_weighs where day_end_id = de and ingredient_id = raw), 'lưu xong vẫn khớp');
  perform t.ok(abs(_item_bal(a, cooked) - n) < 0.01, 'sổ bằng số cân');

  -- (3) Phiếu chưa nhận
  select id into pk from ingredients where org_id = org and grp = 'packaging' and status = 'active' order by code limit 1;
  perform t.logout(); perform t.login((f->>'admin')::uuid);
  tr := (fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'state', 'fresh', 'qty', 5), jsonb_build_object('ingredient_id', pk, 'qty', 10))))->>'id')::uuid;
  tr2 := (fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', pk, 'qty', 10))))->>'id')::uuid;
  perform t.logout(); perform t.login(ow);
  update stock_transfers set created_at = now() - interval '1 minute' where id in (tr, tr2);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))));
  perform t.logout(); perform t.login(st);
  x := (select e from jsonb_array_elements(fn_sale_availability(a)->'pending') e where (e->>'id')::uuid = tr);
  perform t.ok((x->>'cups')::int = 5 and (x->>'packs')::int = 1 and (x->>'foods')::int = 0 and (x->>'sold')::int = 2 and not (x->>'acked')::boolean, 'phiếu có 5 ly, 1 loại vật tư, đã bán 2 ly');
  x := (select e from jsonb_array_elements(fn_sale_availability(a)->'pending') e where (e->>'id')::uuid = tr2);
  perform t.ok((x->>'cups')::int = 0 and (x->>'foods')::int = 0 and (x->>'packs')::int = 1, 'phiếu chỉ có vật tư');
  perform fn_log_stock_out_sale(jsonb_build_object('outlet_id', a, 'kind', 'not_received', 'transfer_id', tr, 'reason', 'Bán trước khi nhận hàng', 'client_id', gen_random_uuid()));
  perform t.ok((select (e->>'acked')::boolean from jsonb_array_elements(fn_sale_availability(a)->'pending') e where (e->>'id')::uuid = tr)
     and not (select (e->>'acked')::boolean from jsonb_array_elements(fn_sale_availability(a)->'pending') e where (e->>'id')::uuid = tr2), 'chọn Bán trước tính riêng từng phiếu');
  perform t.logout();
  update outlets set sells_cooked = false where id = a;
  perform t.login(st);
  x := fn_sale_availability(a);
  perform t.ok(not (x->>'enabled')::boolean and jsonb_array_length(x->'pending') = 2 and jsonb_array_length(x->'products') = 0, 'chi nhánh không dùng bếp vẫn thấy phiếu chưa nhận, không gắn nhãn hết');
end $$;
rollback;
