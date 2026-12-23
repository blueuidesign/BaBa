-- Báo cáo cho chủ (0108): đối chiếu kho có tiền của phần lệch, nhân viên không xem được; Cần xử lý gom két lệch, nguyên liệu vượt mức,
-- bán khi sổ hết, chấm vào trễ; Hạn dùng báo chi nhánh phải trả đồ nấu về bếp
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  k uuid; raw uuid; cooked uuid; r jsonb; x jsonb; de uuid; titles text;
begin
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp kiểm thử báo cáo', 'KITCHEN');
  perform t.logout();
  insert into memberships (user_id, outlet_id, role, status) values (st, k, 'staff', 'active');
  select ri.ingredient_id into raw
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  update outlets set sells_cooked = (id = a), kitchen_id = case when id = a then k end where org_id = (f->>'org')::uuid and model <> 'KITCHEN';
  insert into ingredient_std_costs (org_id, ingredient_id, cost_per_unit, valid_from) values ((f->>'org')::uuid, raw, 140, vn_today() - 30)
    on conflict (org_id, ingredient_id, valid_from) do update set cost_per_unit = 140;
  cooked := _cooked_item(raw);
  -- 0195: tự trả về bếp mặc định tắt; bật cờ để kiểm phần phiếu trả
  update org_kitchen_settings set auto_return_expired = true where org_id = (f->>'org')::uuid;

  perform t.login(st);
  -- Chấm vào trễ (giờ máy chủ thật; ghi thẳng giờ 07:00 để không phụ thuộc lúc chạy kiểm thử)
  insert into attendance_events (outlet_id, user_id, business_date, kind, at) values (a, st, vn_today(), 'in', (vn_today() + time '07:00') at time zone 'Asia/Ho_Chi_Minh');
  -- Bếp giao 300 g nấu 2 ngày trước, chi nhánh nhận; bán khi sổ hết một lần
  r := fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', 300, 'cooked_on', vn_today() - 2))));
  perform fn_receive_transfer(jsonb_build_object('transfer_id', r->>'id'));
  perform t.eq(jsonb_array_length(fn_expiry_board()->'due'), 0, 'nhân viên không thấy bảng hạn dùng của chủ');
  perform fn_log_stock_out_sale(jsonb_build_object('outlet_id', a, 'kind', 'out_of_stock', 'ingredient_id', cooked, 'reason', 'Trong hộp vẫn còn'));
  perform t.throws(format($q$select fn_stock_check('%s', vn_today(), vn_today())$q$, a), 'nhân viên không xem đối chiếu kho', 'Chỉ chủ');

  perform t.login(ow);
  x := fn_expiry_board();
  perform t.eq((x->'due'->0->>'outlet_id')::uuid, a, 'hạn dùng: chi nhánh hôm nay phải trả đồ nấu về bếp');
  perform t.eq((x->'due'->0->>'grams')::numeric, 300::numeric, 'hạn dùng: theo sổ còn 300 g');

  -- Ghi cuối ngày: cân còn 200 g (lệch −100 g, vượt mức), két thiếu 20.000
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', 0, 'transfer_counted_vnd', 0,
         'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'gross', 200, 'tare', 0, 'reason', 'Đổ, rơi'))));
  de := (r->>'id')::uuid;
  update day_ends set expected_cash_vnd = 20000 where id = de; -- giả lập đã bán 20.000 tiền mặt mà két đếm 0
  -- 0162: lệch tính lại từ dữ liệu mới nhất, nên giả lập ở dữ liệu gốc: két đầu ca 20.000 mà két đếm 0
  insert into cash_opens (outlet_id, business_date, amount_vnd) values (a, vn_today(), 20000);

  x := fn_stock_check(a, vn_today(), vn_today());
  perform t.eq(jsonb_array_length(x->'rows'), 1, 'đối chiếu ngày có một dòng cân');
  perform t.eq((x->'rows'->0->>'diff')::numeric, -100::numeric, 'lệch −100 g');
  perform t.eq((x->'rows'->0->>'money')::numeric, -14000::numeric, 'tiền lệch = 100 g × 140 đ giá hàng gốc');
  perform t.ok((x->'rows'->0->>'over')::boolean, 'dòng vượt mức');
  perform t.eq(jsonb_array_length(x->'returns'), 1, 'đi kèm: phiếu trả về bếp lập lúc cuối ngày');

  x := fn_attention();
  select string_agg(e->>'kind' || ':' || (e->>'title'), ' | ' order by e->>'title') into titles from jsonb_array_elements(x->'items') e;
  perform t.ok(titles like '%tien:%két thiếu 20.000%', 'cần xử lý: két thiếu');
  perform t.ok(titles like '%kho:%thiếu 100 g%', 'cần xử lý: nguyên liệu lệch vượt mức');
  perform t.ok(titles like '%khi sổ báo hết%', 'cần xử lý: bán khi sổ hết');
  perform t.ok(titles like '%cong:%chấm vào trễ 07:00%', 'cần xử lý: chấm vào trễ');
  perform t.ok(titles like '%phiếu trả về TV-%chờ nhận%', 'cần xử lý: phiếu trả về chờ bếp nhận');
  perform t.eq((x->'items'->0->>'level')::int, 3, 'việc nặng nhất đứng đầu');

  perform t.login((f->>'other')::uuid);
  perform t.eq(jsonb_array_length(fn_attention()->'items'), 0, 'người không quản lý cơ sở nào không thấy việc của ai');
  perform t.logout();
end $$;
rollback;
