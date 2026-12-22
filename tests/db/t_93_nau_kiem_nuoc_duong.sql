-- 0193: nấu nước đường: kế hoạch → Đã nấu → kiểm còn dư, nguyên liệu còn lại; lần đầu lấy mốc; lệch trên mức không chặn, vào Cần xử lý và Hao hụt; hoàn tác; Ghi cuối ngày bỏ 4 loại
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; org uuid := (f->>'org')::uuid;
  md uuid := t.product('md'); sy uuid; tn uuid; nh uuid; s jsonb; h jsonb; k uuid; k2 uuid; k3 uuid; ob uuid; ob2 uuid; r jsonb; v numeric; w0 numeric; cid uuid := gen_random_uuid(); kit uuid;
begin
  update org_kitchen_settings set diff_pct = 10, diff_min_g = 3 where org_id = org;
  select id into sy from ingredients where org_id = org and code = 'syrup';
  select id into tn from ingredients where org_id = org and code = 'thot_not';
  select id into nh from ingredients where org_id = org and code = 'nhai';

  -- Ghi cuối ngày không còn cân 4 loại này
  update outlets set sells_cooked = true, weigh_enabled = true where id = a;
  perform t.ok(exists (select 1 from _weigh_items(a, vn_today())), 'bước cân vẫn còn nguyên liệu khác');
  perform t.ok(not exists (select 1 from _weigh_items(a, vn_today()) i join ingredients g on g.id = i.ingredient_id where g.code in ('syrup', 'thot_not', 'nhai', 'muoi_hong')), 'bước cân bỏ syrup, thốt nốt, hoa nhài, muối hồng');

  -- Kế hoạch: không đụng kho; mỗi cơ sở một kế hoạch, lưu lại là sửa số ml; người ngoài không được
  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_save_syrup_plan('{"outlet_id":"%s","ml":1250}')$q$, a), 'người ngoài không lên kế hoạch', 'quyền');
  perform t.throws(format($q$select fn_syrup_state('%s')$q$, a), 'người ngoài không xem', 'quyền');
  perform t.login(st);
  perform t.throws(format($q$select fn_save_syrup_plan('{"outlet_id":"%s","ml":0}')$q$, a), 'ml phải lớn hơn 0', 'lớn hơn 0');
  k := (fn_save_syrup_plan(jsonb_build_object('outlet_id', a, 'ml', 1000, 'client_id', cid))->>'id')::uuid;
  perform t.eq((fn_save_syrup_plan(jsonb_build_object('outlet_id', a, 'ml', 1250))->>'id')::uuid, k, 'lưu lại thì sửa kế hoạch đang chạy');
  s := fn_syrup_state(a);
  perform t.eq((s->'plan'->>'ml')::numeric, 1250::numeric, 'kế hoạch 1.250 ml');
  perform t.ok(s->'last' = 'null'::jsonb or s->>'last' is null, 'chưa có lần kiểm nào');
  perform t.eq(t.stock(a, 'syrup'), 0::numeric, 'lên kế hoạch không đụng kho');

  -- Bỏ kế hoạch rồi lên lại
  perform fn_cancel_syrup_plan(jsonb_build_object('id', k));
  perform t.throws(format($q$select fn_finish_syrup_cook('{"id":"%s","left_ml":0,"cooked_ml":1250}')$q$, k), 'kế hoạch đã bỏ thì không ghi', 'đã bỏ');
  k := (fn_save_syrup_plan(jsonb_build_object('outlet_id', a, 'ml', 1250, 'client_id', gen_random_uuid()))->>'id')::uuid;

  -- Lần đầu: chỉ lấy mốc, sổ chỉnh về số kiểm
  perform t.throws(format($q$select fn_finish_syrup_cook('{"id":"%s","cooked_ml":1250}')$q$, k), 'thiếu số còn dư', 'còn dư');
  perform t.throws(format($q$select fn_finish_syrup_cook('{"id":"%s","left_ml":100,"cooked_ml":1250}')$q$, k), 'thiếu số cân nguyên liệu', 'Chưa cân');
  select coalesce(sum(vnd), 0) into w0 from _diff_rows(vn_today(), vn_today()) where outlet_id = a;
  r := fn_finish_syrup_cook(jsonb_build_object('id', k, 'left_ml', 100, 'cooked_ml', 1250, 'items', jsonb_build_array(
        jsonb_build_object('ingredient_id', tn, 'net', 2400), jsonb_build_object('ingredient_id', nh, 'net', 50))));
  perform t.eq((r->>'over')::int, 0, 'lần đầu không báo lệch');
  perform t.eq(t.stock(a, 'syrup'), 1350::numeric, 'syrup = 100 còn dư + 1.250 nấu được');
  perform t.eq(t.stock(a, 'thot_not'), 2400::numeric, 'thốt nốt về số cân');
  perform t.eq(t.stock(a, 'nhai'), 50::numeric, 'hoa nhài về số cân');
  perform t.eq((select count(*) from syrup_cook_checks where cook_id = k and baseline), 3::bigint, 'ba dòng lấy mốc');
  perform t.eq((select coalesce(sum(vnd), 0) from _diff_rows(vn_today(), vn_today()) where outlet_id = a), w0, 'lấy mốc không vào Hao hụt');
  perform t.eq((fn_finish_syrup_cook(jsonb_build_object('id', k, 'left_ml', 1, 'cooked_ml', 1))->>'duplicate')::boolean, true, 'gửi lại không ghi lần nữa');

  -- Bán 10 chai rồi nấu lần hai: còn dư thiếu quá 10% lượng đã bán
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 10))));
  v := 1350 - t.stock(a, 'syrup');
  perform t.ok(v > 0, 'bán có trừ syrup');
  s := fn_syrup_state(a);
  perform t.eq((s->'syrup'->>'used')::numeric, v, 'đã dùng = syrup trừ theo đơn');
  perform t.eq((s->'syrup'->>'sold')::numeric, v, 'phần bán');
  perform t.eq((s->'last'->>'after_ml')::numeric, 1350::numeric, 'mốc = sau lần nấu trước');
  k2 := (fn_save_syrup_plan(jsonb_build_object('outlet_id', a, 'ml', 1250, 'client_id', gen_random_uuid()))->>'id')::uuid;
  r := fn_finish_syrup_cook(jsonb_build_object('id', k2, 'left_ml', 1350 - v - ceil(v * 0.2), 'cooked_ml', 1250, 'note', 'rót tay', 'items', jsonb_build_array(
        jsonb_build_object('ingredient_id', tn, 'net', 1600 - 60), jsonb_build_object('ingredient_id', nh, 'net', 44))));
  ob2 := (r->>'batch_id')::uuid;
  perform t.eq((r->>'over')::int, 1, 'chỉ nước đường vượt mức; thốt nốt thiếu 60 g trên 800 g (7,5%), nhài thiếu 1 g (dưới 3 g) thì không');
  perform t.eq((select diff_qty from syrup_cook_checks where cook_id = k2 and is_syrup), -ceil(v * 0.2), 'lệch nước đường');
  perform t.eq((select used_qty from syrup_cook_checks where cook_id = k2 and ingredient_id = tn), 800::numeric, 'thốt nốt đã dùng theo công thức');
  perform t.eq((select expected_qty from syrup_cook_checks where cook_id = k2 and ingredient_id = tn), 1600::numeric, 'thốt nốt lẽ ra còn = 2.400 − 800');
  perform t.eq(t.stock(a, 'syrup'), 1350 - v - ceil(v * 0.2) + 1250, 'sổ syrup về số kiểm + mẻ mới');
  perform t.eq(t.stock(a, 'thot_not'), 1540::numeric, 'sổ thốt nốt về số cân');
  perform t.ok((select sum(vnd) from _diff_rows(vn_today(), vn_today()) where outlet_id = a and kind = 'syrup') > 0, 'phần thiếu vào Hao hụt');

  -- Cần xử lý
  perform t.login(ow);
  h := fn_attention(vn_today());
  perform t.eq((select count(*) from jsonb_array_elements(h->'items') x where x->>'link' like '/nuoc-duong/lich-su%'), 1::bigint, 'Cần xử lý có một việc');
  perform t.ok((select x->>'title' like '%nước đường thiếu % ml khi nấu' and x->>'sub' like '%rót tay%' from jsonb_array_elements(h->'items') x where x->>'link' like '/nuoc-duong/lich-su%'), 'việc ghi rõ nước đường thiếu bao nhiêu, kèm ghi chú');
  perform t.ok((select jsonb_agg(x->>'kind') from jsonb_array_elements(fn_shrinkage(vn_today(), vn_today(), a)->'diff_kinds') x) ? 'syrup', 'màn Hao hụt có loại syrup');

  -- Lịch sử
  perform t.login(st);
  h := fn_syrup_history(a, vn_today(), vn_today());
  perform t.eq(jsonb_array_length(h->'cooks'), 2, 'lịch sử có hai lần nấu');
  perform t.eq((h->>'out_ml')::numeric, v, 'đã bán theo công thức trong kỳ');

  -- Hoàn tác từ lần mới nhất; đủ cả phần chỉnh sổ
  ob := (select batch_id from syrup_cooks where id = k);
  perform t.throws(format($q$select fn_reverse_syrup('{"id":"%s","reason":"nhầm"}')$q$, ob), 'phải hoàn tác lần mới nhất trước', 'mới nhất');
  perform fn_reverse_syrup(jsonb_build_object('id', ob2, 'reason', 'ghi nhầm'));
  perform t.eq(t.stock(a, 'syrup'), 1350 - v, 'hoàn tác: syrup về trước khi nấu lần hai');
  perform t.eq(t.stock(a, 'thot_not'), 2400::numeric, 'hoàn tác: thốt nốt về trước');
  perform t.eq((fn_syrup_state(a)->'syrup'->>'used')::numeric, v, 'hoàn tác: lượng đã dùng tính lại từ lần trước');
  perform t.eq((select (x->>'used')::numeric from jsonb_array_elements(fn_syrup_state(a)->'items') x where (x->>'ingredient_id')::uuid = tn), 0::numeric, 'hoàn tác: thốt nốt chưa dùng thêm');
  perform t.login(ow);
  perform t.eq((select count(*) from jsonb_array_elements(fn_attention(vn_today())->'items') x where x->>'link' like '/nuoc-duong/lich-su%'), 0::bigint, 'hoàn tác thì hết việc ở Cần xử lý');

  -- Sổ không đủ cho mẻ (chưa ghi hàng vào): không coi là thừa, vẫn chỉnh sổ
  perform t.login(st);
  k3 := (fn_save_syrup_plan(jsonb_build_object('outlet_id', a, 'ml', 5000, 'client_id', gen_random_uuid()))->>'id')::uuid;
  r := fn_finish_syrup_cook(jsonb_build_object('id', k3, 'left_ml', 1350 - v, 'cooked_ml', 5000, 'items', jsonb_build_array(
        jsonb_build_object('ingredient_id', tn, 'net', 500), jsonb_build_object('ingredient_id', nh, 'net', 30))));
  perform t.eq((r->>'over')::int, 0, 'chưa ghi hàng vào thì không báo lệch');
  perform t.ok((select no_stock from syrup_cook_checks where cook_id = k3 and ingredient_id = tn), 'đánh dấu sổ chưa ghi hàng vào');
  perform t.eq(t.stock(a, 'thot_not'), 500::numeric, 'sổ về số cân');
  perform t.eq((select count(*) from _diff_rows(vn_today(), vn_today()) where outlet_id = a and kind = 'syrup'), 0::bigint, 'không vào Hao hụt');
  perform t.logout();

  -- Bếp: lượng đã dùng là phần giao cho chi nhánh
  perform t.login((f->>'admin')::uuid);
  kit := fn_create_outlet('Bếp kiểm thử nấu đường', 'KITCHEN');
  k := (fn_save_syrup_plan(jsonb_build_object('outlet_id', kit, 'ml', 5000))->>'id')::uuid;
  perform fn_finish_syrup_cook(jsonb_build_object('id', k, 'left_ml', 0, 'cooked_ml', 5000, 'items', jsonb_build_array(
        jsonb_build_object('ingredient_id', tn, 'net', 9000), jsonb_build_object('ingredient_id', nh, 'net', 90))));
  perform fn_send_transfer(jsonb_build_object('from_outlet', kit, 'to_outlet', a, 'kind', 'deliver', 'client_id', gen_random_uuid(),
        'lines', jsonb_build_array(jsonb_build_object('ingredient_id', sy, 'qty', 4000))));
  s := fn_syrup_state(kit);
  perform t.eq((s->>'kitchen')::boolean, true, 'bếp');
  perform t.eq((s->'syrup'->>'sent')::numeric, 4000::numeric, 'đã giao chi nhánh 4.000 ml');
  perform t.eq((s->'syrup'->>'book')::numeric, 1000::numeric, 'lẽ ra còn 1.000 ml');
end $$;
rollback;
