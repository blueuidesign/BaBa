-- Hủy nguyên liệu (0071): nhân viên ghi được, bắt buộc lý do, trừ kho đúng, tính tiền theo giá chuẩn, hoàn tác cộng lại kho; không hủy bao bì
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; dau uuid; me uuid; chai uuid; r jsonb; before numeric; wid uuid; rep jsonb;
begin
  select id into dau from ingredients where code = 'dau_do'; select id into me from ingredients where code = 'me';
  select id into chai from ingredients where code = 'chai_330';
  select coalesce(sum(qty_delta), 0) into before from stock_movements where outlet_id = a and ingredient_id = dau;

  perform t.login((f->>'staff')::uuid);
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","lines":[{"ingredient_id":"%s","qty":200}]}')$q$, a, dau), 'thiếu lý do bị từ chối', 'lý do');
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","reason_code":"khac","lines":[{"ingredient_id":"%s","qty":200}]}')$q$, a, dau), 'Khác mà không ghi chú bị từ chối', 'ghi rõ lý do');
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","reason_code":"moc","lines":[{"ingredient_id":"%s","qty":5}]}')$q$, a, chai), 'không hủy bao bì ở đây', 'Không hủy được');
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","reason_code":"moc","lines":[{"ingredient_id":"%s","qty":0}]}')$q$, a, dau), 'lượng 0 bị từ chối', 'lớn hơn 0');

  r := fn_post_ingredient_waste(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'reason_code', 'moc',
         'lines', jsonb_build_array(jsonb_build_object('ingredient_id', dau, 'qty', 200), jsonb_build_object('ingredient_id', me, 'qty', 50))));
  wid := (r->>'id')::uuid;
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = a and ingredient_id = dau), before - 200, 'nhân viên hủy 200 g đậu đỏ: kho trừ 200');
  perform t.eq((r->>'total_vnd')::int,
    (200 * (select cost_per_unit from ingredient_std_costs where ingredient_id = dau order by valid_from desc limit 1)
     + 50 * (select cost_per_unit from ingredient_std_costs where ingredient_id = me order by valid_from desc limit 1))::int, 'tiền hủy theo giá chuẩn');

  rep := fn_ingredient_waste_report(a, vn_today(), vn_today());
  perform t.eq((rep->>'total')::int, (r->>'total_vnd')::int, 'báo cáo hủy nguyên liệu có khoản này');

  perform fn_reverse_ingredient_waste(wid, 'Ghi nhầm');
  perform t.eq((select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = a and ingredient_id = dau), before, 'hoàn tác: kho cộng lại');
  perform t.eq((fn_ingredient_waste_report(a, vn_today(), vn_today())->>'total')::int, 0, 'hoàn tác: không còn trong báo cáo');
  perform t.throws(format('select fn_reverse_ingredient_waste(%L, %L)', wid, 'lần 2'), 'không hoàn tác 2 lần', 'đã hoàn tác');

  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","reason_code":"moc","lines":[{"ingredient_id":"%s","qty":5}]}')$q$, a, dau), 'người ngoài không ghi được', 'không có quyền');
end $$;
rollback;
