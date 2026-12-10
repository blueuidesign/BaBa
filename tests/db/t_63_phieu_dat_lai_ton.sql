-- 0142: phiếu đặt lại tồn (kind reset) vẫn chỉnh sổ nhưng không tính là lệch kho; phiếu kiểm kho thật vẫn tính
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ow uuid := (f->>'owner')::uuid; ing uuid; c1 uuid; c2 uuid;
begin
  select id into ing from ingredients where code = 'syrup' and org_id = (f->>'org')::uuid;
  perform t.login(ow);
  c1 := (fn_post_count(jsonb_build_object('outlet_id', a, 'reason', 'Reset tồn kho về 0 (thử)', 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty_actual', 500))))->>'id')::uuid;
  perform t.logout();
  update stock_counts set kind = 'reset' where id = c1;
  perform t.ok((select count(*) from _diff_rows(vn_today(), vn_today()) where outlet_id = a) = 0, 'phiếu đặt lại không tính lệch kho');
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = ing), 500::numeric, 'phiếu đặt lại vẫn chỉnh sổ');
  perform t.login(ow);
  c2 := (fn_post_count(jsonb_build_object('outlet_id', a, 'reason', 'Kiểm kho', 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty_actual', 400))))->>'id')::uuid;
  perform t.logout();
  perform t.ok((select count(*) from _diff_rows(vn_today(), vn_today()) where outlet_id = a) = 1, 'phiếu kiểm kho thật vẫn tính lệch kho');
end $$;
rollback;
