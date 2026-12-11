-- Bàn giao tiền mặt (0088): mặc định để lại 200k; không bắt giao mỗi ngày; chủ nhận đủ, thiếu; đổi thành chưa nhận phải có lý do;
-- nhân viên không tự xác nhận; chủ tự bán ghi nhận luôn; sổ chỉ thêm; người ngoài không thấy
-- 0154: giao giữa ca khi chưa ghi cuối ngày, nhiều lần trong ngày, trừ vào số lẽ ra trong hộp
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb; h uuid; h2 uuid; x jsonb; l jsonb;
begin
  perform t.eq(cash_keep_default(a), 200000, 'mặc định để lại 200.000');
  perform t.login((f->>'staff')::uuid);

  -- 0154 (Tùng 11/12 09:16, 09:22): chưa ghi cuối ngày thì giao giữa ca, chỉ cần số tiền, nhiều lần trong ngày
  perform t.throws(format($q$select fn_declare_cash_handover('{"outlet_id":"%s","client_id":"%s"}')$q$, a, gen_random_uuid()), 'giao giữa ca phải có số tiền', 'Gõ số tiền');
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 70000));
  perform t.eq((r->>'in_shift')::boolean, true, 'chưa ghi cuối ngày: giao giữa ca');
  -- Đếm két đầu ca sau lần giao đầu: lần đó không trừ ở Kiểm tiền (két đầu ca đã thiếu phần đó)
  perform fn_confirm_cash_open(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 300000, 'expected_vnd', 300000));
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 150000));
  perform t.eq(r->>'state', 'pending', 'giao giữa ca: chờ chủ nhận');
  perform t.ok((select body like '%giao giữa ca%' from notifications where outlet_id = a and kind = 'cash_handover' order by created_at desc limit 1), 'báo chủ: giao giữa ca');
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 50000, 'late', true));
  perform t.eq((select recorded_late from cash_handovers where id = (r->>'id')::uuid), true, 'ghi lúc kiểm tiền: đánh dấu ghi muộn');
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 40000));
  perform fn_cancel_cash_handover(jsonb_build_object('handover_id', r->>'id', 'reason', 'ghi nhầm'));
  perform t.eq(_cash_taken(a, vn_today()), 200000, 'giao chủ trong ca: sau lúc đếm két đầu ca, bỏ lần đã hủy');
  -- Ghi cuối ngày: chụp giao chủ trong ca, trừ khỏi số lẽ ra trong hộp
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', 100000));
  perform t.eq((select cash_taken_vnd from day_ends where outlet_id = a and business_date = vn_today() and status = 'active'), 200000, 'bản ghi cuối ngày giữ giao chủ trong ca');
  perform t.eq((select cash_counted_vnd - cash_open_vnd + cash_taken_vnd from day_ends where outlet_id = a and business_date = vn_today() and status = 'active'), 0, 'két 300.000 − giao 200.000 = đếm 100.000: khớp');
  -- Ghi cuối ngày hoàn tác rồi ghi lại với số đếm 431.000 để giao cuối ngày
  perform t.login((f->>'owner')::uuid);
  perform fn_reverse_day_end((select id from day_ends where outlet_id = a and business_date = vn_today() and status = 'active'));
  perform t.login((f->>'staff')::uuid);
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_diff_reason', 'Không rõ', 'cash_counted_vnd', 431000));
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid()));
  h := (r->>'id')::uuid;
  perform t.eq((r->>'in_shift')::boolean, false, 'đã ghi cuối ngày: giao cuối ngày');
  perform t.eq((r->>'keep_vnd')::int, 200000, 'để lại 200.000');
  perform t.eq((r->>'declared_vnd')::int, 231000, 'giao 231.000');
  perform t.eq(r->>'state', 'pending', 'chờ chủ nhận');
  -- Giao thêm sau đó: két còn 200.000
  perform t.throws(format($q$select fn_declare_cash_handover('{"outlet_id":"%s","client_id":"%s","amount_vnd":250000}')$q$, a, gen_random_uuid()), 'giao nhiều hơn két còn bị chặn', 'nhiều hơn');
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 50000));
  perform t.eq((r->>'keep_vnd')::int, 150000, 'giao thêm 50.000: để lại 150.000');
  perform fn_cancel_cash_handover(jsonb_build_object('handover_id', r->>'id'));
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

  l := (select jsonb_agg(e) from jsonb_array_elements(fn_cash_handovers(a, null, null)) e where e->>'id' = h::text);
  perform t.eq(l->0->>'state', 'received', 'trạng thái mới nhất là đã nhận');
  perform t.eq(jsonb_array_length(l->0->'events'), 3, 'danh sách kèm lịch sử');
  perform t.eq(jsonb_array_length(fn_cash_handovers(a, null, null)), 6, 'danh sách có đủ 6 lần giao, kể cả lần đã hủy');

  -- Chủ tự đứng bán, ngày hôm qua chưa ghi cuối ngày: giao giữa ca cho mình, ghi nhận luôn (Tùng 11/12 09:46)
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 1, 'amount_vnd', 305000));
  perform t.eq(r->>'state', 'received', 'chủ tự giao cho mình: nhận luôn');
  perform t.eq((r->>'declared_vnd')::int, 305000, 'chủ tự giao 305.000');
  perform t.throws(format($q$select fn_cancel_cash_handover('{"handover_id":"%s"}')$q$, r->>'id'), 'đã nhận thì không hủy', 'đã nhận');

  -- Nhân viên ghi bù cuối ngày cho ngày trước (chưa ghi cuối ngày): lần giao tính vào đúng ngày đó
  perform t.login((f->>'staff')::uuid);
  r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 4, 'amount_vnd', 100000, 'late', true));
  perform t.eq((select business_date from cash_handovers where id = (r->>'id')::uuid), vn_today() - 4, 'ghi bù: lần giao tính vào ngày đó');
  -- Ngày đã ghi cuối ngày thì nhân viên chỉ giao cho hôm nay
  perform t.login((f->>'owner')::uuid);
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 5, 'lines', '[]'::jsonb, 'cash_diff_reason', 'Không rõ', 'cash_counted_vnd', 100000));
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format($q$select fn_declare_cash_handover('{"outlet_id":"%s","client_id":"%s","business_date":"%s","amount_vnd":10000}')$q$, a, gen_random_uuid(), vn_today() - 5),
                   'nhân viên không báo giao cho ngày đã ghi cuối ngày', 'hôm nay');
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
