-- 0212 Chủ đổi khoản ghi sau thành trước khi kiểm tiền (việc 24; Tùng 24/12 10:38–11:06; SD27–SD36).
begin;
create function t.don(a uuid, p_qty int, p_pay text, p_at timestamptz) returns uuid language plpgsql as $$
declare o uuid;
begin
  o := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', p_pay, 'lines',
         jsonb_build_array(jsonb_build_object('product_id', t.product('md'), 'qty', p_qty)))) ->> 'id')::uuid; -- 15.000 một phần
  update orders set created_at = p_at, placed_at = p_at where id = o; return o;
end $$;
create function t.dem(a uuid, p_counted int, p_topup int default 0) returns uuid language plpgsql as $$
declare v uuid;
begin
  v := (fn_post_day_end(jsonb_strip_nulls(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', p_counted,
         'cash_topup_vnd', nullif(p_topup, 0), 'cash_diff_reason', 'Không rõ')))->>'id')::uuid;
  update day_ends set created_at = now() - interval '1 hour' where id = v; return v;
end $$;
create function t.net(d uuid) returns int language sql as $$ select net from _cash_calc(d) $$;
create function t.ket(a uuid) returns int language sql as $$ select ((x->>'counted_vnd')::int + (x->>'topup_vnd')::int + (x->>'delta_vnd')::int) from _cash_after_count(a, vn_today()) x $$;
create function t.doi(k text, i uuid, b boolean) returns jsonb language sql as $$ select fn_mark_cash_timing(jsonb_build_object('kind', k, 'id', i, 'before_count', b, 'client_id', gen_random_uuid())) $$;
create function t.xong() returns void language plpgsql as $$ begin raise exception 'xong' using errcode = 'P0099'; end $$;

do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; s uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; ad uuid := (f->>'admin')::uuid;
        d uuid; o uuid; o2 uuid; r jsonb; i jsonb; h uuid; c record; e uuid; cl uuid; cat uuid; m2 jsonb;
        truoc timestamptz := now() - interval '3 hours'; sau timestamptz := now() - interval '30 minutes';
begin
  select x.id into cat from expense_categories x where x.org_id = (f->>'org')::uuid and x.code = 'khac' and x.valid_to is null limit 1;
  insert into org_cash_settings (org_id) values ((f->>'org')::uuid) on conflict do nothing;
  update org_cash_settings set expense_cash_source_on = true, late_ask_on = true;
  m2 := jsonb_build_array(jsonb_build_object('product_id', t.product('md'), 'qty', 2));

  -- Ca Gò Dầu 10/12: đếm thừa 32.000, đơn 30.000 bán trước, đánh dấu tiền mặt sau
  begin
    perform t.login(s); perform t.don(a, 4, 'cash', truoc); o := t.don(a, 2, null, truoc); d := t.dem(a, 92000);
    perform fn_set_order_info(p_order => o, p_payment => 'cash');
    perform t.eq(t.net(d), 32000, 'thừa 32.000'); perform t.eq(t.ket(a), 122000, 'két cộng thêm 30.000');
    i := fn_cash_timing('order', o);
    perform t.eq((i->>'amount_vnd')::int, 30000, 'thẻ: tiền của đơn'); perform t.eq(i->>'what', 'marked', 'thẻ: đánh dấu muộn'); perform t.eq((i->>'before')::boolean, false, 'đang là sau');
    perform t.eq((i->>'can_change')::boolean, false, 'nhân viên không đổi được');
    perform t.throws(format('select t.doi(''order'', %L, true)', o), 'nhân viên bị chặn', '%Chỉ chủ cơ sở đổi được%');
    perform t.login(ow); i := fn_cash_timing('order', o);
    perform t.eq((i->>'can_change')::boolean, true, 'chủ đổi được'); perform t.eq((i->>'before_net_vnd')::int, 2000, 'xem trước: còn thừa 2.000'); perform t.eq((i->>'after_net_vnd')::int, 32000, 'xem trước: để nguyên');
    cl := gen_random_uuid(); r := jsonb_build_object('kind', 'order', 'id', o, 'before_count', true, 'client_id', cl);
    perform fn_mark_cash_timing(r); perform t.eq((fn_mark_cash_timing(r)->>'duplicate')::boolean, true, 'gửi lại không trùng');
    perform t.eq((select count(*)::int from cash_timing_marks), 1, 'một dấu');
    perform t.eq(t.net(d), 2000, 'còn thừa 2.000'); perform t.eq(t.ket(a), 92000, 'két đúng bằng số đếm được');
    perform t.eq((_cash_after_count(a, vn_today())->>'pending_vnd')::int, 0, 'không còn khoản sau khi đếm');
    perform t.eq((_cash_after_count(a, vn_today())->>'diff_at_count_vnd')::int, 2000, 'lệch lúc đếm ở báo cáo ngày');
    perform t.eq((_cash_after_count(a, vn_today())->'unpaid_at_count'->>'n')::int, 0, 'đơn đã đổi không còn ghi là chưa nhận tiền lúc đếm');
    perform t.eq((_cash_fix(a, vn_today())->>'expected_cash_vnd')::int, 30000, 'app cộng vào bán tiền mặt lúc đếm');
    perform t.ok(_late_text(d) like 'Trước khi đổi thừa 32.000% đổi đơn #2 30.000% thành trước khi kiểm', 'chữ ở Cần xử lý: ' || coalesce(_late_text(d), 'null'));
    perform t.eq((fn_shrinkage(vn_today(), vn_today(), a)->>'cash_diff')::int, 2000, 'hao hụt theo số mới');
    perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%két thừa 2.000%') and not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%lệch đổi sau khi sửa%' or x->>'title' like '%chưa đếm%'), 'Cần xử lý theo số mới, không báo sửa lịch sử');
    -- Nhân viên xem
    perform t.login(s); i := fn_cash_timing('order', o); perform t.eq((i->>'before')::boolean, true, 'nhân viên thấy đã đổi'); perform t.ok(i->>'by' is not null, 'thấy ai đổi');
    -- Sửa đơn: dấu đi theo đơn mới, tiền tính lại
    r := fn_edit_order(o, jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('product_id', t.product('md'), 'qty', 1)), 'payment_method', 'cash'), 'Ghi nhầm'); o2 := (r->>'id')::uuid;
    perform t.eq(t.net(d), 17000, 'đơn còn 15.000, vẫn là trước'); perform t.eq(t.ket(a), 92000, 'két vẫn bằng số đếm');
    perform t.ok(fn_cash_timing('order', o) is null, 'đơn cũ đã sửa: không có nút'); perform t.eq((fn_cash_timing('order', o2)->>'before')::boolean, true, 'đơn mới giữ dấu');
    -- Đổi lại
    perform t.login(ow); perform t.doi('order', o2, false); perform t.eq(t.net(d), 32000, 'đổi lại: thừa 32.000'); perform t.eq(t.ket(a), 107000, 'đổi lại: két cộng 15.000');
    perform t.eq((select count(*)::int from cash_timing_marks), 2, 'lịch sử đủ hai lần đổi');
    perform t.doi('order', o2, true); perform fn_reverse_order(o2, 'Khách không lấy'); perform t.eq(t.net(d), 32000, 'hủy đơn: hết phần của đơn'); perform t.eq(t.ket(a), 92000, 'hủy đơn: két');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Sửa đơn có trước lúc đếm: chọn trước/sau ngay lúc lưu; và đổi mà không sửa món
  begin
    perform t.login(s); o := t.don(a, 4, 'cash', truoc); d := t.dem(a, 30000); perform t.eq(t.net(d), -30000, 'thiếu 30.000 vì đơn ghi sai');
    perform t.login(ow); perform t.ok(fn_cash_timing('order', o) is null, 'đơn ghi trước lúc đếm: không có nút');
    i := fn_cash_timing('order', o, 30000); perform t.eq((i->>'amount_vnd')::int, -30000, 'xem trước lúc sửa: tiền mặt giảm 30.000'); perform t.eq((i->>'before_net_vnd')::int, 0, 'chọn Trước thì khớp');
    r := fn_edit_order(o, jsonb_build_object('lines', m2, 'payment_method', 'cash', 'before_count', true)); o2 := (r->>'id')::uuid;
    perform t.eq(t.net(d), 0, 'lưu một lần: khớp'); perform t.eq(t.ket(a), 30000, 'két 30.000');
    i := fn_cash_timing('order', o2); perform t.eq(i->>'what', 'edit', 'loại: sửa đơn');
    i := fn_cash_timing('order', o2, 30000); perform t.eq((i->>'after_net_vnd')::int, -30000, 'mở sửa, không đổi món: xem trước Sau');
    perform t.doi('order', o2, false); perform t.eq(t.net(d), -30000, 'chỉ đổi trước/sau'); perform t.eq(t.ket(a), 0, 'két trừ 30.000');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;
  -- Nhân viên sửa đơn gửi kèm before_count: bị chặn
  begin
    perform t.login(s); o := t.don(a, 4, 'cash', truoc); d := t.dem(a, 30000);
    perform t.throws(format('select fn_edit_order(%L, %L::jsonb)', o, jsonb_build_object('lines', m2, 'payment_method', 'cash', 'before_count', true)), 'nhân viên không chọn được lúc sửa đơn', '%Chỉ chủ cơ sở%');
    perform fn_edit_order(o, jsonb_build_object('lines', m2, 'payment_method', 'cash')); perform t.eq(t.net(d), -30000, 'nhân viên sửa: tính là sau');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Hủy đơn tiền mặt sau lúc đếm; đơn ghi bù
  begin
    perform t.login(s); perform t.don(a, 4, 'cash', truoc); o := t.don(a, 1, 'cash', truoc); d := t.dem(a, 60000); perform fn_reverse_order(o, 'Khách trả lại');
    perform t.eq(t.net(d), -15000, 'thiếu 15.000'); perform t.login(ow); perform t.eq(fn_cash_timing('order', o)->>'what', 'cancel', 'loại: hủy');
    perform t.doi('order', o, true); perform t.eq(t.net(d), 0, 'đã trả tiền trước lúc kiểm: khớp'); perform t.eq(t.ket(a), 60000, 'két 60.000');
    o := t.don(a, 1, 'cash', sau); perform t.eq(t.ket(a), 75000, 'đơn ghi bù'); perform t.eq(fn_cash_timing('order', o)->>'what', 'new', 'loại: ghi sau');
    perform t.doi('order', o, true); perform t.eq(t.net(d), -15000, 'ghi bù là trước: thiếu 15.000, vẫn cho lưu'); perform t.eq(t.ket(a), 60000, 'két không cộng thêm');
    o := t.don(a, 1, 'transfer', sau); perform t.ok(fn_cash_timing('order', o) is null, 'chuyển khoản: không có nút');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Nhân viên giao chủ, ghi sau lúc kiểm (SD31); bàn giao cuối ca không có nút
  begin
    perform t.login(s); perform t.don(a, 8, 'cash', truoc); d := t.dem(a, 20000); perform t.eq(t.net(d), -100000, 'thiếu 100.000 vì đã đưa chủ');
    -- Két chỉ còn 20.000 nên ghi một chiều 100.000 bị chặn như cũ
    perform t.throws(format('select fn_declare_cash_handover(%L::jsonb)', jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 100000)), 'giao nhiều hơn két', '%nhiều hơn tiền đang có%');
    h := (fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 15000))->>'id')::uuid;
    i := fn_cash_timing('handover', h); perform t.eq((i->>'amount_vnd')::int, -15000, 'giao chủ: két giảm'); perform t.eq((i->>'before_net_vnd')::int, -85000, 'xem trước');
    perform t.login(ow); perform t.doi('handover', h, true); perform t.eq(t.net(d), -85000, 'giao trước lúc kiểm: thiếu 85.000');
    perform t.eq((_cash_fix(a, vn_today())->>'cash_taken_vnd')::int, 15000, 'vào dòng Giao chủ trong ca'); perform t.eq(t.ket(a), 20000, 'phần sau khi đếm không đổi');
    perform t.eq((select (x->>'in_shift')::boolean from jsonb_array_elements(fn_cash_handovers(a)) x where (x->>'id')::uuid = h), true, 'app coi như giao giữa ca');
    perform t.ok(_cash_after_count(a, vn_today())->>'handover_at' is null, 'không tính là lần bàn giao sau khi đếm');
    -- Sửa lần giao: dấu đi theo
    r := fn_edit_cash_handover(jsonb_build_object('id', h, 'client_id', gen_random_uuid(), 'reason', 'Gõ nhầm', 'box_vnd', 20000, 'keep_vnd', 10000)); h := (r->>'id')::uuid;
    perform t.eq(t.net(d), -90000, 'sửa còn 10.000: thiếu 90.000'); perform t.eq((fn_cash_timing('handover', h)->>'before')::boolean, true, 'bản sửa giữ dấu');
    -- Bàn giao cuối ca: đủ 20.000 trong két, lần giao trước không bị trừ nữa
    perform t.login(s); r := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 20000, 'keep_vnd', 0));
    perform t.eq((select box_avail_vnd from cash_handovers where id = (r->>'id')::uuid), 20000, 'bàn giao: trong két có 20.000'); perform t.eq(_handover_avail((r->>'id')::uuid), 20000, 'tính lại cũng 20.000');
    perform t.ok(fn_cash_timing('handover', (r->>'id')::uuid) is null, 'bàn giao cuối ca: không có nút');
    -- Đếm lại sau đó: lần giao nằm trong số chụp, không tính hai lần
    perform t.login(ow); perform fn_cancel_cash_record(jsonb_build_object('kind', 'handover', 'id', h, 'reason', 'Ghi thử', 'client_id', gen_random_uuid()));
    perform t.eq(t.net(d), -100000, 'hủy lần giao: thiếu lại 100.000');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Chủ giao chi nhánh (SD32)
  begin
    perform t.login(s); perform t.don(a, 4, 'cash', truoc); d := t.dem(a, 110000); perform t.eq(t.net(d), 50000, 'thừa 50.000');
    perform t.login(ow); perform fn_post_cash_give(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 50000, 'business_date', vn_today()));
    select id into h from cash_gives where outlet_id = a; perform t.eq(t.ket(a), 160000, 'cộng sau khi đếm');
    perform t.doi('give', h, true); perform t.eq(t.net(d), 0, 'đưa trước lúc kiểm: khớp'); perform t.eq(t.ket(a), 110000, 'két 110.000');
    perform t.eq((_cash_fix(a, vn_today())->>'cash_given_vnd')::int, 50000, 'vào dòng Chủ giao trong ca'); perform t.eq((fn_cash_gives(a, vn_today(), vn_today())->0->>'before_count')::boolean, true, 'app biết để không cộng két');
    perform t.doi('give', h, false); perform t.eq(t.ket(a), 160000, 'đổi lại');
    update day_ends set created_at = now() - interval '8 days', business_date = vn_today() - 8 where id = d; update cash_gives set business_date = vn_today() - 8, created_at = now() - interval '7 days' where id = h; update cash_timing_marks set business_date = vn_today() - 8;
    perform t.throws(format('select t.doi(''give'', %L, true)', h), 'quá 7 ngày', '%');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Quá 7 ngày (đơn)
  begin
    perform t.login(ow); o := t.don(a, 1, 'cash', sau); d := t.dem(a, 0);
    update orders set business_date = vn_today() - 8 where id = o; update day_ends set business_date = vn_today() - 8 where id = d;
    perform t.eq((fn_cash_timing('order', o)->>'can_change')::boolean, false, 'quá 7 ngày: thẻ chỉ xem'); perform t.throws(format('select t.doi(''order'', %L, true)', o), 'quá 7 ngày thì chặn', '%quá 7 ngày%');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Đã bù tiền thiếu, chưa bàn giao: đổi xong thì phần bù dư lấy lại từ két; đã bàn giao thì chủ trả
  begin
    perform t.login(s); perform t.don(a, 4, 'cash', truoc); o := t.don(a, 1, 'cash', truoc); d := t.dem(a, 60000, 15000); perform fn_reverse_order(o, 'Khách trả lại');
    perform t.eq(t.net(d), 0, 'đã bù đủ'); perform t.login(ow); i := fn_cash_timing('order', o); perform t.eq((i->>'excess_vnd')::int, 15000, 'xem trước: bù dư 15.000'); perform t.eq((i->>'from_owner')::boolean, false, 'lấy lại từ két');
    r := t.doi('order', o, true); perform t.eq((r->>'back_vnd')::int, 15000, 'lấy lại 15.000'); perform t.eq(t.net(d), 0, 'khớp'); perform t.eq(t.ket(a), 60000, 'két 60.000');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;
  begin
    perform t.login(s); perform t.don(a, 4, 'cash', truoc); o := t.don(a, 1, 'cash', truoc); d := t.dem(a, 60000, 15000);
    perform fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 75000, 'keep_vnd', 0)); perform fn_reverse_order(o, 'Khách trả lại');
    perform t.login(ow); r := t.doi('order', o, true); perform t.eq((r->>'due_vnd')::int, 15000, 'đã bàn giao: chủ cần trả 15.000'); perform t.eq(jsonb_array_length(fn_topup_due(a, vn_today())->'marks'), 1, 'màn trả bù biết vì khoản nào');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Khoản chi (SD33, SD35): nhân viên không bị hỏi, luôn là sau; app không tự gửi được before_keep; chủ đổi được cả khoản cũ chưa có câu trả lời
  begin
    perform t.login(s); perform t.don(a, 4, 'cash', truoc); d := t.dem(a, 10000);
    i := fn_before_count_info(a, vn_today(), 50000); perform t.eq((i->>'can_pick')::boolean, false, 'nhân viên: chỉ nhắc');
    r := jsonb_build_object('outlet_id', a, 'amount_vnd', 50000, 'spent_on', vn_today(), 'item_name', 'Dây gai', 'cash_source', 'till', 'category_id', cat);
    e := (fn_post_expense_v2(r || jsonb_build_object('client_id', gen_random_uuid()))->>'id')::uuid; perform t.eq((select before_count from expenses where id = e), false, 'không gửi câu trả lời: là sau');
    perform fn_reverse_expense(e, 'Thử'); e := (fn_post_expense_v2(r || jsonb_build_object('client_id', gen_random_uuid(), 'before_count', true))->>'id')::uuid; perform t.eq((select before_count from expenses where id = e), false, 'bản app cũ gửi Trước: vẫn là sau');
    perform fn_reverse_expense(e, 'Thử'); e := (fn_post_expense_v2(r || jsonb_build_object('client_id', gen_random_uuid(), 'before_count', true, 'before_keep', true))->>'id')::uuid; perform t.eq((select before_count from expenses where id = e), false, 'gửi before_keep cũng không qua được');
    update expenses set before_count = null where id = e; -- khoản ghi trước khi có câu hỏi
    perform t.login(ow); i := fn_before_count_info(a, vn_today(), 50000, e); perform t.eq((i->>'can_pick')::boolean, true, 'chủ: được chọn'); perform t.eq((i->>'answer')::boolean, false, 'khoản cũ: đang là sau'); perform t.eq((i->>'after_net_vnd')::int, 0, 'xem trước khớp');
    e := (fn_edit_expense(e, r - 'outlet_id' || jsonb_build_object('client_id', gen_random_uuid(), 'before_count', true))->>'id')::uuid; perform t.eq(t.net(d), 0, 'chỉ đổi trước/sau, số tiền giữ nguyên: khớp');
    perform t.eq(t.ket(a), 10000, 'két 10.000'); update expenses set created_by = s where id = e;
    perform t.login(s); e := (fn_edit_expense(e, r - 'outlet_id' || jsonb_build_object('client_id', gen_random_uuid(), 'amount_vnd', 45000, 'before_count', false))->>'id')::uuid;
    perform t.eq((select before_count from expenses where id = e), true, 'nhân viên sửa số tiền: giữ dấu của chủ'); perform t.eq(t.net(d), -5000, 'thiếu 5.000');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;

  -- Tắt cờ thì không có gì để đổi
  begin
    perform t.login(ow); d := t.dem(a, 0); o := t.don(a, 1, 'cash', sau); perform t.ok(fn_cash_timing('order', o) is not null, 'cờ bật'); update org_cash_settings set late_ask_on = false; perform t.ok(fn_cash_timing('order', o) is null, 'cờ tắt');
    perform t.xong();
  exception when sqlstate 'P0099' then null; end;
end $$;
do $$ begin
  perform t.ok(not has_table_privilege('authenticated', 'public.cash_timing_marks', 'insert'), 'app không ghi thẳng bảng dấu');
  perform t.ok(not has_function_privilege('authenticated', 'public._cash_timing(text, uuid, integer)', 'execute'), 'hàm nội bộ không gọi từ app');
end $$;
rollback;
