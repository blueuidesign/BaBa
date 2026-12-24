-- 0219 Chọn ngày bán khi ghi đơn, tiền mặt vào két lúc khách trả, kho không trừ hai lần (việc 19; Tùng 24/12 14:14, 17:09, 17:11).
begin;
create function t.md(p_qty int) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('product_id', t.product('md'), 'qty', p_qty)) $$; -- 15.000 một phần
create function t.bu(a uuid, d date, p_qty int, p_pay text, x jsonb default '{}') returns uuid language sql as $$
  select (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', d, 'payment_method', p_pay, 'lines', t.md(p_qty)) || x)->>'id')::uuid $$;
create function t.dem(a uuid, d date, p_counted int) returns uuid language plpgsql as $$
declare v uuid; begin
  v := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', d, 'lines', '[]'::jsonb, 'cash_counted_vnd', p_counted, 'cash_diff_reason', 'Không rõ'))->>'id')::uuid;
  update day_ends set created_at = now() - interval '1 hour' where id = v; return v; end $$;
create function t.net(d uuid) returns int language sql as $$ select net from _cash_calc(d) $$;
create function t.ket(a uuid, d date) returns int language sql as $$ select ((x->>'counted_vnd')::int + (x->>'topup_vnd')::int + (x->>'delta_vnd')::int) from _cash_after_count(a, d) x $$;
create function t.ban(a uuid, d date) returns int language sql as $$ select (_cash_live(a, d)->>'expected_cash_vnd')::int $$;
-- Trong kiểm thử mọi việc cùng một giao dịch: lùi giờ dòng đảo để đơn sau không bị coi là bản sửa của nó
create function t.lui() returns void language sql as $$ update orders set created_at = now() - interval '2 hours' where status = 'reversal' and created_at = now() $$;
create function t.xong() returns void language plpgsql as $$ begin raise exception 'xong' using errcode = 'P0099'; end $$;

do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; s uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; ad uuid := (f->>'admin')::uuid; org uuid := (f->>'org')::uuid;
        n date := vn_today(); h date := vn_today() - 1; o uuid; o2 uuid; d uuid; d0 uuid; r jsonb; i jsonb; x orders; k uuid; prod uuid; raw uuid; need numeric; cooked uuid; w jsonb; c text; card uuid; c1 uuid;
        dem_h timestamptz := (vn_today() - 1 + time '10:30') at time zone 'Asia/Ho_Chi_Minh';
begin
  insert into org_cash_settings (org_id) values (org) on conflict do nothing;
  update org_cash_settings set expense_cash_source_on = true, late_ask_on = true;

  -- Cờ tắt: như trước
  begin
    perform t.login(s); o := t.bu(a, h, 1, 'cash'); select * into x from orders where id = o;
    perform t.ok(not x.backdated and x.paid_on is null and x.placed_at = now(), 'cờ tắt: ghi như cũ');
    perform t.eq((fn_sale_days(a)->>'can_pick')::boolean, false, 'cờ tắt: không chọn ngày');
    perform t.throws(format('select t.bu(%L, %L, 1, ''cash'', ''{"paid_on":"%s"}'')', a, h, n), 'cờ tắt: không nhận ngày trả', '%Chưa bật%');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;
  update org_cash_settings set backdate_on = true where org_id = org;

  -- Ai chọn được ngày nào
  begin
    perform t.login(s);
    perform t.throws(format('select t.bu(%L, %L, 1, ''cash'')', a, h), 'nhân viên ghi ngày cũ', '%Nhân viên chỉ ghi đơn cho hôm nay%');
    perform t.eq((fn_sale_days(a)->>'can_pick')::boolean, false, 'nhân viên không có ô chọn ngày');
    perform t.bu(a, n, 1, 'cash');
    o := t.bu(a, h, 1, 'cash', jsonb_build_object('placed_at', dem_h)); select * into x from orders where id = o;
    perform t.ok(not x.backdated and x.placed_at = dem_h, 'đơn hôm qua rớt mạng gửi lại: nhận, giữ giờ bán');
    perform t.throws(format('select t.bu(%L, %L, 1, ''cash'', ''{"placed_at":"%s"}'')', a, n - 2, dem_h - interval '1 day'), 'gửi lại quá 1 ngày', '%Nhân viên chỉ ghi%');
    perform t.login(ow);
    perform t.eq((fn_sale_days(a)->>'can_pick')::boolean, true, 'chủ chọn được'); perform t.eq(jsonb_array_length(fn_sale_days(a)->'days'), 7, 'bảy ngày');
    perform t.throws(format('select t.bu(%L, %L, 1, ''cash'')', a, n - 7), 'quá 7 ngày', '%7 ngày gần nhất%');
    perform t.throws(format('select t.bu(%L, %L, 1, ''cash'')', a, n + 1), 'ngày chưa tới', '%chưa tới%');
    perform t.throws(format('select t.bu(%L, %L, 1, ''cash'', ''{"paid_on":"%s"}'')', a, n - 2, h), 'trả tiền chỉ chọn hôm nay', '%chỉ chọn được là hôm nay%');
    perform t.throws(format('select t.bu(%L, %L, 1, ''cash'', ''{"paid_on":"%s"}'')', a, n, n), 'đơn hôm nay không có ngày trả', '%chỉ chọn được là hôm nay%');
    o := t.bu(a, n - 6, 1, 'cash'); select * into x from orders where id = o;
    perform t.ok(x.backdated and x.placed_at < ((n - 6 + time '00:10') at time zone 'Asia/Ho_Chi_Minh'), 'ghi bù: đứng đầu ngày bán');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Tiền mặt: ba cách, ngày bán đã kiểm két (đếm 60.000, bán 60.000)
  begin
    perform t.login(ow); perform t.bu(a, h, 4, 'cash'); update orders set created_at = now() - interval '3 hours'; d := t.dem(a, h, 60000); perform t.eq(t.net(d), 0, 'khớp');
    i := fn_backdate_timing(a, h, 30000); perform t.eq((i->>'after_net_vnd')::int, 0, 'xem trước Sau'); perform t.eq((i->>'before_net_vnd')::int, -30000, 'xem trước Trước');
    perform t.ok(fn_backdate_timing(a, n, 30000) is null, 'hôm nay chưa kiểm: không có xem trước');
    begin
      perform t.bu(a, h, 2, 'cash', '{"before_count":true}'); perform t.eq(t.net(d), (i->>'before_net_vnd')::int, 'Trước khi kiểm: đúng số xem trước'); perform t.eq(t.ket(a, h), 60000, 'Trước: két giữ số đếm');
      perform t.xong(); exception when sqlstate 'P0099' then null; end;
    begin
      perform t.bu(a, h, 2, 'cash'); perform t.eq(t.net(d), 0, 'Sau khi kiểm: kết quả giữ'); perform t.eq(t.ket(a, h), 90000, 'Sau: két thêm 30.000');
      perform t.xong(); exception when sqlstate 'P0099' then null; end;
    o := t.bu(a, h, 2, 'cash', jsonb_build_object('paid_on', n));
    perform t.eq(t.net(d), 0, 'Hôm nay: kết quả hôm qua giữ'); perform t.eq(t.ket(a, h), 60000, 'Hôm nay: két hôm qua giữ'); perform t.eq(t.ban(a, h), 60000, 'két hôm qua không cộng');
    perform t.eq(t.ban(a, n), 30000, 'két hôm nay cộng 30.000'); perform t.eq((_cash_live(a, n)->>'cash_old_vnd')::int, 30000, 'tách phần đơn ngày trước'); perform t.eq(_cash_expected(a, n), 30000, 'lẽ ra trong hộp hôm nay');
    perform t.eq((select sum(total_vnd)::int from orders where outlet_id = a and business_date = h and status = 'active'), 90000, 'doanh thu ở ngày bán');
    -- Kiểm két hôm nay gồm cả đơn cũ
    d0 := t.dem(a, n, 30000); perform t.eq(t.net(d0), 0, 'hôm nay đếm 30.000 là khớp'); perform t.eq((select cash_old_vnd from day_ends where id = d0), 30000, 'chụp phần đơn ngày trước');
    update orders set created_at = now() - interval '2 hours' where id = o; perform t.eq((_cash_after_count(a, n)->>'delta_vnd')::int, 0, 'không tính lại sau khi đếm');
    -- Sửa đơn: giữ ngày trả, phần đổi vào két hôm nay
    r := fn_edit_order(o, jsonb_build_object('lines', t.md(1), 'payment_method', 'cash'), 'Ghi nhầm'); o2 := (r->>'id')::uuid; select * into x from orders where id = o2;
    perform t.ok(x.paid_on = n and x.backdated and x.business_date = h, 'sửa đơn giữ ngày bán, ngày trả'); perform t.eq(t.ban(a, n), 15000, 'két hôm nay theo số mới');
    perform t.eq((_cash_after_count(a, n)->>'delta_vnd')::int, -15000, 'giảm 15.000 sau khi đếm hôm nay'); perform t.eq(t.ket(a, h), 60000, 'két hôm qua không đổi');
    perform t.eq((_cash_after_count(a, n)->'items'->0->>'sale_date')::date, h, 'dòng ghi rõ ngày bán');
    -- Sửa sang chuyển khoản, rồi tiền mặt lại: không giữ ngày trả cũ
    r := fn_edit_order(o2, jsonb_build_object('lines', t.md(1), 'payment_method', 'transfer'), 'Khách chuyển'); perform t.eq(t.ban(a, n), 0, 'chuyển khoản: két hôm nay hết');
    perform t.ok((select paid_on is null from orders where id = (r->>'id')::uuid), 'chuyển khoản: bỏ ngày trả');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Đánh dấu đơn cũ chưa trả
  begin
    perform t.login(ow); o := t.bu(a, h, 2, null); update orders set created_at = now() - interval '3 hours'; d := t.dem(a, h, 0);
    perform t.login(s);
    begin
      r := fn_set_order_info(o, 'cash', null, n); perform t.eq((r->>'paid_on')::date, n, 'nhân viên: khách trả hôm nay'); perform t.eq(t.ban(a, n), 30000, 'vào két hôm nay'); perform t.eq(t.ket(a, h), 0, 'két hôm qua giữ');
      perform t.ok((_cash_after_count(a, h)->'items') = '[]'::jsonb, 'hôm qua không có khoản sau khi đếm'); perform t.eq((_cash_after_count(a, h)->'unpaid_at_count'->>'n')::int, 1, 'lúc đếm đơn vẫn là chưa trả');
      perform t.eq((_cash_after_count(a, h)->'unpaid_now'->>'n')::int, 0, 'nay đã trả');
      perform t.ok(fn_cash_timing('order', o) is null, 'hôm nay chưa kiểm: không có nút trước, sau');
      d0 := t.dem(a, n, 30000); perform t.eq(t.net(d0), 0, 'kiểm két hôm nay khớp');
      perform t.xong(); exception when sqlstate 'P0099' then null; end;
    begin
      perform fn_set_order_info(p_order => o, p_payment => 'cash'); perform t.eq(t.ket(a, h), 30000, 'gọi kiểu cũ: vào két ngày bán, sau khi kiểm'); perform t.eq(t.net(d), 0, 'kết quả giữ');
      perform t.xong(); exception when sqlstate 'P0099' then null; end;
    perform t.throws(format('select fn_set_order_info(%L, ''cash'', null, null, true)', o), 'nhân viên không chọn được trước khi kiểm', '%hủ cơ sở%');
    perform t.eq((select payment_method from orders where id = o), null::text, 'bị chặn thì đơn không đổi');
    perform t.login(ow); perform fn_set_order_info(o, 'cash', null, null, true); perform t.eq(t.net(d), -30000, 'chủ: trước khi kiểm thì hôm qua thiếu 30.000');
    -- Bỏ đánh dấu, đánh dấu lại là hôm nay; két hôm nay đã đếm rồi
    perform fn_set_order_info(o, ''); perform t.eq(t.net(d), 0, 'bỏ đánh dấu: về như trước'); d0 := t.dem(a, n, 0); perform fn_set_order_info(o, 'cash', null, n);
    perform t.eq((_cash_after_count(a, n)->>'delta_vnd')::int, 30000, 'hôm nay đếm rồi: là khoản sau khi đếm'); perform t.eq((_cash_after_count(a, n)->'unpaid_at_count'->>'n')::int, 0, 'không kể đơn ngày khác');
    i := fn_cash_timing('order', o); perform t.eq((i->>'business_date')::date, n, 'nút trước, sau theo két hôm nay'); perform fn_mark_cash_timing(jsonb_build_object('kind', 'order', 'id', o, 'before_count', true, 'client_id', gen_random_uuid()));
    perform t.eq(t.net(d0), (i->>'before_net_vnd')::int, 'đổi theo két hôm nay'); perform t.eq(t.net(d), 0, 'hôm qua không đổi');
    -- Hủy đơn đã trả hôm nay
    perform fn_reverse_order(o, 'Khách trả hàng'); perform t.eq(t.ban(a, n), 0, 'hủy: két hôm nay hết'); perform t.eq(t.net(d), 0, 'hủy: hôm qua không đổi');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Đổi ngày đơn đã trả hôm nay
  begin
    perform t.login(ow); o := t.bu(a, h, 1, 'cash', jsonb_build_object('paid_on', n)); perform fn_move_orders(array[o], n - 2);
    select * into x from orders where outlet_id = a and status = 'active'; perform t.ok(x.business_date = n - 2 and x.paid_on = n and x.backdated, 'đổi ngày: giữ ngày trả'); perform t.eq(t.ban(a, n), 15000, 'két hôm nay giữ');
    perform fn_move_orders(array[x.id], n); perform t.ok((select paid_on is null from orders where outlet_id = a and status = 'active'), 'đổi về hôm nay: bỏ ngày trả'); perform t.eq(t.ban(a, n), 15000, 'vẫn 15.000');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Chuyển khoản ghi bù: tính vào quỹ ở ngày bán
  begin
    perform t.login(ow); o := t.bu(a, h, 1, 'transfer'); perform t.eq((select (transfer_at at time zone 'Asia/Ho_Chi_Minh')::date from orders where id = o), h, 'giờ vào tài khoản là ngày bán');
    r := fn_edit_order(o, jsonb_build_object('lines', t.md(2), 'payment_method', 'transfer'), 'Ghi nhầm'); perform t.eq((select (transfer_at at time zone 'Asia/Ho_Chi_Minh')::date from orders where id = (r->>'id')::uuid), h, 'sửa vẫn giữ');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Kho: hôm nay cân rồi, ghi bù cho hôm qua (hôm qua không cân)
  begin
    perform t.login(ad); k := fn_create_outlet('Bếp thử 0219', 'KITCHEN'); perform t.logout();
    select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, n)
      join ingredients g on g.id = ri.ingredient_id and g.grp = 'main' and g.unit = 'g' where om.outlet_id = a and om.enabled order by om.sort_order, g.code limit 1;
    update ingredients set cooked_at_kitchen = (id = raw) where org_id = org; update ingredients set cook_ratio = 2, weigh_states = array['goc', 'san', 'dong'] where id = raw;
    update ingredients set day_end_weigh = (id = raw) where org_id = org; update outlets set sells_cooked = true, kitchen_id = k where id = a;
    cooked := _cooked_item(raw); select code into c from ingredients where id = cooked;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at) values (a, cooked, need * 20, 'transfer_in', 'stock_transfers', gen_random_uuid(), n - 3, now() - interval '3 days');
    perform t.login(ow); w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', need * 17))));
    d := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w, 'weighed_at', now()))->>'id')::uuid;
    perform t.eq(t.stock(a, c), need * 17, 'cân còn 17 ly'); perform t.eq((select diff_qty from day_end_weighs where day_end_id = d and ingredient_id = raw), round(need * -3 / 2, 1), 'thiếu 3 ly chưa rõ');
    o := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', h, 'payment_method', 'transfer', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 3))))->>'id')::uuid;
    perform t.eq(t.stock(a, c), need * 17, 'ghi bù 3 ly hôm qua: tồn giữ đúng số cân'); perform t.eq((select diff_qty from day_end_weighs where day_end_id = d and ingredient_id = raw), 0::numeric, 'phần thiếu được giải thích');
    o2 := (fn_edit_order(o, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2)), 'payment_method', 'transfer'), 'Ghi nhầm')->>'id')::uuid;
    perform t.eq(t.stock(a, c), need * 17, 'sửa còn 2 ly: tồn giữ'); perform t.eq((select diff_qty from day_end_weighs where day_end_id = d and ingredient_id = raw), round(need * -1 / 2, 1), 'còn thiếu 1 ly');
    perform fn_reverse_order(o2, 'Ghi nhầm'); perform t.eq(t.stock(a, c), need * 17, 'hủy: tồn giữ'); perform t.eq((select diff_qty from day_end_weighs where day_end_id = d and ingredient_id = raw), round(need * -3 / 2, 1), 'hủy: lại thiếu 3 ly'); perform t.lui();
    -- Đơn hôm nay sau giờ đong đổi sang hôm qua: đơn cũ trả lại, đơn mới nằm trong lần cân
    o := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'placed_at', now() + interval '1 minute', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))))->>'id')::uuid; perform t.eq(t.stock(a, c), need * 16, 'bán sau giờ đong: trừ 1 ly');
    perform fn_move_orders(array[o], h); perform t.eq(t.stock(a, c), need * 17, 'đổi về hôm qua: tồn về đúng số cân');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Kho: vật tư đã Kiểm kho sau ngày bán
  begin
    perform t.login(ow); select id into card from ingredients where org_id = org and code = 'card_moi'; perform t.lui();
    c1 := (fn_post_count(jsonb_build_object('outlet_id', a, 'mode', 'count', 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', card, 'qty_actual', 100))))->>'id')::uuid;
    perform t.bu(a, h, 5, 'transfer'); perform t.eq(t.stock(a, 'card_moi'), 100::numeric, 'ghi bù trước lần kiểm kho: tồn giữ số đếm');
    perform t.eq((select qty_actual - qty_book from stock_count_lines where stock_count_id = c1 and ingredient_id = card), 105::numeric, 'chênh của lần kiểm tính lại');
    update stock_counts set counted_at = now() - interval '1 hour' where id = c1; perform t.bu(a, n, 5, 'transfer'); perform t.eq(t.stock(a, 'card_moi'), 95::numeric, 'đơn hôm nay vẫn trừ như thường');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;
end $$;
rollback;
