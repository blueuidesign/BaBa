-- Cân nguyên liệu lúc ghi cuối ngày (0099, làm lại ở 0181 theo tổng quy gốc): liệt kê mọi nguyên liệu, bắt buộc cân loại có sổ,
-- lẽ ra còn đã trừ chai tồn, nhiều trạng thái cộng về gam gốc, vượt mức lấy lý do mặc định, sổ từng trạng thái chỉnh theo số cân, hoàn tác chỉnh ngược
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  prod uuid; raw uuid; need numeric; cooked uuid; ratio numeric; r jsonb; x jsonb; de uuid; bal numeric; n int; lines jsonb; w jsonb; it jsonb;
begin
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = (f->>'org')::uuid;
  update ingredients set cook_ratio = 2, weigh_states = array['goc', 'ngam', 'san', 'dong'] where id = raw;
  ratio := 2;
  update outlets set sells_cooked = true where id = a;
  -- bài này chỉ kiểm một nguyên liệu: tạm ngừng syrup (t_60 kiểm syrup) và mọi món khác ở cơ sở A
  update ingredients set status = 'retired' where code = 'syrup';
  update outlet_menu set enabled = (product_id = prod) where outlet_id = a;
  insert into memberships (user_id, outlet_id, role, status) values (st, b, 'staff', 'active');
  lines := jsonb_build_array(jsonb_build_object('product_id', prod, 'left_qty', 1, 'waste_qty', 0));

  perform t.login(st);
  -- D1 (Tùng 17/12 10:03): liệt kê mọi nguyên liệu; chưa có sổ thì không bắt cân
  perform t.ok(jsonb_array_length(fn_day_end_weigh_items(a)) > 1, 'liệt kê mọi nguyên liệu gốc');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_day_end_weigh_items(a)) e where (e->>'required')::boolean), 'chưa có sổ: không bắt cân loại nào');
  it := (select e from jsonb_array_elements(fn_day_end_weigh_items(a)) e where (e->>'ingredient_id')::uuid = raw);
  perform t.eq(it->'states', '["goc", "ngam", "san", "dong"]'::jsonb, 'trả các trạng thái được cân của nguyên liệu');
  perform t.ok(it->>'expected_qty' is null, 'danh sách cân không lộ số trên sổ');

  -- Nhận 10 ly sẵn dùng, bán 2 ly, còn 1 chai tồn → sổ còn 8 ly, lẽ ra còn trong hộp 7 ly = 7 × need ÷ 2 gam gốc
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 2))));
  select id into cooked from ingredients where cooked_of = raw;
  r := fn_send_transfer(jsonb_build_object('from_outlet', b, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'qty', need * 10))));
  perform fn_receive_transfer(jsonb_build_object('transfer_id', r->>'id'));
  perform t.ok((select (e->>'required')::boolean from jsonb_array_elements(fn_day_end_weigh_items(a)) e where (e->>'ingredient_id')::uuid = raw), 'có sổ: bắt buộc cân');
  -- 0149, 0172: công tắc chung và công tắc từng cơ sở vẫn ẩn được bước cân
  update org_kitchen_settings set weigh_enabled = false;
  perform t.eq(jsonb_array_length(fn_day_end_weigh_items(a)), 0, 'tạm ẩn bước cân: danh sách cân rỗng');
  update org_kitchen_settings set weigh_enabled = true;
  update outlets set weigh_enabled = false where id = a;
  perform t.eq(jsonb_array_length(fn_day_end_weigh_items(a)), 0, 'ẩn bước cân ở cơ sở này: danh sách cân rỗng');
  update outlets set weigh_enabled = true where id = a;

  perform t.throws(format($q$select fn_day_end_weigh_check('{"outlet_id":"%s","lines":[],"weighs":[]}')$q$, a), 'chưa cân đủ thì chưa xem đối chiếu', 'chưa cân');
  -- Một hộp sẵn dùng: 7 ly + hộp 110 g
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'tare', 110, 'n', 1, 'gross', need * 7 + 110))));
  x := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', lines, 'weighs', w))->0;
  perform t.eq((x->>'expected_qty')::numeric, round(need * 7 / ratio, 1), 'lẽ ra còn quy gốc = sổ trừ phần nằm trong chai tồn, chia tỷ lệ');
  perform t.eq((x->>'net_qty')::numeric, round(need * 7 / ratio, 1), 'cân sẵn dùng quy về gam gốc');
  perform t.eq((x->>'diff_qty')::numeric, 0::numeric, 'cân đúng thì lệch 0');
  -- Nhiều trạng thái, phần theo ly: 10 g gốc + 1 ly tươi + phần còn lại sẵn dùng (2 hộp 50 g) → tổng quy gốc vẫn khớp
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(
          jsonb_build_object('state', 'goc', 'tare', 0, 'n', 1, 'gross', 10),
          jsonb_build_object('state', 'san', 'tare', 50, 'n', 2, 'gross', need * 6 - 20 + 100))),
        jsonb_build_object('product_id', prod, 'fresh', 1, 'frozen', 0));
  x := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', lines, 'weighs', w))->0;
  perform t.eq((x->>'diff_qty')::numeric, 0::numeric, 'gốc + sẵn dùng + theo ly cộng về gam gốc, khớp');
  perform t.ok(jsonb_array_length(x->'parts') = 2, 'đối chiếu trả phần theo từng trạng thái (gốc, sẵn dùng); 0206: ly có sổ riêng');
  perform t.throws(format($q$select fn_day_end_weigh_check(%L)$q$, jsonb_build_object('outlet_id', a, 'lines', lines, 'weighs',
    jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'tare', 110, 'n', 2, 'gross', 100)))))::text),
    'tổng cân nhẹ hơn bì thì báo lỗi', 'nhẹ hơn');

  -- Lưu: lệch vượt mức không chọn lý do thì lấy lý do mặc định; sổ gốc và sổ đã nấu chỉnh về đúng số cân từng trạng thái
  w := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(
          jsonb_build_object('state', 'goc', 'tare', 0, 'n', 1, 'gross', 10),
          jsonb_build_object('state', 'san', 'tare', 0, 'n', 1, 'gross', need * 7 - 20 - 80))));
  update org_kitchen_settings set weigh_default_reason = null;
  perform t.throws(format($q$select fn_post_day_end(%L)$q$, jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', lines, 'weighs', w)::text),
    'tắt lý do mặc định: vượt mức phải có lý do', 'vượt mức');
  update org_kitchen_settings set weigh_default_reason = 'Do app và đang thử nghiệm';
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', lines, 'weighs', w));
  de := (r->>'id')::uuid;
  perform t.ok((select over and basis = 'raw' and diff_qty = -40 and reason = 'Do app và đang thử nghiệm' from day_end_weighs where day_end_id = de and ingredient_id = raw),
    'một dòng tổng quy gốc, lệch −40 g gốc, lý do mặc định');
  select count(*) into n from day_end_weigh_parts where day_end_id = de and ingredient_id = raw;
  perform t.eq(n, 2, 'lưu từng phần cân');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = raw;
  perform t.eq(bal, 10::numeric, 'sổ gốc = số cân gốc');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = cooked;
  perform t.eq(bal, need * 7 - 100 + need, 'sổ đã nấu = số cân sẵn dùng + phần trong chai tồn');
  select count(*) into n from notifications where outlet_id = a and dedupe_key = 'weigh-over-' || de;
  perform t.eq(n, 1, 'chủ được báo khi có dòng lệch vượt mức');
  perform t.ok(jsonb_array_length(fn_day_end_weigh_detail(de)) = 1, 'chi tiết phần cân đọc được');

  -- Chủ hoàn tác bản ghi: sổ về như trước khi cân
  perform t.login(ow);
  perform fn_reverse_day_end(de);
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = cooked;
  perform t.eq(bal, need * 8, 'hoàn tác: phần chỉnh sổ được đảo lại');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = raw;
  perform t.eq(bal, 0::numeric, 'hoàn tác: sổ gốc về 0');

  -- App cũ gửi số cân theo mặt hàng đã nấu vẫn được hiểu là sẵn dùng
  x := fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', lines, 'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', cooked, 'gross', need * 7 + 110, 'tare', 110))))->0;
  perform t.eq((x->>'diff_qty')::numeric, 0::numeric, 'app cũ: số cân đã nấu quy về gam gốc như sẵn dùng');
  perform t.logout();
end $$;
rollback;
