-- 0194: một loại card, dây gai 0,6 m; kiểm nguyên liệu tồn ít nhất 2 ngày một lần, Bỏ qua = app tự tính, đã trừ phần bán (0220); Kiểm kho có hoặc không ghi Hao hụt; Tồn kho chung
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; k uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; org uuid := (f->>'org')::uuid;
  prod uuid; raw uuid; need numeric; cooked uuid; r jsonb; x jsonb; de uuid; de2 uuid; d0 date := vn_today() - 2; w jsonb; c1 uuid; card uuid; tui uuid; bal numeric; n numeric;
begin
  perform t.login((f->>'admin')::uuid); k := fn_create_outlet('Bếp thử 0194', 'KITCHEN'); perform t.logout();
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = org;
  update ingredients set cook_ratio = 2, weigh_states = array['goc', 'san', 'dong'] where id = raw;
  update ingredients set day_end_weigh = (id = raw) where org_id = org;
  update outlets set sells_cooked = true, kitchen_id = k where id = a;
  cooked := _cooked_item(raw);
  select id into card from ingredients where org_id = org and code = 'card_moi';
  select id into tui from ingredients where org_id = org and code = 'tui';

  -- Một loại card
  perform t.eq((select count(*)::int from ingredients where org_id = org and status = 'active' and (card_for_product is not null or code in ('card', 'card_trang', 'day_gai'))), 0, 'card cũ, dây cũ ngừng dùng');
  perform t.eq((select cost_vnd from container_std_costs where container = 'chai' order by valid_from desc limit 1), 3212, 'bao bì chai = 2.000 + 650 + 220 + 342');
  perform t.eq((select cost_vnd from container_std_costs where container = 'coc' order by valid_from desc limit 1), 2511, 'bao bì ly = 1.949 + 220 + 342');

  -- Ngày D−2: có 20 ly nguyên liệu đã nấu, cân đúng 20 ly, trong đó 5 ly cấp đông
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at)
  values (a, cooked, need * 20, 'transfer_in', 'stock_transfers', gen_random_uuid(), d0, now() - interval '3 days');
  perform t.login(ow);
  perform t.ok((fn_weigh_schedule(a, d0)->>'due')::boolean, 'chưa kiểm lần nào: bắt buộc');
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', need * 15), jsonb_build_object('state', 'dong', 'gross', need * 5))));
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'business_date', d0, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w))->>'id')::uuid;
  perform t.logout();
  update day_ends set created_at = now() - interval '2 days' where id = de;

  -- Ngày D−1: không bắt buộc, bỏ qua cả phần; bán 10 ly
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at)
  values (a, cooked, -need * 10, 'sale_packaging', 'orders', gen_random_uuid(), d0 + 1, now() - interval '1 day');
  perform t.login(ow);
  x := fn_weigh_schedule(a, d0 + 1);
  perform t.ok(not (x->>'due')::boolean and (x->>'next_date')::date = d0 + 2, 'hôm sau không bắt buộc, lần tới là ngày kia');
  de2 := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'business_date', d0 + 1, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', '[]'::jsonb))->>'id')::uuid;
  perform t.ok((select weigh_skipped from day_ends where id = de2) and not exists (select 1 from day_end_weighs where day_end_id = de2), 'bỏ qua cả phần: lưu được, không ghi dòng cân');

  -- Hôm nay: bắt buộc; bán 4 ly thật
  perform t.ok((fn_weigh_schedule(a)->>'due')::boolean, 'cách 2 ngày: bắt buộc');
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","lines":[],"weighs":[]}')$q$, a, gen_random_uuid()), 'ngày bắt buộc không gửi số cân thì chặn', 'Chưa cân đủ');
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 3), jsonb_build_object('product_id', prod, 'qty', 1, 'container', 'coc'))));
  perform t.eq(t.stock(a, 'card_moi'), -4::numeric, 'chai và ly đều trừ 1 card');
  perform t.eq(t.stock(a, 'day_gai_m'), -2.4, 'chai và ly đều trừ 0,6 m dây');
  -- Cân 6 ly, đúng: lượng dùng tính cả 2 ngày = 14 ly
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', need * 6))));
  x := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w))->0;
  perform t.eq((x->>'used_qty')::numeric, round(need * 14 / 2, 1), 'đã dùng tính từ lần cân trước, không chỉ hôm nay');
  perform t.eq((x->>'prev_qty')::numeric, round(need * 20 / 2, 1), 'số lần cân trước');
  perform t.eq((x->>'other_qty')::numeric, 0::numeric, 'không có thay đổi khác');
  perform t.eq((x->>'diff_qty')::numeric, 0::numeric, 'cân đúng thì khớp cả khoảng');
  perform t.eq((x->>'since_date')::date, d0, 'tính từ ngày cân trước');
  -- Bỏ qua: ước tính như hôm qua = 10 ly, lẽ ra còn 6 → thừa 4 ly, chủ thấy
  x := (select e from jsonb_array_elements(fn_day_end_weigh_items(a)) e where (e->>'ingredient_id')::uuid = raw);
  perform t.eq((x->'estimate'->0->>'qty')::numeric, need * 6, 'màn kiểm nhận số trên sổ, đã trừ 4 ly bán hôm nay (0220)');
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'skip', true));
  x := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w))->0;
  perform t.ok((x->>'estimated')::boolean and (x->>'diff_qty')::numeric = 0 and not (x->>'over')::boolean and (x->>'net_qty')::numeric = round(need * 6 / 2, 1), 'bỏ qua: số còn là lẽ ra còn, không lệch (0220)');
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w))->>'id')::uuid;
  perform t.ok((select estimated and reason = 'Chưa cân, app tự tính' from day_end_weighs where day_end_id = de), 'lưu dấu ước tính và lý do');
  perform t.eq((select sum(item_qty) from day_end_weigh_parts where day_end_id = de and state = 'dong'), need * 5, 'phần cấp đông giữ như lần cân trước');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = cooked), need * 6, 'sổ giữ số đã trừ phần bán (0220)');
  perform t.ok((fn_weigh_schedule(a, vn_today() + 1)->>'due')::boolean, 'chỉ bỏ qua, chưa cân loại nào: hôm sau vẫn bắt buộc');
  -- Tồn kho: 5 ly cấp đông, 5 ly sẵn dùng
  x := (select e from jsonb_array_elements(fn_stock_overview(a)->'items') e where (e->>'ingredient_id')::uuid = raw);
  perform t.eq((x->>'frozen')::numeric, need * 5, 'Tồn kho: cấp đông theo lần kiểm');
  perform t.eq((x->>'ready')::numeric, need * 1, 'Tồn kho: sẵn dùng là phần còn lại');
  perform fn_reverse_day_end(de);

  -- Đếm theo ly rồi bỏ qua phần còn lại: không cộng hai lần
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'skip', true), jsonb_build_object('product_id', prod, 'fresh', 3, 'frozen', 0));
  x := (select e from jsonb_array_elements(fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w))) e where (e->>'ingredient_id')::uuid = raw);
  perform t.eq((x->>'net_qty')::numeric, round(need * 3 / 2, 1), 'chia thêm 3 ly từ phần để chung: phần app tự tính còn 3 ly');
  -- Cân thật hôm nay với 2 ly chia sẵn, rồi bán 1 ly: Theo ly còn 1
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', need * 4))), jsonb_build_object('product_id', prod, 'fresh', 2, 'frozen', 0));
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w))->>'id')::uuid;
  update day_ends set created_at = now() - interval '1 second' where id = de;
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))));
  x := fn_stock_overview(a);
  perform t.eq((x->'cups'->0->>'fresh')::int, 1, 'bán trừ ly chia sẵn trước, còn 1 trên sổ ly (0207)');
  perform t.ok(not (fn_weigh_schedule(a, vn_today() + 1)->>'due')::boolean, 'hôm nay đã cân: mai không bắt buộc');
  perform t.logout();

  -- Kiểm kho
  perform t.login(st);
  perform t.throws(format($q$select fn_post_count('{"outlet_id":"%s","mode":"reset","lines":[{"ingredient_id":"%s","qty_actual":5}]}')$q$, a, tui), 'nhân viên không được kiểm lại từ đầu', 'Chỉ chủ cơ sở');
  perform t.logout(); perform t.login(ow);
  x := fn_count_preview(jsonb_build_object('outlet_id', a, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', card, 'qty_actual', 320))))->0;
  perform t.ok((x->>'baseline')::boolean and (x->>'book')::numeric = -5, 'lần đếm đầu là mốc, thấy số cũ');
  c1 := (fn_post_count(jsonb_build_object('outlet_id', a, 'mode', 'count', 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', card, 'qty_actual', 320))))->>'id')::uuid;
  perform t.eq((select count(*)::int from _diff_rows(vn_today(), vn_today()) where outlet_id = a and kind = 'count'), 0, 'lần đếm đầu không vào Hao hụt');
  r := fn_post_count(jsonb_build_object('outlet_id', a, 'mode', 'count', 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', card, 'qty_actual', 310, 'reason', 'shrink'))));
  perform t.eq((r->>'loss_vnd')::numeric, 2200::numeric, 'lần sau thiếu 10 card = 2.200 đ');
  perform t.eq((select sum(vnd) from _diff_rows(vn_today(), vn_today()) where outlet_id = a and kind = 'count'), 2200::numeric, 'vào Hao hụt');
  perform fn_post_count(jsonb_build_object('outlet_id', a, 'mode', 'reset', 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', card, 'qty_actual', 100)),
    'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'goc', 'gross', 50), jsonb_build_object('state', 'san', 'gross', 80))))));
  perform t.eq(t.stock(a, 'card_moi'), 100::numeric, 'kiểm lại từ đầu: sổ nhận số mới');
  perform t.eq((select sum(vnd) from _diff_rows(vn_today(), vn_today()) where outlet_id = a and kind = 'count'), 2200::numeric, 'kiểm lại từ đầu: Hao hụt không đổi');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = raw), 50::numeric, 'cân nguyên liệu: sổ gốc = số cân');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = cooked), 80::numeric, 'cân nguyên liệu: sổ sẵn dùng = số cân');
  perform t.logout();
  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_stock_overview(%L)$q$, a), 'người ngoài không xem được tồn kho', 'quyền');
  perform t.throws(format($q$select fn_weigh_schedule(%L)$q$, a), 'người ngoài không xem được lịch kiểm', 'quyền');
end $$;
rollback;
