-- Bàn giao tiền mặt (0088): mặc định để lại 200k; không bắt giao mỗi ngày; chủ nhận đủ, thiếu; đổi thành chưa nhận phải có lý do;
-- nhân viên không tự xác nhận; chủ tự bán ghi nhận luôn; sổ chỉ thêm; người ngoài không thấy
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb; h uuid; h2 uuid; x jsonb; l jsonb;
begin
  perform t.eq(cash_keep_default(a), 200000, 'mặc định để lại 200.000');
  perform t.login((f->>'staff')::uuid);

  -- Chưa ghi cuối ngày, không nhập số trong két: chặn
  perform t.throws(format($q$select fn_declare_cash_handover('{"outlet_id":"%s","client_id":"%s"}')$q$, a, gen_random_uuid()), 'chưa có số tiền trong két bị chặn', 'Ghi cuối ngày trước');
  -- 0150 (Tùng 11/12 09:04): nhân viên chưa ghi cuối ngày thì không giao được, kể cả tự gõ số trong két
  perform t.throws(format($q$select fn_declare_cash_handover('{"outlet_id":"%s","client_id":"%s","box_vnd":300000}')$q$, a, gen_random_uuid()), 'nhân viên chưa ghi cuối ngày không giao tiền được', 'Ghi cuối ngày trước');
  -- Ghi cuối ngày đếm 431.000 rồi báo giao: mặc định để lại 200.000, giao 231.000
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_diff_reason', 'Không rõ', 'cash_counted_vnd', 431000));
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid()));
  h := (r->>'id')::uuid;
  perform t.eq((r->>'keep_vnd')::int, 200000, 'để lại 200.000');
  perform t.eq((r->>'declared_vnd')::int, 231000, 'giao 231.000');
  perform t.eq(r->>'state', 'pending', 'chờ chủ nhận');
  perform t.throws(format($q$select fn_declare_cash_handover('{"outlet_id":"%s","client_id":"%s"}')$q$, a, gen_random_uuid()), 'một ngày chỉ một lần báo giao còn hiệu lực', 'đã báo giao');
  -- Nhân viên không tự xác nhận, không đổi trạng thái
  perform t.throws(format($q$select fn_confirm_cash_handover('{"handover_id":"%s"}')$q$, h), 'nhân viên không xác nhận nhận tiền', 'chủ cơ sở');
  -- Không ghi thẳng vào bảng
  set local role authenticated;
  perform t.throws(format($q$insert into cash_handover_events (handover_id, kind, received_vnd) values ('%s', 'received', 231000)$q$, h), 'không ghi thẳng vào lịch sử');
  update cash_handovers set declared_vnd = 0, keep_vnd = box_vnd where id = h;
  delete from cash_handovers where id = h;
  reset role;
  perform t.eq((select declared_vnd from cash_handovers where id = h), 231000, 'sửa, xóa thẳng lần báo giao không có tác dụng');

  -- Chủ nhận thiếu: bắt buộc ghi chú
  perform t.login((f->>'owner')::uuid);
  perform t.throws(format($q$select fn_confirm_cash_handover('{"handover_id":"%s","received_vnd":221000}')$q$, h), 'nhận thiếu mà không ghi chú bị chặn', 'Ghi chú');
  x := fn_confirm_cash_handover(jsonb_build_object('handover_id', h, 'client_id', gen_random_uuid(), 'received_vnd', 221000, 'note', 'thiếu 1 tờ 10k'));
  perform t.eq(x->>'kind', 'short', 'ghi là nhận thiếu');
  perform t.eq((x->>'diff_vnd')::int, -10000, 'thiếu 10.000');
  perform t.throws(format($q$select fn_confirm_cash_handover('{"handover_id":"%s"}')$q$, h), 'đã nhận rồi thì không nhận lần nữa', 'chờ nhận');
  -- Đổi thành chưa nhận: phải có lý do; sau đó nhận lại đủ
  perform t.throws(format($q$select fn_unreceive_cash_handover('{"handover_id":"%s"}')$q$, h), 'đổi thành chưa nhận thiếu lý do bị chặn', 'lý do');
  perform fn_unreceive_cash_handover(jsonb_build_object('handover_id', h, 'reason', 'bấm nhầm'));
  x := fn_confirm_cash_handover(jsonb_build_object('handover_id', h));
  perform t.eq(x->>'kind', 'received', 'nhận lại đủ');
  perform t.eq((select count(*)::int from cash_handover_events where handover_id = h), 3, 'lịch sử giữ đủ 3 lần bấm');
  perform t.throws(format($q$select fn_cancel_cash_handover('{"handover_id":"%s"}')$q$, h), 'đã nhận thì không hủy lần báo', 'đã nhận');

  l := fn_cash_handovers(a, null, null);
  perform t.eq(jsonb_array_length(l), 1, 'danh sách có 1 lần giao');
  perform t.eq(l->0->>'state', 'received', 'trạng thái mới nhất là đã nhận');
  perform t.eq(jsonb_array_length(l->0->'events'), 3, 'danh sách kèm lịch sử');

  -- Chủ tự đứng bán, ngày hôm qua, nhập số trong két: ghi nhận luôn
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 1, 'box_vnd', 505000));
  perform t.eq(r->>'state', 'received', 'chủ tự bán: nhận luôn');
  perform t.eq((r->>'declared_vnd')::int, 305000, 'chủ lấy 305.000');
  -- Hôm nay chưa giao: để lại hết, không cần ai xác nhận, hủy được
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 2, 'box_vnd', 372000, 'keep_vnd', 372000));
  h2 := (r->>'id')::uuid;
  perform t.eq(r->>'state', 'skipped', 'để lại hết: chưa giao');
  perform fn_cancel_cash_handover(jsonb_build_object('handover_id', h2));
  perform t.eq(_cash_handover_state(h2), 'cancelled', 'hủy lần báo chưa giao');
  perform t.throws(format($q$select fn_declare_cash_handover('{"outlet_id":"%s","client_id":"%s","business_date":"%s","box_vnd":100000,"keep_vnd":150000}')$q$, a, gen_random_uuid(), vn_today() - 3),
                   'để lại nhiều hơn tiền trong két bị chặn', 'nhiều hơn');

  -- Nhân viên chỉ báo cho hôm nay
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format($q$select fn_declare_cash_handover('{"outlet_id":"%s","client_id":"%s","business_date":"%s","box_vnd":100000}')$q$, a, gen_random_uuid(), vn_today() - 4),
                   'nhân viên không báo giao cho ngày khác', 'hôm nay');
  perform t.throws($q$select fn_set_cash_keep(100000)$q$, 'nhân viên không đổi số để lại', 'admin');

  -- Người ngoài không thấy gì
  perform t.login((f->>'other')::uuid);
  perform t.eq(jsonb_array_length(fn_cash_handovers(null, null, null)), 0, 'người ngoài không thấy lần giao nào');
  set local role authenticated;
  perform t.eq((select count(*)::int from cash_handovers), 0, 'RLS: người ngoài không đọc được bảng');
  reset role;

  -- Admin đổi số để lại
  perform t.login((f->>'admin')::uuid);
  perform fn_set_cash_keep(300000);
  perform t.eq(cash_keep_default(a), 300000, 'admin đổi số để lại thành 300.000');
end $$;
rollback;
