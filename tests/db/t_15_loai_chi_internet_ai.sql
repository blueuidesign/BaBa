-- Tách loại chi (0070): "Điện nước", "Internet", "AI" là 3 loại vận hành riêng; báo cáo lãi ròng có dòng riêng; ghi khoản AI được
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; c_ai uuid; nr jsonb;
begin
  perform t.eq((select name from expense_categories where code = 'dien_nuoc' and valid_to is null limit 1), 'Điện nước', 'đổi tên Điện nước');
  select id into c_ai from expense_categories where code = 'ai' and valid_to is null limit 1;
  perform t.ok(c_ai is not null, 'có loại AI');
  perform t.ok(exists (select 1 from expense_categories where code = 'internet' and valid_to is null and group_code = 'van_hanh'), 'có loại Internet');
  perform t.login((f->>'owner')::uuid);
  perform fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 500000, 'category_id', c_ai, 'item_name', 'Tài khoản Claude'));
  nr := fn_net_report(a, vn_today(), vn_today());
  perform t.ok(exists (select 1 from jsonb_array_elements(nr->'opex_cats') x where x->>'code' = 'ai'), 'báo cáo lãi ròng có dòng AI');
  perform t.eq((select (x->>'amount')::int from jsonb_array_elements(nr->'months'->0->'opex') x where x->>'code' = 'ai'), 500000, 'khoản AI vào đúng dòng');
end $$;
rollback;
