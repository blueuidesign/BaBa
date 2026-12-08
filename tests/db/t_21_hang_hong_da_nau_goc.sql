-- Hàng hỏng chia Đã nấu · Gốc · Vật tư (0077): lý do theo dòng (Quá hạn, Hỏng, Đổ/rơi), đã nấu vẫn trừ kho 1-1,
-- cùng nguyên liệu ghi được cả đã nấu và gốc, ghi chú theo dòng; "Khác" không dùng cho vật tư sai nhóm; màn Hủy nguyên liệu lý do theo dòng
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; chai uuid; dau uuid; me uuid; r jsonb; w uuid; c0 numeric; d0 numeric; m0 numeric;
begin
  select id into chai from ingredients where code = 'chai_330'; select id into dau from ingredients where code = 'dau_do';
  select id into me from ingredients where code = 'me';
  perform t.login((f->>'staff')::uuid);
  c0 := t.stock(a, 'chai_330'); d0 := t.stock(a, 'dau_do'); m0 := t.stock(a, 'me');

  -- Lý do sai nhóm bị chặn: vật tư không dùng "Hỏng", nguyên liệu không dùng "Vỡ, nứt"; vật tư không có loại đã nấu
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","lines":[],"damage":[{"ingredient_id":"%s","qty":1,"reason_code":"hong"}]}')$q$, a, gen_random_uuid(), chai),
                   'vật tư chọn lý do Hỏng bị chặn', 'không hợp lệ');
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","lines":[],"damage":[{"ingredient_id":"%s","qty":100,"reason_code":"vo_nut"}]}')$q$, a, gen_random_uuid(), dau),
                   'nguyên liệu chọn Vỡ, nứt bị chặn', 'không hợp lệ');
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","lines":[],"damage":[{"ingredient_id":"%s","qty":1,"reason_code":"vo_nut","cooked":true}]}')$q$, a, gen_random_uuid(), chai),
                   'vật tư đánh dấu đã nấu bị chặn', 'đã nấu');

  -- Cùng đậu đỏ: 250 g đã nấu (quá hạn, có ghi chú) và 100 g gốc (đổ/rơi); 1 chai vỡ
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'damage', jsonb_build_array(
        jsonb_build_object('ingredient_id', dau, 'qty', 250, 'reason_code', 'qua_han', 'cooked', true, 'note', 'Nấu dư từ sáng'),
        jsonb_build_object('ingredient_id', dau, 'qty', 100, 'reason_code', 'roi_vai'),
        jsonb_build_object('ingredient_id', chai, 'qty', 1, 'reason_code', 'vo_nut'))));
  w := (r->'damage'->>'id')::uuid;
  perform t.eq((select count(*)::int from waste_record_lines where waste_id = w), 3, 'đã nấu và gốc là hai dòng riêng');
  perform t.eq((select qty from waste_record_lines where waste_id = w and ingredient_id = dau and cooked), 250::numeric, 'dòng đã nấu 250 g');
  perform t.eq((select reason_code from waste_record_lines where waste_id = w and ingredient_id = dau and cooked), 'qua_han', 'đã nấu: quá hạn');
  perform t.eq((select note from waste_record_lines where waste_id = w and ingredient_id = dau and cooked), 'Nấu dư từ sáng', 'ghi chú theo dòng');
  perform t.ok((select note from waste_record_lines where waste_id = w and ingredient_id = dau and not cooked) is null, 'dòng không ghi chú thì để trống');
  perform t.eq(d0 - t.stock(a, 'dau_do'), 350::numeric, 'kho trừ đủ: 250 g đã nấu (1-1) + 100 g gốc');
  perform t.eq(c0 - t.stock(a, 'chai_330'), 1::numeric, 'kho trừ 1 chai');
  perform t.eq((select amount_vnd from waste_record_lines where waste_id = w and ingredient_id = dau and cooked),
               (select round(250 * cost_per_unit)::int from ingredient_std_costs where ingredient_id = dau and valid_from <= vn_today() order by valid_from desc limit 1),
               'tiền đã nấu tính 1-1 theo giá gốc');
  perform t.allow_edit(a, vn_today(), (f->>'owner')::uuid, (f->>'staff')::uuid);
  perform fn_reverse_day_end((r->>'id')::uuid);
  perform t.eq(d0 - t.stock(a, 'dau_do'), 0::numeric, 'hoàn tác: đậu đỏ trả lại kho đủ');

  -- Màn Hủy hàng hỏng (chủ cơ sở, 0082): lý do theo dòng
  perform t.login((f->>'owner')::uuid);
  r := fn_post_ingredient_waste(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', jsonb_build_array(
        jsonb_build_object('ingredient_id', dau, 'qty', 200, 'reason_code', 'hong', 'cooked', true),
        jsonb_build_object('ingredient_id', me, 'qty', 50, 'reason_code', 'qua_han', 'note', 'Bao bị ẩm'))));
  w := (r->>'id')::uuid;
  perform t.eq((select reason_code from waste_record_lines where waste_id = w and ingredient_id = dau), 'hong', 'hủy nguyên liệu: lý do theo dòng');
  perform t.ok((select cooked from waste_record_lines where waste_id = w and ingredient_id = dau), 'hủy nguyên liệu: dòng đã nấu');
  perform t.eq(d0 - t.stock(a, 'dau_do'), 200::numeric, 'hủy nguyên liệu đã nấu: trừ kho 1-1');
  perform t.eq(m0 - t.stock(a, 'me'), 50::numeric, 'hủy nguyên liệu gốc: trừ kho');
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","lines":[{"ingredient_id":"%s","qty":5,"reason_code":"vo_nut"}]}')$q$, a, dau),
                   'hủy nguyên liệu: lý do vật tư bị chặn', 'không hợp lệ');
end $$;
rollback;
