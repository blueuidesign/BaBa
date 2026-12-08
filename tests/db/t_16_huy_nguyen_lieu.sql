-- Hủy hàng hỏng, màn riêng (0071 → 0082): chỉ chủ cơ sở ghi được, lý do theo dòng, có vật tư, trừ kho, tiền theo giá chuẩn,
-- người hủy (mặc định người đang ghi), người phụ trách phải thuộc cơ sở; hoàn tác cộng lại kho
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; dau uuid; me uuid; chai uuid; r jsonb; before numeric; c0 numeric; wid uuid; rep jsonb;
  owner uuid := (f->>'owner')::uuid; staff uuid := (f->>'staff')::uuid;
begin
  select id into dau from ingredients where code = 'dau_do'; select id into me from ingredients where code = 'me';
  select id into chai from ingredients where code = 'chai_330';
  select coalesce(sum(qty_delta), 0) into before from stock_movements where outlet_id = a and ingredient_id = dau;
  c0 := t.stock(a, 'chai_330');

  perform t.login(staff);
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","lines":[{"ingredient_id":"%s","qty":200,"reason_code":"hong"}]}')$q$, a, dau),
                   'nhân viên không ghi được ở màn riêng', 'Chỉ chủ cơ sở');
  perform t.ok(exists (select 1 from fn_outlet_people(a) p where p.user_id = staff), 'nhân viên xem được danh sách người của cơ sở');

  perform t.login(owner);
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","reason_code":"moc","lines":[{"ingredient_id":"%s","qty":200}]}')$q$, a, dau),
                   'lý do chung cho cả phiếu không còn nhận', 'lý do cho từng mục');
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","lines":[{"ingredient_id":"%s","qty":0,"reason_code":"hong"}]}')$q$, a, dau), 'lượng 0 bị từ chối', 'lớn hơn 0');
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","business_date":"%s","lines":[{"ingredient_id":"%s","qty":5,"reason_code":"hong"}]}')$q$, a, vn_today() - 7, dau),
                   'quá 7 ngày bị từ chối', '7 ngày');
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","responsible_id":"%s","lines":[{"ingredient_id":"%s","qty":5,"reason_code":"hong"}]}')$q$, a, f->>'other', dau),
                   'người phụ trách ngoài cơ sở bị từ chối', 'không thuộc cơ sở');

  r := fn_post_ingredient_waste(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 6,
         'destroyed_by', staff, 'responsible_id', owner, 'lines', jsonb_build_array(
           jsonb_build_object('ingredient_id', dau, 'qty', 200, 'reason_code', 'hong'),
           jsonb_build_object('ingredient_id', me, 'qty', 50, 'reason_code', 'qua_han'),
           jsonb_build_object('ingredient_id', chai, 'qty', 2, 'reason_code', 'vo_nut'))));
  wid := (r->>'id')::uuid;
  perform t.eq((select destroyed_by from waste_records where id = wid), staff, 'lưu người hủy');
  perform t.eq((select responsible_id from waste_records where id = wid), owner, 'lưu người phụ trách');
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = a and ingredient_id = dau), before - 200, 'kho trừ 200 g đậu đỏ');
  perform t.eq(c0 - t.stock(a, 'chai_330'), 2::numeric, 'vật tư: kho trừ 2 chai');
  perform t.eq((select sum(amount_vnd)::int from waste_record_lines where waste_id = wid and ingredient_id in (dau, me)),
    (200 * (select cost_per_unit from ingredient_std_costs where ingredient_id = dau order by valid_from desc limit 1)
     + 50 * (select cost_per_unit from ingredient_std_costs where ingredient_id = me order by valid_from desc limit 1))::int, 'tiền hủy theo giá chuẩn');
  perform t.eq((select unit_cost from fn_waste_unit_costs(a, vn_today()) where ingredient_id = dau),
               (select cost_per_unit from ingredient_std_costs where ingredient_id = dau order by valid_from desc limit 1), 'giá ước tính trên màn = giá chuẩn');

  r := fn_post_ingredient_waste(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(),
         'lines', jsonb_build_array(jsonb_build_object('ingredient_id', me, 'qty', 10, 'reason_code', 'roi_vai'))));
  perform t.eq((select destroyed_by from waste_records where id = (r->>'id')::uuid), owner, 'không chọn người hủy: lấy người đang ghi');

  rep := fn_ingredient_waste_report(a, vn_today() - 6, vn_today());
  perform t.ok((rep->>'total')::int > 0, 'báo cáo hủy có các phiếu này');

  perform fn_reverse_ingredient_waste(wid, 'Ghi nhầm');
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = a and ingredient_id = dau), before, 'hoàn tác: kho cộng lại');
  perform t.throws(format('select fn_reverse_ingredient_waste(%L, %L)', wid, 'lần 2'), 'không hoàn tác 2 lần', 'đã hoàn tác');

  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","lines":[{"ingredient_id":"%s","qty":5,"reason_code":"hong"}]}')$q$, a, dau), 'người ngoài không ghi được', 'Chỉ chủ cơ sở');

  -- Ghi cuối ngày: nhân viên ghi hàng hỏng kèm người hủy, người phụ trách
  perform t.login(staff);
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'damage_resp', owner,
        'damage', jsonb_build_array(jsonb_build_object('ingredient_id', chai, 'qty', 1, 'reason_code', 'vo_nut'))));
  perform t.eq((select destroyed_by from waste_records where id = (r->'damage'->>'id')::uuid), staff, 'cuối ngày: người hủy mặc định người đang ghi');
  perform t.eq((select responsible_id from waste_records where id = (r->'damage'->>'id')::uuid), owner, 'cuối ngày: lưu người phụ trách');
end $$;
rollback;
