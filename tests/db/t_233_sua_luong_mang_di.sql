-- 0233: sửa lượng đã mang đi ngâm, nấu chỉ đổi đúng phần chênh; ngâm, nấu, chia ly không quá lượng đang có
begin;
do $$
declare
  f jsonb := t.fixture(); k uuid; a uuid := (f->>'a')::uuid; ad uuid := (f->>'admin')::uuid; st uuid := (f->>'staff')::uuid; d0 date := vn_today();
  dd uuid; bi uuid; di uuid; md uuid := t.product('tp_md'); s1 uuid; c1 uuid; c2 uuid; w jsonb; cl uuid := gen_random_uuid(); n int; dn uuid; tr jsonb;
begin
  select id into dd from ingredients where code = 'dau_do' and org_id = (f->>'org')::uuid; select id into bi from ingredients where code = 'bi_do' and org_id = (f->>'org')::uuid;
  select id into di from ingredients where name = 'Hạt điều' and org_id = (f->>'org')::uuid;
  perform t.login(ad); k := fn_create_outlet('Bếp kiểm thử', 'KITCHEN'); perform t.logout();
  update outlets set kitchen_id = k, sells_cooked = true where id = a;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) select k, i, 1000, 'purchase', 'test', gen_random_uuid(), d0 from unnest(array[dd, bi, di]) i;
  perform t.login(ad); perform fn_set_cook_flow(jsonb_build_object('kitchen_id', k, 'on', true));

  -- Tùng 14:58: không mang đi quá lượng trong kho; đúng bằng thì được
  perform t.throws(format('select fn_flow_soak(%L)', jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'qty', 1001, 'client_id', gen_random_uuid())), 'ngâm quá kho gốc', '%Kho chỉ còn%');
  perform t.throws(format('select fn_flow_cook(%L)', jsonb_build_object('outlet_id', k, 'ingredient_id', bi, 'qty', 1001, 'client_id', gen_random_uuid())), 'nấu thẳng từ gốc quá kho', '%Kho chỉ còn%');
  s1 := (fn_flow_soak(jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'qty', 500, 'client_id', cl))->>'id')::uuid;
  perform t.throws(format('select fn_flow_cook(%L)', jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'qty', 501, 'client_id', gen_random_uuid())), 'nấu quá lượng đã ngâm');

  -- sửa lần ngâm: hai kho đổi đúng phần chênh, một lần ngâm vẫn là một
  cl := gen_random_uuid();
  w := jsonb_build_object('kind', 'soak', 'id', s1, 'qty', 450, 'seen', 500, 'client_id', cl);
  perform fn_flow_edit(w); perform t.ok((fn_flow_edit(w)->>'duplicate')::boolean, 'gửi lại không sửa hai lần');
  perform t.eq(public._item_bal(k, dd), 550::numeric, 'gốc cộng lại 50'); perform t.eq(public._item_bal(k, public._soaked_item(dd)), 450::numeric, 'đang ngâm bớt 50');
  perform t.eq((select count(*) from soak_batches where outlet_id = k)::int, 1, 'không thêm lần ngâm');
  perform t.eq((fn_flow(k)#>>'{done,soaks,0,edited,from}')::numeric, 500::numeric, 'dòng ghi số cũ'); perform t.ok(fn_flow(k)#>>'{done,soaks,0,locked}' is null, 'chưa kiểm kho thì chưa khóa');
  perform t.throws(format('select fn_flow_edit(%L)', w || jsonb_build_object('client_id', gen_random_uuid(), 'qty', 300)), 'máy kia đang xem số cũ', '%Máy khác vừa sửa%');
  perform t.throws(format('select fn_flow_edit(%L)', w || jsonb_build_object('client_id', gen_random_uuid(), 'qty', 1001, 'seen', 450)), 'sửa ngâm quá kho', '%Kho chỉ còn%');
  perform t.throws(format('select fn_flow_edit(%L)', w || jsonb_build_object('client_id', gen_random_uuid(), 'qty', 0, 'seen', 450)), 'số 0');

  -- đã mang một phần đi nấu
  c1 := (fn_flow_cook(jsonb_build_object('outlet_id', k, 'ingredient_id', dd, 'qty', 300, 'client_id', gen_random_uuid()))->>'id')::uuid;
  perform t.throws(format('select fn_flow_edit(%L)', w || jsonb_build_object('client_id', gen_random_uuid(), 'qty', 299, 'seen', 450)), 'ngâm không xuống dưới phần đã nấu', '%đã mang 300 g%');
  perform fn_flow_edit(w || jsonb_build_object('client_id', gen_random_uuid(), 'qty', 300, 'seen', 450));
  perform t.eq(public._item_bal(k, public._soaked_item(dd)), 0::numeric, 'xuống đúng bằng phần đã nấu thì được');
  perform t.throws(format('select fn_flow_edit(%L)', jsonb_build_object('kind', 'start', 'id', c1, 'qty', 301, 'seen', 300, 'client_id', gen_random_uuid())), 'nấu không vượt phần đã ngâm', '%đã sơ chế chỉ có%');
  perform fn_flow_edit(jsonb_build_object('kind', 'start', 'id', c1, 'qty', 250, 'seen', 300, 'client_id', gen_random_uuid()));
  perform t.eq(public._item_bal(k, public._soaked_item(dd)), 50::numeric, 'phần nấu bớt về lại đang ngâm'); perform t.eq(public._item_bal(k, dd), 700::numeric, 'sửa lần nấu không đụng gốc');

  -- cân xong, chia ly rồi vẫn sửa được lượng mang đi; số cân và ly giữ nguyên
  perform fn_flow_weigh(jsonb_build_object('batch_id', c1, 'cooked_qty', 400, 'client_id', gen_random_uuid()));
  perform t.throws(format('select fn_flow_split(%L)', jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'cups', 7)))), 'chia ly quá lượng sẵn dùng');
  perform fn_flow_split(jsonb_build_object('outlet_id', k, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'cups', 6))));
  perform fn_flow_edit(jsonb_build_object('kind', 'weigh', 'id', c1, 'qty', 280, 'seen', 250, 'client_id', gen_random_uuid()));
  perform t.eq(public._item_bal(k, public._cooked_item(dd)), 40::numeric, 'sẵn dùng không đổi'); perform t.eq(public._item_bal(k, public._cup_item(md, 'fresh')), 6::numeric, 'ly không đổi');
  perform t.eq((select cooked_qty from cook_batches where id = c1), 400::numeric, 'số cân giữ nguyên'); perform t.eq(public._item_bal(k, public._soaked_item(dd)), 20::numeric, 'đang ngâm bớt 30');
  select count(*) into n from jsonb_array_elements(fn_flow_history(k, dd)) z where z->'edit' <> 'null'::jsonb;
  perform t.ok(n > 0, 'lịch sử có dòng sửa lượng');

  -- lấy thẳng từ gốc, và loại chỉ ngâm (cân một bước)
  c2 := (fn_flow_cook(jsonb_build_object('outlet_id', k, 'ingredient_id', bi, 'qty', 900, 'client_id', gen_random_uuid()))->>'id')::uuid;
  perform t.throws(format('select fn_flow_edit(%L)', jsonb_build_object('kind', 'start', 'id', c2, 'qty', 1001, 'seen', 900, 'client_id', gen_random_uuid())), 'sửa nấu quá kho gốc', '%Kho chỉ còn%');
  perform fn_flow_edit(jsonb_build_object('kind', 'start', 'id', c2, 'qty', 1000, 'seen', 900, 'client_id', gen_random_uuid()));
  perform t.eq(public._item_bal(k, bi), 0::numeric, 'bí đỏ lấy hết kho');
  perform fn_flow_undo(jsonb_build_object('kind', 'start', 'id', c2)); perform t.eq(public._item_bal(k, bi), 1000::numeric, 'sửa rồi hoàn tác vẫn về đúng số đầu');
  perform fn_flow_soak(jsonb_build_object('outlet_id', k, 'ingredient_id', di, 'qty', 200, 'client_id', gen_random_uuid()));
  dn := (fn_flow_weigh(jsonb_build_object('outlet_id', k, 'ingredient_id', di, 'raw_qty', 200, 'cooked_qty', 250, 'client_id', gen_random_uuid()))->>'id')::uuid;
  perform fn_flow_edit(jsonb_build_object('kind', 'weigh', 'id', dn, 'qty', 150, 'seen', 200, 'client_id', gen_random_uuid()));
  perform t.eq(public._item_bal(k, public._soaked_item(di)), 50::numeric, 'điều: còn 50 đang ngâm'); perform t.eq(public._item_bal(k, public._cooked_item(di)), 250::numeric, 'điều: số cân giữ nguyên');

  -- người khác không sửa được; đã kiểm kho sau lần ghi thì không sửa
  perform t.login(st);
  perform t.throws(format('select fn_flow_edit(%L)', jsonb_build_object('kind', 'soak', 'id', s1, 'qty', 310, 'seen', 300, 'client_id', gen_random_uuid())), 'nhân viên nơi khác không sửa được');
  perform t.login(ad);
  perform t.ok(not has_table_privilege('authenticated', 'batch_edits', 'insert, update, delete, truncate') and not has_table_privilege('anon', 'batch_edits', 'select'), 'app không ghi thẳng vào bảng sửa');
  perform t.logout();
  update outlets set cook_flow_from = cook_flow_from - interval '1 day' where id = k;
  update soak_batches set created_at = created_at - interval '1 hour', started_at = started_at - interval '1 hour' where id = s1;
  update cook_batches set created_at = created_at - interval '1 hour', started_at = started_at - interval '1 hour' where id = c1;
  perform t.login(ad);
  perform fn_post_count(jsonb_build_object('outlet_id', k, 'reason', 'Khớp sổ', 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'weighs', jsonb_build_array(jsonb_build_object('ingredient_id', dd, 'lines', jsonb_build_array(jsonb_build_object('state', 'goc', 'tare', 0, 'n', 1, 'gross', 600))))));
  perform t.throws(format('select fn_flow_edit(%L)', jsonb_build_object('kind', 'soak', 'id', s1, 'qty', 310, 'seen', 300, 'client_id', gen_random_uuid())), 'đã kiểm kho thì không sửa', '%Đã kiểm kho%');
  perform t.throws(format('select fn_flow_edit(%L)', jsonb_build_object('kind', 'weigh', 'id', c1, 'qty', 200, 'seen', 280, 'client_id', gen_random_uuid())), 'đã kiểm kho thì không sửa lần nấu', '%Đã kiểm kho%');
  perform t.ok(fn_flow(k)#>>'{done,soaks,1,locked}' is not null or fn_flow(k)#>>'{done,soaks,0,locked}' is not null, 'app biết lần đã khóa');
end $$;
rollback;
