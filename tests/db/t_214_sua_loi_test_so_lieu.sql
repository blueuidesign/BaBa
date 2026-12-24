-- 0214: hủy hàng sẵn dùng trừ đúng kho; Đối chiếu tính hàng hỏng vừa ghi; hủy đơn sau khi đếm lúc hết ly; cơ sở test không chuyển hàng với cơ sở thật
begin;
do $$
declare
  f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; a uuid := (f->>'a')::uuid; ow uuid := (f->>'owner')::uuid; k uuid;
  prod uuid; raw uuid; need numeric; ckd uuid; tl uuid; w uuid; x jsonb; c jsonb; w0 jsonb; de uuid; o1 uuid; ly uuid; ts timestamptz := now() - interval '20 minutes'; dmg jsonb; r numeric; tk uuid;
begin
  perform t.login((f->>'admin')::uuid); k := fn_create_outlet('Bếp thử 0214', 'KITCHEN'); perform t.logout();
  select om.product_id, ri.ingredient_id, ri.qty into prod, raw, need
    from outlet_menu om join recipe_items ri on ri.recipe_id = current_recipe(om.product_id, vn_today())
    join ingredients i on i.id = ri.ingredient_id and i.grp = 'main' and i.unit = 'g'
   where om.outlet_id = a and om.enabled order by om.sort_order, i.code limit 1;
  update ingredients set cooked_at_kitchen = (id = raw) where org_id = org;
  update ingredients set cook_ratio = 2, weigh_states = array['goc', 'san', 'dong'] where id = raw;
  update ingredients set day_end_weigh = (id = raw) where org_id = org;
  update outlets set sells_cooked = true, kitchen_id = k where id = a;
  ckd := _cooked_item(raw);
  select id into tl from ingredients where org_id = org and grp = 'main' and unit = 'g' and id <> raw and cooked_of is null and soaked_of is null and frozen_of is null
    and _waste_unit_cost(org, id, vn_today()) > 0 order by code limit 1;
  update ingredients set cook_ratio = 0.5, cooked_at_kitchen = false where id = tl; -- như thanh long: không qua bếp, gọt còn một nửa
  if (ts at time zone 'Asia/Ho_Chi_Minh')::date <> vn_today() or ((ts - interval '30 minutes') at time zone 'Asia/Ho_Chi_Minh')::date <> vn_today() then raise notice 'bỏ qua t_214: quá gần nửa đêm'; return; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at) values
    (a, ckd, need * 20, 'transfer_in', 'stock_transfers', gen_random_uuid(), vn_today() - 1, now() - interval '1 day'),
    (a, tl, 1000, 'purchase', 'purchases', gen_random_uuid(), vn_today() - 1, now() - interval '1 day');
  perform t.login(ow);

  -- 1. Chọn tên hàng gốc ở dạng sẵn dùng: kho sẵn dùng trừ, kho gốc giữ nguyên
  w := (fn_post_ingredient_waste(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
         jsonb_build_object('ingredient_id', raw, 'qty', 20, 'reason_code', 'hong', 'cooked', true, 'parts', jsonb_build_array(jsonb_build_object('tare', 0, 'n', 1, 'gross', 20))),
         jsonb_build_object('ingredient_id', tl, 'qty', 50, 'reason_code', 'hong', 'cooked', true))))->>'id')::uuid;
  perform t.eq(_item_bal(a, raw), 0::numeric, 'hủy 20 g sẵn dùng: kho gốc không đổi');
  perform t.eq(_item_bal(a, ckd), need * 20 - 20, 'kho sẵn dùng trừ đúng 20 g');
  perform t.eq((select ingredient_id from waste_record_parts where waste_id = w), ckd, 'lần cân đi cùng mặt hàng sẵn dùng');
  perform t.eq((select unit_cost from waste_record_lines where waste_id = w and ingredient_id = ckd), _waste_unit_cost(org, ckd, vn_today()), 'tiền theo giá một gam sẵn dùng');
  perform t.eq(_item_bal(a, tl), 900::numeric, 'loại gọt vỏ: 50 g đã gọt = 100 g gốc');
  perform t.eq((select amount_vnd from waste_record_lines where waste_id = w and ingredient_id = tl), round(100 * _waste_unit_cost(org, tl, vn_today()))::int, 'tiền khớp số gam gốc đã trừ');
  -- Hàng gốc ở tab Gốc vẫn trừ gốc
  perform fn_post_ingredient_waste(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', tl, 'qty', 10, 'reason_code', 'hong', 'cooked', false))));
  perform t.eq(_item_bal(a, tl), 890::numeric, 'tab Gốc: 10 g gốc trừ 10 g');

  -- 2. Ghi hủy 30 g rồi cân đúng phần còn lại: không lệch; và số lúc lưu giống số lúc đối chiếu
  dmg := jsonb_build_array(jsonb_build_object('ingredient_id', ckd, 'qty', 30, 'reason_code', 'hong', 'cooked', true));
  w0 := jsonb_build_array(jsonb_build_object('ingredient_id', raw, 'lines', jsonb_build_array(jsonb_build_object('state', 'san', 'gross', need * 20 - 50))));
  select e into c from jsonb_array_elements(fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w0, 'damage', dmg))) e where (e->>'ingredient_id')::uuid = raw;
  perform t.eq((c->>'diff_qty')::numeric, 0::numeric, 'Đối chiếu tính 30 g vừa ghi hủy'); perform t.eq((c->>'over')::boolean, false, 'nên không đòi lý do');
  select e into c from jsonb_array_elements(fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w0))) e where (e->>'ingredient_id')::uuid = raw;
  perform t.eq((c->>'diff_qty')::numeric, -15::numeric, 'app bản cũ không gửi hàng hỏng: như trước');
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w0, 'damage', dmg))->>'id')::uuid;
  perform t.eq((select diff_qty from day_end_weighs where day_end_id = de and ingredient_id = raw), 0::numeric, 'lưu ra cùng số với lúc đối chiếu');
  -- Đang sửa bản đã lưu: phần hủy cũ đã trừ sổ, không tính hai lần
  select e into c from jsonb_array_elements(fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w0, 'damage', dmg))) e where (e->>'ingredient_id')::uuid = raw;
  perform t.eq((c->>'diff_qty')::numeric, 0::numeric, 'sửa bản cũ, giữ số hủy: vẫn không lệch');
  select e into c from jsonb_array_elements(fn_day_end_weigh_check(jsonb_build_object('outlet_id', a, 'lines', '[]'::jsonb, 'weighs', w0, 'damage', '[]'::jsonb))) e where (e->>'ingredient_id')::uuid = raw;
  perform t.eq((c->>'diff_qty')::numeric, -15::numeric, 'sửa bản cũ, bỏ dòng hủy: thiếu lại 30 g sẵn dùng = 15 g gốc');
  perform fn_reverse_day_end(de);

  -- 3. Giao 1 ly, bán hết trước lúc đếm, đếm xong mới hủy đơn: không có ly nào trong tủ
  ly := _cup_item(prod, 'fresh');
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_at) values (a, ly, 1, 'transfer_in', 'stock_transfers', gen_random_uuid(), vn_today(), ts - interval '40 minutes');
  o1 := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'placed_at', ts - interval '10 minutes', 'lines', jsonb_build_array(jsonb_build_object('product_id', prod, 'qty', 1))))->>'id')::uuid;
  perform t.eq(_item_bal(a, ly), 0::numeric, 'bán hết ly');
  de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', w0, 'weighed_at', ts))->>'id')::uuid;
  perform fn_reverse_order(o1, 'Ghi nhầm');
  perform t.eq(_item_bal(a, ly), 0::numeric, 'hủy đơn sau khi đếm: sổ không cộng ly không có thật');
  perform t.ok((select short_qty = 1 and expected_qty = 1 from day_end_cups where day_end_id = de and product_id = prod), 'ngày đó ghi thiếu 1 ly');
  perform t.logout();

  -- 4. Cơ sở test tách khỏi cơ sở thật
  perform t.login((f->>'admin')::uuid); tk := fn_create_outlet('Bếp nháp 0214', 'KITCHEN'); perform t.logout();
  update outlets set is_test = true where id = tk;
  perform t.login((f->>'admin')::uuid);
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_transfer_targets(tk)) e where e->>'id' = a::text), 'bếp test không thấy cơ sở thật');
  perform t.ok(not exists (select 1 from jsonb_array_elements(fn_transfer_targets(a)) e where e->>'id' = tk::text) and exists (select 1 from jsonb_array_elements(fn_transfer_targets(a)) e where e->>'id' = k::text), 'cơ sở thật chỉ thấy cơ sở thật');
  perform t.throws(format($q$select fn_send_transfer('{"from_outlet":"%s","to_outlet":"%s","lines":[{"ingredient_id":"%s","qty":5}]}')$q$, tk, a, tl), 'gửi thẳng cũng bị chặn', 'Cơ sở test và cơ sở thật');
  perform t.throws(format($q$select fn_send_transfer('{"from_outlet":"%s","to_outlet":"%s","lines":[{"ingredient_id":"%s","qty":5}]}')$q$, a, tk, tl), 'chiều ngược lại cũng chặn', 'Cơ sở test và cơ sở thật');
end $$;
rollback;
