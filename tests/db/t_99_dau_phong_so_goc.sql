-- 0199: đậu phộng mua đã rang sẵn: bán, giao, kế hoạch, kiểm đều dùng sổ gốc
begin;
do $$
declare
  f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; a uuid := (f->>'a')::uuid; ow uuid := (f->>'owner')::uuid;
  p uuid; nut uuid; k uuid; r jsonb; pl uuid; need numeric; chin int;
begin
  select id into p from ingredients where org_id = org and code = 'dau_phong';
  perform t.ok((select not cooked_at_kitchen and plan_fresh from ingredients where id = p), 'đậu phộng không phải hàng bếp nấu');
  perform t.eq((select count(*)::int from ingredients where cooked_of = p and status = 'active'), 0, 'không còn mặt hàng đậu phộng đã nấu đang dùng');
  perform t.eq((select sum(m.qty_delta) from stock_movements m join ingredients c on c.id = m.ingredient_id where c.cooked_of = p), 0::numeric, 'sổ đã nấu về 0 (tests/db/after_0198.sql)');
  perform t.eq((select sum(m.qty_delta) from stock_movements m join stock_counts c on c.id = m.ref_id and c.kind = 'reset' where m.ingredient_id = p and c.reason like '%0199%'), 180::numeric, 'số đó chuyển sang sổ gốc, không vào Hao hụt');
  select count(*) into chin from ingredients where cooked_of = p;

  -- Món có đậu phộng ở chi nhánh dùng bếp
  select rc.product_id, ri.qty into nut, need from recipe_items ri join recipes rc on rc.id = ri.recipe_id
    join products pr on pr.id = rc.product_id
   where ri.ingredient_id = p and rc.id = current_recipe(rc.product_id, vn_today()) order by pr.status::text, pr.code limit 1;
  perform t.ok(nut is not null, 'có món dùng đậu phộng');
  perform t.login((f->>'admin')::uuid);
  k := fn_create_outlet('Bếp thử 0199', 'KITCHEN');
  perform t.logout();
  update outlets set sells_cooked = true, kitchen_id = k where id = a;
  insert into outlet_menu (outlet_id, product_id, enabled) values (a, nut, true) on conflict (outlet_id, product_id) do update set enabled = true;
  perform t.eq(_stock_item(a, p), p, 'bán ở chi nhánh dùng bếp trừ đậu phộng gốc');
  perform t.eq((select item_id from _weigh_ledger(a, p, 10)), p, 'cân thì chỉnh sổ gốc');

  perform t.login((f->>'admin')::uuid);
  r := fn_send_transfer(jsonb_build_object('from_outlet', k, 'to_outlet', a, 'lines', jsonb_build_array(jsonb_build_object('product_id', nut, 'state', 'fresh', 'qty', 2, 'cooked_on', vn_today()))));
  perform t.eq((select sum(qty) from stock_transfer_draws where transfer_id = (r->>'id')::uuid and item_id = p), round(need * 2 / _yield(p), 3), 'phiếu giao theo ly trừ đậu phộng gốc (0207)');
  perform fn_cancel_transfer(jsonb_build_object('transfer_id', r->>'id', 'note', 'thử'));
  r := fn_delivery_plan(k);
  perform t.ok(exists (select 1 from jsonb_array_elements(r->'extras') e where (e->>'ingredient_id')::uuid = p), 'kế hoạch giao có đậu phộng ở phần không nấu');
  perform t.ok(not exists (select 1 from jsonb_array_elements(r->'ingredients') e where (e->>'raw_id')::uuid = p), 'không nằm ở phần cần nấu');
  pl := (fn_lock_delivery_plan(jsonb_build_object('kitchen_id', k, 'cups', jsonb_build_array(jsonb_build_object('outlet_id', a, 'product_id', nut, 'cups', 3))))->>'id')::uuid;
  perform t.eq((select qty from delivery_plan_lines where plan_id = pl and ingredient_id = p), round(need * 3), 'chốt kế hoạch: giao thẳng đậu phộng gốc');
  perform t.eq((select count(*)::int from delivery_plan_cook where plan_id = pl and raw_ingredient_id = p), 0, 'bếp không có việc rang đậu phộng');
  if chin > 0 then
    perform t.throws(format($q$select fn_state_item(%L, 'cooked')$q$, p), 'không nhập được vào kho sẵn dùng', 'dùng ngay');
  end if;
  perform t.logout();
end $$;
rollback;
