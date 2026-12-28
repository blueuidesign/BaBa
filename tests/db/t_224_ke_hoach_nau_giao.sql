-- 0224: gốc → ngâm → nấu → cân → chia ly → phiếu giao đối chiếu kho; tắt cờ thì các hàm mới không ghi gì
begin;
do $$
declare
  f jsonb := t.fixture(); k uuid; a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; ad uuid := (f->>'admin')::uuid; ow uuid := (f->>'owner')::uuid; d0 date := vn_today();
  dd uuid; bi uuid; bap uuid; md uuid := t.product('tp_md'); s1 uuid; c1 uuid; w jsonb; tr jsonb; pid uuid; cl uuid := gen_random_uuid(); src jsonb;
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
  -- 0230: tắt riêng một chi nhánh thì bếp và chi nhánh khác vẫn như cũ
  update outlets set cook_flow_off = true where id = a;
  perform t.eq(fn_flow_on(a), false, 'chi nhánh tắt riêng');
  perform t.eq((fn_flow(a)->>'on')::boolean, false, 'chi nhánh tắt riêng: app không hiện Kế hoạch nấu');
  perform t.ok(fn_flow_on(b) and fn_flow_on(k), 'bếp và chi nhánh khác vẫn bật');
  update outlets set cook_flow_off = false where id = a;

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

  -- 0231: luộc bắp là sơ chế: gốc trừ lúc luộc, tách hạt lấy từ phần đã luộc, cân xong cộng đúng số cân
  select id into bap from ingredients where code = 'bap' and org_id = (f->>'org')::uuid;
  update ingredients set cooked_at_kitchen = true where id = bap;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (k, bap, 900, 'purchase', 'test', gen_random_uuid(), d0);
  s1 := (fn_flow_soak(jsonb_build_object('outlet_id', k, 'ingredient_id', bap, 'qty', 600, 'client_id', gen_random_uuid()))->>'id')::uuid;
  perform t.eq((select method from soak_batches where id = s1), 'luoc', 'bắp ghi là luộc');
  perform t.eq(public._item_bal(k, bap), 300::numeric, 'luộc 4 trái trừ kho gốc 600 g');
  c1 := (fn_flow_cook(jsonb_build_object('outlet_id', k, 'ingredient_id', bap, 'qty', 600, 'from', 'soaked', 'client_id', gen_random_uuid()))->>'id')::uuid;
  perform t.eq(public._item_bal(k, bap), 300::numeric, 'mang đi tách hạt không trừ gốc lần nữa');
  perform fn_flow_weigh(jsonb_build_object('batch_id', c1, 'cooked_qty', 560, 'client_id', gen_random_uuid()));
  perform t.eq(public._item_bal(k, public._cooked_item(bap)), 560::numeric, 'tách hạt xong cộng đúng số cân');
  perform t.throws(format('select fn_flow_soak(%L)', jsonb_build_object('outlet_id', k, 'ingredient_id', bi, 'qty', 10, 'client_id', gen_random_uuid())), 'bí đỏ không có bước sơ chế');

  -- 0227: mỗi lúc một kế hoạch, không gắn ngày
  pid := (fn_flow_lock_plan(jsonb_build_object('outlet_id', k, 'days', 2, 'client_id', gen_random_uuid(), 'expected_plan', null, 'extra', '[]'::jsonb, 'pack', '[]'::jsonb, 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', md, 'cups', 10, 'form', 'cup'))))->>'id')::uuid;
  perform t.ok(pid is not null, 'chốt kế hoạch');
  perform t.throws(format('select fn_flow_lock_plan(%L)', jsonb_build_object('outlet_id', k, 'days', 2, 'client_id', gen_random_uuid(), 'expected_plan', null, 'extra', '[]'::jsonb, 'pack', '[]'::jsonb, 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', md, 'cups', 4, 'form', 'cup')))), 'máy chưa thấy bản đã chốt thì không ghi đè');

  -- chia ly rồi giao: không giao quá kho
  -- 0226: một lần chia cho nhiều chi nhánh: kho cộng một số chung, số để dành từng nơi ghi riêng
  perform t.throws(format('select fn_flow_split(%L)', jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'cups', 1, 'outlet_id', k)))), 'chi nhánh không thuộc bếp thì từ chối');
  cl := gen_random_uuid();
  w := jsonb_build_object('outlet_id', k, 'plan_id', (fn_flow(k)#>>'{plans,0,id}'), 'client_id', cl, 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'cups', 6, 'outlet_id', a), jsonb_build_object('product_id', md, 'cups', 3, 'outlet_id', b), jsonb_build_object('product_id', md, 'cups', 1)));
  perform fn_flow_split(w); perform fn_flow_split(w);
  perform t.eq((select count(*) from cup_batches where outlet_id = k)::int, 1, 'gửi lại không chia hai lần');
  perform t.eq((select shares from cup_batches where client_id = cl), jsonb_build_object(a::text, 6, b::text, 3), 'để dành 6 và 3, 1 ly để chung');
  perform t.eq((select (z->>'cups')::int from jsonb_array_elements(fn_flow(k)#>'{plans,0,split_out}') z where z->>'outlet_id' = a::text), 6, 'kế hoạch đọc được số đã chia cho từng nơi');
  perform t.eq(public._item_bal(k, public._cup_item(md, 'fresh')), 10::numeric, 'kho bếp cộng 10 ly');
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

  -- 0227: giao độc lập không tính vào kế hoạch; hoàn thành rồi mới lập được bản mới, kho không đổi
  perform t.throws(format('select fn_flow_lock_plan(%L)', jsonb_build_object('outlet_id', k, 'for_date', d0 + 3, 'client_id', gen_random_uuid(), 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', md, 'cups', 4)))), 'còn kế hoạch chưa hoàn thành thì không lập thêm, dù gửi ngày khác');
  perform t.eq((select count(*) from stock_transfers where plan_id = pid)::int, 1, 'phiếu cho nơi có trong kế hoạch thì tính vào kế hoạch');
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (k, public._cooked_item(dd), 50, 'batch_in', 'test', gen_random_uuid(), d0);
  tr := fn_send_transfers(jsonb_build_object('from_outlet', k, 'transfers', jsonb_build_array(jsonb_build_object('to_outlet', a, 'solo', true, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('raw_id', dd, 'state', 'san', 'qty', 10))))));
  perform t.ok((select plan_id is null from stock_transfers where id = (tr#>>'{transfers,0,id}')::uuid), 'giao độc lập thì không gắn kế hoạch');
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (k, dd, 50, 'purchase', 'test', gen_random_uuid(), d0);
  perform fn_send_transfers(jsonb_build_object('from_outlet', k, 'transfers', jsonb_build_array(jsonb_build_object('to_outlet', a, 'plan_id', pid, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', dd, 'qty', 20))))));
  perform t.eq((select (z->>'qty')::numeric from jsonb_array_elements(fn_flow(k)#>'{plans,0,sent}') z where z->>'item_id' = dd::text), 20::numeric, '0231: hàng giao kèm phiếu theo kế hoạch cũng tính là đã giao');
  update delivery_plans set for_date = d0 - 5 where id = pid;
  perform t.eq(fn_flow(k)#>>'{plans,0,id}', pid::text, 'qua ngày kế hoạch vẫn còn');
  update cup_batches set created_at = created_at - interval '4 days' where outlet_id = k;
  perform t.ok(jsonb_array_length(fn_flow(k)#>'{done,splits}') > 0, '0231: lần chia ly của kế hoạch đang chạy vẫn hiện dù đã qua mấy ngày');
  w := (select jsonb_object_agg(ingredient_id, q) from (select ingredient_id, sum(qty_delta) q from stock_movements where outlet_id = k group by 1) z);
  perform fn_finish_flow_plan(jsonb_build_object('plan_id', pid));
  perform t.ok((fn_finish_flow_plan(jsonb_build_object('plan_id', pid))->>'duplicate')::boolean, 'bấm hai lần không sao');
  perform t.eq((select jsonb_object_agg(ingredient_id, q) from (select ingredient_id, sum(qty_delta) q from stock_movements where outlet_id = k group by 1) z), w, 'hoàn thành không đụng kho');
  perform t.eq(jsonb_array_length(fn_flow(k)->'plans'), 0, 'không còn kế hoạch đang chạy');
  perform t.ok((fn_flow_lock_plan(jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(), 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', md, 'cups', 4))))->>'id') is not null, 'lập được kế hoạch mới');

  -- 0232: cacao, matcha giao kèm trong kế hoạch, kể cả nơi không có ly nào; hàng gốc khác vẫn không vào kế hoạch
  select id into bi from ingredients where code = 'matcha' and org_id = (f->>'org')::uuid;
  perform fn_finish_flow_plan(jsonb_build_object('plan_id', (fn_flow(k)#>>'{plans,0,id}')::uuid));
  pid := (fn_flow_lock_plan(jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(), 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', md, 'cups', 4)),
    'pack', jsonb_build_array(jsonb_build_object('outlet_id', a, 'ingredient_id', bi, 'qty', 60), jsonb_build_object('outlet_id', b, 'ingredient_id', bi, 'qty', 40))))->>'id')::uuid;
  perform t.eq((select sum(qty) from delivery_plan_lines where plan_id = pid and ingredient_id = bi), 100::numeric, 'bột giao kèm có trong kế hoạch của cả hai nơi');
  -- 0232: thiếu bột trên sổ vẫn chia ly được và vẫn trừ đủ bột; thiếu loại phải chế biến thì chặn
  select id into md from products where code = 'tp_matcha' and org_id = (f->>'org')::uuid;
  perform t.throws(format('select fn_flow_split(%L)', jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'cups', 2)))), 'thiếu hạt điều thì không chia được');
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    select k, public._cooked_item(n.raw_id), 500, 'batch_in', 'test', gen_random_uuid(), d0 from public._cup_need(md, d0) n join ingredients i on i.id = n.raw_id where i.cooked_at_kitchen;
  perform t.eq(public._item_bal(k, bi), 0::numeric, 'bếp không có bột');
  perform fn_flow_split(jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'cups', 2))));
  perform t.eq(public._item_bal(k, bi), -6::numeric, 'chia 2 ly vẫn trừ 6 g bột');
end $$;
rollback;
