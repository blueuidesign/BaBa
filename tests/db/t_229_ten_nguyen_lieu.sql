-- 0229: màn bán lấy thẳng tên hàng gốc, trong khi kho trừ hàng đã nấu, nên tên hàng gốc không được kèm trạng thái
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; dd uuid; chin uuid; ngam uuid; bad text; c_state constant text := '(khô|tươi|sống|đã ngâm|đã nấu|đã hấp|đã rang|đã luộc|cấp đông)';
begin
  select id into dd from ingredients where code = 'dau_do';
  perform t.eq((select name from ingredients where id = dd), 'Đậu đỏ', 'đổi tên đậu đỏ');
  -- gọi hàm tạo hàng trước, rồi mới đọc tên: cùng một câu lệnh thì chưa thấy dòng vừa tạo
  chin := public._cooked_item(dd);
  ngam := public._soaked_item(dd);
  perform t.eq((select name from ingredients where id = chin), 'Đậu đỏ (đã nấu)', 'hàng đã nấu theo tên mới');
  perform t.eq((select name from ingredients where id = ngam), 'Đậu đỏ (đã ngâm)', 'hàng đã ngâm theo tên mới');

  select string_agg(name, ', ') into bad from ingredients
   where cooked_at_kitchen and cooked_of is null and soaked_of is null and frozen_of is null and name ~* c_state;
  perform t.ok(bad is null, 'nguyên liệu qua bếp không kèm trạng thái trong tên: ' || coalesce(bad, ''));

  perform t.login((f->>'staff')::uuid);
  select string_agg(x->>'name', ', ') into bad from jsonb_array_elements(fn_buffet_options(a)->'ingredients') x where x->>'name' ~* c_state;
  perform t.ok(bad is null, 'Buffet không hiện trạng thái của hàng gốc: ' || coalesce(bad, ''));
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_buffet_options(a)->'ingredients') x where x->>'name' = 'Đậu đỏ'), 'Buffet hiện Đậu đỏ');
end $$;
rollback;
