-- Phiếu chuyển kho (0095): gửi trừ kho nơi gửi, nhận cộng kho nơi nhận, cân lại khác thì chủ chốt, hủy phiếu chưa nhận, phân quyền
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; r jsonb; tid uuid; l1 uuid; l2 uuid;
  i1 uuid; i2 uuid; k uuid := gen_random_uuid(); n int;
  bal numeric;
begin
  select id into i1 from ingredients where org_id = (f->>'org')::uuid and unit = 'g' order by code limit 1;
  select id into i2 from ingredients where org_id = (f->>'org')::uuid and unit = 'g' and id <> i1 order by code limit 1;

  -- Người lạ không lập được phiếu; nhân viên cơ sở A lập được, không cần có quyền ở nơi nhận
  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_send_transfer('{"from_outlet":"%s","to_outlet":"%s","lines":[{"ingredient_id":"%s","qty":100}]}')$q$, a, b, i1), 'người lạ không lập phiếu', 'không có quyền');
  perform t.login((f->>'staff')::uuid);
  perform t.ok(jsonb_array_length(fn_transfer_targets(a)) >= 1, 'chọn được nơi nhận trong chuỗi');
  perform t.throws(format($q$select fn_send_transfer('{"from_outlet":"%s","to_outlet":"%s","lines":[]}')$q$, a, b), 'phiếu phải có dòng hàng', 'chưa có dòng');
  perform t.throws(format($q$select fn_send_transfer('{"from_outlet":"%s","to_outlet":"%s","lines":[{"ingredient_id":"%s","qty":-5}]}')$q$, a, b, i1), 'không nhận số âm', 'số dương');
  perform t.throws(format($q$select fn_send_transfer('{"from_outlet":"%s","to_outlet":"%s","lines":[{"ingredient_id":"%s","qty":5}]}')$q$, a, a, i1), 'nơi nhận phải khác nơi gửi', 'cơ sở khác');

  r := fn_send_transfer(jsonb_build_object('from_outlet', a, 'to_outlet', b, 'client_id', k, 'lines', jsonb_build_array(
    jsonb_build_object('ingredient_id', i1, 'qty', 590, 'cooked_on', vn_today()), jsonb_build_object('ingredient_id', i2, 'qty', 360))));
  tid := (r->>'id')::uuid;
  perform t.ok(r->>'code' like 'PG-%-01', 'mã phiếu đầu tiên trong ngày');
  perform t.ok((fn_send_transfer(jsonb_build_object('from_outlet', a, 'to_outlet', b, 'client_id', k, 'lines', '[]'::jsonb))->>'duplicate')::boolean, 'gửi lại cùng client_id không tạo phiếu mới');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ingredient_id = i1 and ref_id = tid;
  perform t.eq(bal, -590::numeric, 'gửi: kho nơi gửi trừ ngay');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = b and ref_id = tid;
  perform t.eq(bal, 0::numeric, 'chưa nhận: kho nơi nhận chưa cộng');
  perform t.eq(fn_stock_transfers(a)->0->>'state', 'sent', 'phiếu đang giao');
  perform t.eq(fn_stock_transfers(a)->0->>'direction', 'out', 'ở nơi gửi là phiếu giao đi');
  select id into l1 from stock_transfer_lines where transfer_id = tid and line_no = 1;
  select id into l2 from stock_transfer_lines where transfer_id = tid and line_no = 2;

  -- Người ở nơi gửi không xác nhận nhận hàng thay nơi nhận
  perform t.throws(format($q$select fn_receive_transfer('{"transfer_id":"%s"}')$q$, tid), 'nơi gửi không tự nhận', 'cơ sở nhận');

  -- Chủ (có quyền ở cả A và B) nhận ở B, cân lại dòng 1 ra 575
  perform t.login((f->>'owner')::uuid);
  if not can_access_outlet(b) then
    perform t.logout();
    insert into memberships (user_id, outlet_id, role, status) values ((f->>'owner')::uuid, b, 'owner', 'active');
    perform t.login((f->>'owner')::uuid);
  end if;
  r := fn_receive_transfer(jsonb_build_object('transfer_id', tid, 'checks', jsonb_build_array(jsonb_build_object('line_id', l1, 'qty', 575), jsonb_build_object('line_id', l2, 'qty', 360))));
  perform t.eq((r->>'reweighed')::int, 1, 'một dòng cân lại khác số phiếu');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = b and ingredient_id = i1 and ref_id = tid;
  perform t.eq(bal, 590::numeric, 'trong lúc chờ chốt: kho nơi nhận ghi theo số phiếu');
  perform t.ok((select expires_at from stock_movements where outlet_id = b and ingredient_id = i1 and ref_id = tid) = vn_today() + 2, 'đồ nấu hôm nay bán được tới hết ngày kia');
  perform t.eq(fn_stock_transfers(b)->0->>'state', 'disputed', 'phiếu chờ chủ chốt');
  perform t.throws(format($q$select fn_receive_transfer('{"transfer_id":"%s"}')$q$, tid), 'không nhận hai lần', 'đã được nhận');
  perform t.throws(format($q$select fn_cancel_transfer('{"transfer_id":"%s","note":"x"}')$q$, tid), 'đã nhận thì không hủy', 'không hủy được');

  -- Chốt: nhân viên không chốt được; chủ lấy số chi nhánh thì kho chi nhánh chỉnh −15
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format($q$select fn_resolve_transfer_line('{"line_id":"%s","chosen":"receiver"}')$q$, l1), 'nhân viên không chốt', 'Chỉ chủ cơ sở');
  perform t.login((f->>'owner')::uuid);
  perform t.throws(format($q$select fn_resolve_transfer_line('{"line_id":"%s","chosen":"receiver"}')$q$, l2), 'dòng không cân lại thì không có gì để chốt', 'không có số cân lại');
  r := fn_resolve_transfer_line(jsonb_build_object('line_id', l1, 'chosen', 'receiver', 'note', 'Bếp cân thiếu'));
  perform t.eq(r->>'state', 'received', 'chốt xong thì phiếu hoàn tất');
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = b and ingredient_id = i1 and ref_id = tid;
  perform t.eq(bal, 575::numeric, 'lấy số chi nhánh: kho chi nhánh về đúng số đã cân');
  perform t.throws(format($q$select fn_resolve_transfer_line('{"line_id":"%s","chosen":"sender"}')$q$, l1), 'không chốt hai lần', 'đã chốt');
  perform t.eq((fn_stock_transfers(b, null, tid)->0->'lines'->0->>'final_qty')::numeric, 575::numeric, 'phiếu hiện số đã chốt');

  -- Hủy phiếu chưa nhận: phải có lý do, kho nơi gửi cộng lại
  perform t.login((f->>'staff')::uuid);
  r := fn_send_transfer(jsonb_build_object('from_outlet', a, 'to_outlet', b, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', i2, 'qty', 200))));
  perform t.ok(r->>'code' like 'PG-%-02', 'mã phiếu tăng dần trong ngày');
  perform t.throws(format($q$select fn_cancel_transfer('{"transfer_id":"%s","note":" "}')$q$, r->>'id'), 'hủy phải có lý do', 'lý do');
  perform fn_cancel_transfer(jsonb_build_object('transfer_id', r->>'id', 'note', 'Lập nhầm'));
  select coalesce(sum(qty_delta), 0) into bal from stock_movements where outlet_id = a and ref_id = (r->>'id')::uuid;
  perform t.eq(bal, 0::numeric, 'hủy: kho nơi gửi cộng lại đủ');
  perform t.eq(fn_stock_transfers(a, null, (r->>'id')::uuid)->0->>'state', 'cancelled', 'phiếu ở trạng thái đã hủy');

  select count(*) into n from notifications where dedupe_key = 'transfer-sent-' || tid and outlet_id = b;
  perform t.eq(n, 1, 'nơi nhận được báo khi có phiếu gửi tới');

  -- Không ghi thẳng vào bảng
  set local role authenticated;
  begin
    insert into stock_transfer_events (transfer_id, kind, created_by) values (tid, 'cancelled', (f->>'staff')::uuid);
    raise exception 'KHÔNG ĐƯỢC TỚI ĐÂY';
  exception when insufficient_privilege then null; end;
  reset role;
  perform t.logout();
end $$;
rollback;
