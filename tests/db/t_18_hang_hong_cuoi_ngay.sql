-- Hàng hỏng trong Ghi cuối ngày (0074): vật tư và nguyên liệu bỏ đi, lý do theo từng dòng; trừ kho đúng; tiền theo giá chuẩn hoặc bao bì chuẩn;
-- hoàn tác, sửa cuối ngày thì hoàn tác phiếu; không có hàng hỏng thì không tạo phiếu
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; chai uuid; ly uuid; dau uuid; r jsonb; w uuid; c0 numeric; d0 numeric; x jsonb;
begin
  select id into chai from ingredients where code = 'chai_330'; select id into ly from ingredients where code = 'ly_giay';
  select id into dau from ingredients where code = 'dau_do';
  perform t.login((f->>'staff')::uuid);
  c0 := t.stock(a, 'chai_330'); d0 := t.stock(a, 'dau_do');

  -- Thiếu lý do: chặn, không lưu gì
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","lines":[],"damage":[{"ingredient_id":"%s","qty":2}]}')$q$, a, gen_random_uuid(), chai),
                   'hàng hỏng thiếu lý do bị chặn', 'lý do');
  perform t.eq((select count(*)::int from day_ends where outlet_id = a and status = 'active'), 0, 'lỗi hàng hỏng: không lưu bản cuối ngày');

  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'damage', jsonb_build_array(
        jsonb_build_object('ingredient_id', chai, 'qty', 2, 'reason_code', 'vo_nut'),
        jsonb_build_object('ingredient_id', ly, 'qty', 1, 'reason_code', 'mop_meo'),
        jsonb_build_object('ingredient_id', dau, 'qty', 300, 'reason_code', 'moc'))));
  w := (r->'damage'->>'id')::uuid;
  perform t.ok(w is not null, 'tạo phiếu hàng hỏng');
  perform t.eq((select day_end_id from waste_records where id = w), (r->>'id')::uuid, 'phiếu gắn với bản cuối ngày');
  perform t.eq((select reason_code from waste_record_lines where waste_id = w and ingredient_id = chai), 'vo_nut', 'lý do theo dòng: chai vỡ');
  perform t.eq((select reason_code from waste_record_lines where waste_id = w and ingredient_id = dau), 'moc', 'lý do theo dòng: đậu đỏ mốc');
  perform t.eq(c0 - t.stock(a, 'chai_330'), 2::numeric, 'trừ kho 2 chai rỗng');
  perform t.eq(d0 - t.stock(a, 'dau_do'), 300::numeric, 'trừ kho 300 g đậu đỏ');
  perform t.eq((select amount_vnd from waste_record_lines where waste_id = w and ingredient_id = dau),
               (select round(300 * cost_per_unit)::int from ingredient_std_costs where ingredient_id = dau and valid_from <= vn_today() order by valid_from desc limit 1),
               'tiền đậu đỏ theo giá chuẩn');
  perform t.ok((select unit_cost from waste_record_lines where waste_id = w and ingredient_id = chai) > 0, 'chai rỗng có đơn giá (lấy từ bao bì chuẩn)');
  perform t.eq((select amount_vnd from waste_record_lines where waste_id = w and ingredient_id = chai),
               (select round(2 * unit_cost)::int from waste_record_lines where waste_id = w and ingredient_id = chai), 'tiền chai = 2 × đơn giá');

  -- Sửa cuối ngày: phiếu cũ hoàn tác, phiếu mới thay; kho chỉ trừ theo bản mới
  perform t.allow_edit(a, vn_today(), (f->>'owner')::uuid, (f->>'staff')::uuid);
  x := fn_edit_day_end((r->>'id')::uuid, jsonb_build_object('client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'damage', jsonb_build_array(
        jsonb_build_object('ingredient_id', chai, 'qty', 1, 'reason_code', 'ban'))));
  perform t.eq((select status from waste_records where id = w), 'reversed', 'sửa cuối ngày: phiếu cũ hoàn tác');
  perform t.eq(c0 - t.stock(a, 'chai_330'), 1::numeric, 'sửa cuối ngày: kho chỉ trừ 1 chai');
  perform t.eq(d0 - t.stock(a, 'dau_do'), 0::numeric, 'sửa cuối ngày: đậu đỏ trả lại kho');

  -- Hoàn tác cuối ngày: hoàn tác cả hàng hỏng
  perform t.allow_edit(a, vn_today(), (f->>'owner')::uuid, (f->>'staff')::uuid);
  perform fn_reverse_day_end((x->>'id')::uuid);
  perform t.eq((select count(*)::int from waste_records where day_end_id = (x->>'id')::uuid and status = 'active'), 0, 'hoàn tác cuối ngày: không còn phiếu hàng hỏng');
  perform t.eq(c0 - t.stock(a, 'chai_330'), 0::numeric, 'hoàn tác cuối ngày: chai trả lại kho');

  -- Không có hàng hỏng: không tạo phiếu
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb));
  perform t.eq((select count(*)::int from waste_records where day_end_id = (r->>'id')::uuid), 0, 'không có hàng hỏng: không có phiếu');
  perform t.eq(r->'damage', 'null'::jsonb, 'kết quả damage rỗng');
end $$;
rollback;
