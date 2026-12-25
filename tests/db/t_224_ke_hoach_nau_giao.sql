-- 0224: gốc → ngâm → nấu → cân → chia ly → phiếu giao đối chiếu kho; tắt cờ thì các hàm mới không ghi gì
begin;
do $$
declare
  f jsonb := t.fixture(); k uuid; a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; ad uuid := (f->>'admin')::uuid; ow uuid := (f->>'owner')::uuid; d0 date := vn_today();
  dd uuid; bi uuid; md uuid := t.product('tp_md'); s1 uuid; c1 uuid; w jsonb; tr jsonb; pid uuid; cl uuid := gen_random_uuid(); src jsonb;
begin
  select id into dd from ingredients where code = 'dau_do' and org_id = (f->>'org')::uuid; select id into bi from ingredients where code = 'bi_do' and org_id = (f->>'org')::uuid;
  perform t.login(ad);
  k := fn_create_outlet('Bếp kiểm thử', 'KITCHEN');
  perform t.logout();
  update outlets set kitchen_id = k, sells_cooked = true where id in (a, b);
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (k, dd, 1000, 'purchase', 'test', gen_random_uuid(), d0), (k, bi, 1000, 'purchase', 'test', gen_random_uuid(), d0);

  perform t.login(ad);
  perform t.throws(format('select fn_flow_soak(%L)', jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'qty', 100, 'client_id', gen_random_uuid())), 'chưa bật thì không ghi được ngâm');
  perform t.eq((fn_flow(k)->>'on')::boolean, false, 'chưa bật');
  perform t.login(ow);
  perform t.throws(format('select fn_set_cook_flow(%L)', jsonb_build_object('kitchen_id', k, 'on', true)), 'chủ cơ sở không bật được, chỉ admin');
  perform t.login(ad);
  perform fn_set_cook_flow(jsonb_build_object('kitchen_id', k, 'on', true));
  perform t.ok(fn_flow_on(a), 'chi nhánh theo cờ của bếp');

  -- chưa cài gì thì chi nhánh tự nấu; đặt nhận từ bếp có hiệu lực ngay hôm nay
  src := jsonb_build_object(dd::text, 'kitchen', bi::text, 'kitchen');
  perform t.eq(public._ing_source(a, dd, d0), 'self', 'mặc định tự nấu');
  perform fn_save_ingredient_sources(jsonb_build_object('kitchen_id', k, 'outlet_id', a, 'sources', src));
  perform t.eq(public._ing_source(a, dd, d0), 'kitchen', 'đổi có hiệu lực từ hôm nay');
  perform t.eq(public._ing_source(a, dd, d0 - 1), 'self', 'ngày trước giữ cài đặt cũ');

  -- ngâm, nấu, cân: kho theo số cân được, không theo tỷ lệ
  s1 := (fn_flow_soak(jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'qty', 375, 'client_id', cl))->>'id')::uuid;
  perform t.eq((fn_flow_soak(jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'qty', 375, 'client_id', cl))->>'id')::uuid, s1, 'gửi lại không ghi hai lần');
  perform t.eq(public._item_bal(k, dd), 625::numeric, 'gốc trừ 375');
  c1 := (fn_flow_cook(jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'qty', 375, 'client_id', gen_random_uuid()))->>'id')::uuid;
  perform t.throws(format('select fn_flow_cook(%L)', jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'qty', 1, 'client_id', gen_random_uuid())), 'hết phần đã ngâm thì không mang đi nấu được');
  perform fn_flow_weigh(jsonb_build_object('batch_id', c1, 'cooked_qty', 611, 'client_id', gen_random_uuid()));
  perform t.eq(public._item_bal(k, public._cooked_item(dd)), 611::numeric, 'sẵn dùng đúng số cân');

  -- kế hoạch cho ngày mai
  pid := (fn_flow_lock_plan(jsonb_build_object('outlet_id', k, 'for_date', d0 + 1, 'days', 2, 'client_id', gen_random_uuid(), 'expected_plan', null, 'extra', '[]'::jsonb, 'pack', '[]'::jsonb, 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', md, 'cups', 10, 'form', 'cup'))))->>'id')::uuid;
  perform t.ok(pid is not null, 'chốt kế hoạch');
  perform t.throws(format('select fn_flow_lock_plan(%L)', jsonb_build_object('outlet_id', k, 'for_date', d0 + 1, 'days', 2, 'client_id', gen_random_uuid(), 'expected_plan', null, 'extra', '[]'::jsonb, 'pack', '[]'::jsonb, 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', md, 'cups', 4, 'form', 'cup')))), 'máy chưa thấy bản đã chốt thì không ghi đè');

  -- chia ly rồi giao: không giao quá kho
  perform fn_flow_split(jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'cups', 10))));
  perform t.eq(public._item_bal(k, public._cooked_item(dd)), 11::numeric, 'chia 10 ly trừ 600 g');
  perform t.throws(format('select fn_send_transfers(%L)', jsonb_build_object('from_outlet', k, 'transfers', jsonb_build_array(jsonb_build_object('to_outlet', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'state', 'fresh', 'qty', 6))), jsonb_build_object('to_outlet', b, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'state', 'fresh', 'qty', 5)))))), 'hai phiếu cộng lại quá kho thì không phiếu nào được gửi');
  perform t.eq((select count(*) from stock_transfers where from_outlet = k)::int, 0, 'không còn phiếu dở');
  tr := fn_send_transfers(jsonb_build_object('from_outlet', k, 'transfers', jsonb_build_array(jsonb_build_object('to_outlet', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'state', 'fresh', 'qty', 6))), jsonb_build_object('to_outlet', b, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'state', 'fresh', 'qty', 4))))));
  perform t.eq(jsonb_array_length(tr->'transfers'), 2, 'gửi hai phiếu một lượt');

  -- còn nồi chưa cân thì kiểm kho phải chọn
  c1 := (fn_flow_cook(jsonb_build_object('outlet_id', k, 'ingredient_id', bi, 'qty', 500, 'client_id', gen_random_uuid()))->>'id')::uuid;
  w := jsonb_build_object('outlet_id', k, 'reason', 'Khớp sổ', 'lines', '[]'::jsonb, 'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', bi, 'lines', jsonb_build_array(jsonb_build_object('state', 'goc', 'tare', 0, 'n', 1, 'gross', 500)))));
  perform t.throws(format('select fn_post_count(%L)', w || jsonb_build_object('client_id', gen_random_uuid())), 'còn nồi bí chưa cân');
  perform fn_post_count(w || jsonb_build_object('client_id', gen_random_uuid(), 'pots_out', jsonb_build_array(c1)));
  perform t.ok((select outside_at is not null from cook_batches where id = c1), 'nồi đã đánh dấu để ra ngoài');
end $$;
rollback;
