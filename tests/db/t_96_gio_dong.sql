-- 0196: nhớ giờ đong. Đơn bán sau giờ đong trừ khỏi số vừa đong, không tính vào lệch; đơn trước giờ đong ghi, hủy muộn chỉ sửa lệch ngày đó
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; k uuid; ow uuid := (f->>'owner')::uuid; org uuid := (f->>'org')::uuid;
  prod uuid; raw uuid; need numeric; cooked uuid; x jsonb; de uuid; w jsonb; o1 uuid; ts timestamptz := now() - interval '20 minutes';
  bal numeric; ok_day boolean;
begin
  perform t.login((f->>'admin')::uuid); k := fn_create_outlet('Bếp thử 0196', 'KITCHEN'); perform t.logout();
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = org;
  update ingredients set cook_ratio = 2, weigh_states = array['goc', 'san', 'dong'] where id = raw;
  update ingredients set day_end_weigh = (id = raw) where org_id = org;
  update outlets set sells_cooked = true, kitchen_id = k where id = a;
  cooked := _cooked_item(raw);
  -- Quá gần 0 giờ Việt Nam thì "20 phút trước" rơi vào hôm qua: đẩy giờ đong về đầu ngày
  ok_day := (ts at time zone 'Asia/Ho_Chi_Minh')::date = vn_today() and ((ts - interval '30 minutes') at time zone 'Asia/Ho_Chi_Minh')::date = vn_today();
  if not ok_day then raise notice 'bỏ qua t_96: quá gần nửa đêm'; return; end if;
  -- Đơn "ghi muộn" không gửi giờ thì giờ bán = lúc ghi
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at)
  values (a, cooked, need * 20, 'transfer_in', 'stock_transfers', gen_random_uuid(), vn_today() - 1, now() - interval '1 day');
  perform t.login(ow);
  -- 3 ly bán trước giờ đong, 1 ly sau giờ đong
  o1 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'placed_at', ts - interval '30 minutes', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 3))))->>'id')::uuid;
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'placed_at', ts + interval '5 minutes', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  bal := need * 20 - (select -sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = cooked and ref_table = 'orders');
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', need * 17))));
  x := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w, 'weighed_at', ts))->0;
  perform t.eq((x->>'diff_qty')::numeric, 0::numeric, 'đong 17 ly lúc 10:20, đơn sau đó không tính vào lệch');
  perform t.eq((x->>'used_qty')::numeric, round(need * 3 / 2, 1), 'lượng đã dùng chỉ tới giờ đong');
  x := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w))->0;
  perform t.eq((x->>'diff_qty')::numeric, round(need * 1 / 2, 1), 'app cũ không gửi giờ đong: tính như trước');
  perform t.throws(format($q$select fn_day_end_weigh_check('{"outlet_id":"%s","lines":[],"weighs":[],"weighed_at":"%s"}')$q$, a, now() + interval '1 hour'), 'giờ đong tương lai', 'chưa tới');
  perform t.throws(format($q$select fn_day_end_weigh_check('{"outlet_id":"%s","lines":[],"weighs":[],"weighed_at":"%s"}')$q$, a, now() - interval '3 days'), 'giờ đong trước ngày ghi', 'Giờ đong phải');

  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w, 'weighed_at', ts))->>'id')::uuid;
  perform t.eq((select weighed_at from day_ends where id = de), ts, 'lưu giờ đong');
  perform t.eq(t.stock(a, (select code from ingredients where id = cooked)), need * 16, 'tồn mang sang = 17 ly đong − 1 ly bán sau');
  perform t.eq((select at from _last_weighs(a, vn_today() + 1) where raw_id = raw), ts, 'lần cân gần nhất lấy giờ đong');

  -- Bán thêm sau khi lưu: trừ tiếp như thường
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  perform t.eq(t.stock(a, (select code from ingredients where id = cooked)), need * 15, 'bán sau khi lưu trừ khỏi tồn');
  perform t.eq((select diff_qty from day_end_weighs where day_end_id = de), 0::numeric, 'và không đổi lệch ngày đó');
  -- Ghi muộn 1 đơn bán trước giờ đong (2 ly): tồn giữ nguyên, ngày đó hóa ra thừa 2 ly
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'placed_at', ts - interval '10 minutes', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))));
  perform t.eq(t.stock(a, (select code from ingredients where id = cooked)), need * 15, 'đơn trước giờ đong ghi muộn: tồn mang sang giữ nguyên');
  perform t.eq((select diff_qty from day_end_weighs where day_end_id = de), round(need * 2 / 2, 1), 'chỉ sửa lệch của ngày');
  perform t.eq((select -sum(qty_delta) from stock_movements where ref_table = 'day_ends' and ref_id = de and reason = 'count_adjust' and ingredient_id = cooked), -(need * 2), 'phần chỉnh sổ khớp phần lệch');
  -- Hủy đơn 3 ly bán trước giờ đong: tồn vẫn giữ
  perform fn_reverse_order(o1, 'Ghi nhầm');
  perform t.eq(t.stock(a, (select code from ingredients where id = cooked)), need * 15, 'hủy đơn trước giờ đong: tồn mang sang giữ nguyên');
  perform t.eq((select diff_qty from day_end_weighs where day_end_id = de), round(need * -1 / 2, 1), 'lệch của ngày sửa theo đơn hủy');
  -- Hoàn tác rồi ghi lại: ra đúng cùng một tồn
  perform fn_edit_day_end(de, jsonb_build_object('client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w, 'weighed_at', ts));
  perform t.eq(t.stock(a, (select code from ingredients where id = cooked)), need * 15, 'sửa báo cáo sau đó: đơn bán sau giờ đong vẫn chỉ trừ một lần');
  perform t.eq((select dw.diff_qty from day_end_weighs dw join day_ends d on d.id = dw.day_end_id and d.status = 'active' where d.outlet_id = a), round(need * -1 / 2, 1), 'lệch tính lại khớp phần đã sửa dần');
  perform fn_stock_overview(a); perform fn_stock_card(a, raw, vn_today());
  perform t.logout();
end $$;
rollback;
