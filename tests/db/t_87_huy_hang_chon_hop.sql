-- 0187: Hủy hàng hỏng cân theo hộp: lưu từng lần cân (hộp, số hộp, tổng cân), số trừ kho = tổng cân − hộp × số hộp,
-- chặn số cân nhẹ hơn hộp, chặn tổng các lần cân không khớp số gam; dòng không có lần cân ghi như cũ
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; dau uuid; chai uuid; box uuid; r jsonb; w uuid; d0 numeric;
begin
  select id into dau from ingredients where code = 'dau_do'; select id into chai from ingredients where code = 'chai_330';
  insert into org_boxes (org_id, name, tare_g, outlet_id) select org_id, 'P3 · Hộp inox', 140.2, id from outlets where id = a returning id into box;
  perform t.login((f->>'staff')::uuid);
  d0 := t.stock(a, 'dau_do');

  -- Nhẹ hơn hộp bị chặn (H5)
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","lines":[],"damage":[{"ingredient_id":"%s","qty":1,"reason_code":"hong","cooked":true,"parts":[{"tare":140.2,"n":1,"gross":96.5}]}]}')$q$, a, gen_random_uuid(), dau),
                   'số cân nhẹ hơn hộp bị chặn', 'nhẹ hơn hộp');
  -- Tổng các lần cân không khớp qty bị chặn
  perform t.throws(format($q$select fn_post_ingredient_waste('{"outlet_id":"%s","client_id":"%s","lines":[{"ingredient_id":"%s","qty":50,"reason_code":"hong","parts":[{"tare":140.2,"n":1,"gross":265.8}]}]}')$q$, a, gen_random_uuid(), dau),
                   'tổng lần cân lệch số gam bị chặn', 'không khớp');

  -- Đậu đỏ đã nấu: hộp P3 cân 265,8 + 2 hộp 15,4 cân 112,6 → 125,6 + 81,8 = 207,4 g; 1 chai vỡ không có lần cân
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'damage', jsonb_build_array(
        jsonb_build_object('ingredient_id', dau, 'qty', 207.4, 'reason_code', 'qua_han', 'cooked', true, 'parts', jsonb_build_array(
          jsonb_build_object('box_id', box, 'box_label', 'P3 · Hộp inox', 'tare', 140.2, 'n', 1, 'gross', 265.8),
          jsonb_build_object('box_label', 'Tùy chọn', 'tare', 15.4, 'n', 2, 'gross', 112.6))),
        jsonb_build_object('ingredient_id', chai, 'qty', 1, 'reason_code', 'vo_nut'))));
  w := (r->'damage'->>'id')::uuid;
  perform t.eq((select qty from waste_record_lines where waste_id = w and ingredient_id = dau), 207.4::numeric, 'dòng hủy = tổng các lần cân');
  perform t.eq((select count(*)::int from waste_record_parts where waste_id = w), 2, 'lưu 2 lần cân, chai không có lần cân');
  perform t.eq((select net_qty from waste_record_parts where waste_id = w and seq = 1), 125.6::numeric, 'lần 1 trừ hộp 140,2');
  perform t.eq((select box_id from waste_record_parts where waste_id = w and seq = 1), box, 'lần 1 nhớ hộp');
  perform t.eq((select net_qty from waste_record_parts where waste_id = w and seq = 2), 81.8::numeric, 'lần 2 trừ 2 hộp');
  perform t.eq((select box_count from waste_record_parts where waste_id = w and seq = 2), 2, 'lần 2 hai hộp');
  perform t.ok((select cooked from waste_record_parts where waste_id = w and seq = 1), 'lần cân thuộc dòng đã nấu');
  perform t.eq(t.stock(a, 'dau_do'), d0 - 207.4, 'kho trừ đúng số gam sau khi trừ hộp');
  perform t.eq((select count(*)::int from waste_record_parts), 2, 'nhân viên đọc được lần cân của cơ sở mình');
end $$;
rollback;
