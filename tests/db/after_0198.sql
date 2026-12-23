-- Production có 180 g nằm ở sổ "Đậu phộng (đã nấu)" trước 0199: dựng lại để 0199 chuyển thật về sổ gốc.
do $$
declare o uuid; p uuid;
begin
  select id into o from outlets where model = 'KITCHEN' order by created_at limit 1;
  select id into p from ingredients where code = 'dau_phong';
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date) values (o, _cooked_item(p), 180, 'batch_in', 'cook_batches', gen_random_uuid(), vn_today());
end $$;
