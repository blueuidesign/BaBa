-- 0202 (Tùng 23/12/2026 10:40): phiếu ẩn không hiện ở danh sách, lịch sử, Cần xử lý; mở thẳng vẫn xem được; hủy ẩn không đổi kho
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ad uuid := (f->>'admin')::uuid; k uuid; ing uuid; r jsonb; v uuid; q0 numeric;
begin
  perform t.login(ad);
  k := fn_create_outlet('Bếp kiểm thử phiếu ẩn', 'KITCHEN');
  select id into ing from ingredients where org_id = (f->>'org')::uuid and grp = 'main' and unit = 'g' and status = 'active' order by code limit 1;
  r := fn_send_transfer(jsonb_build_object('from_outlet', a, 'to_outlet', k, 'lines', jsonb_build_array(jsonb_build_object('ingredient_id', ing, 'qty', 100))));
  v := (r->>'id')::uuid;
  q0 := (select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = ing);
  perform t.eq(jsonb_array_length(fn_stock_transfers(k)), 1, 'phiếu thường: bếp thấy');
  perform t.ok((select count(*) from jsonb_array_elements(fn_history(a, vn_today(), vn_today())) h where h->>'kind' = 'transfer') = 1, 'phiếu thường: có trong lịch sử');
  perform t.logout();

  insert into stock_transfer_events (transfer_id, kind, note, created_by) values (v, 'cancelled', 'Kiểm thử', ad);
  update stock_transfers set hidden = true where id = v;

  perform t.login(ad);
  perform t.eq(jsonb_array_length(fn_stock_transfers(k)), 0, 'phiếu ẩn: bếp không thấy');
  perform t.eq(jsonb_array_length(fn_stock_transfers(a)), 0, 'phiếu ẩn: chi nhánh không thấy');
  perform t.eq(fn_stock_transfers(k, null, v)->0->>'state', 'cancelled', 'mở thẳng bằng đường dẫn cũ vẫn xem được, ghi đã hủy');
  perform t.ok((select count(*) from jsonb_array_elements(fn_history(a, vn_today(), vn_today())) h where h->>'kind' = 'transfer') = 0, 'phiếu ẩn: không có trong lịch sử');
  begin
    perform fn_receive_transfer(jsonb_build_object('transfer_id', v));
    raise exception 'SAI: nhận được phiếu đã hủy';
  exception when others then if sqlerrm like 'SAI%' then raise; end if; end;
  perform t.logout();
  perform t.eq((select sum(qty_delta) from stock_movements where outlet_id = a and ingredient_id = ing), q0, 'kho chi nhánh không đổi');
end $$;
rollback;
