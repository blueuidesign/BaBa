-- 0206 Khoản chi từ két ghi sau khi đếm (việc 24; Tùng 23/12 16:52, 17:00; SD01–SD14): hỏi lấy tiền trước hay sau khi đếm.
-- Ca mẫu theo Phan Văn Hớn 21/12: lẽ ra 377.300, đếm 317.000 (thiếu 60.300), nhớ ra Dây gai 60.000 lúc 12:38.
begin;
create function t.ngay(a uuid, p_counted int, p_topup int, p_reason text) returns uuid language plpgsql as $$
declare v uuid; o uuid;
begin
  o := (fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines',
         jsonb_build_array(jsonb_build_object('product_id', t.product('md'), 'qty', 4)))) ->> 'id')::uuid; -- 60.000
  update orders set created_at = now() - interval '3 hours' where outlet_id = a and business_date = vn_today();
  v := (fn_post_day_end(jsonb_strip_nulls(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_counted_vnd', p_counted,
         'cash_topup_vnd', nullif(p_topup, 0), 'cash_diff_reason', p_reason)))->>'id')::uuid;
  update day_ends set created_at = now() - interval '1 hour' where id = v;
  return v;
end $$;
create function t.chi1(a uuid, p_vnd int, p_more jsonb default '{}') returns jsonb language sql as $$
  select fn_post_expense_v2(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', p_vnd, 'spent_on', vn_today(), 'item_name', 'Dây gai buộc card',
    'cash_source', 'till', 'category_id', (select c.id from expense_categories c join outlets o on o.org_id = c.org_id where o.id = a and c.code = 'khac' and c.valid_to is null limit 1)) || p_more)
$$;
-- 0212 (Tùng 24/12 10:46): chỉ chủ chọn được "trước khi đếm", nên khoản Trước ghi bằng tài khoản chủ rồi trả lại người đang đăng nhập
create function t.chi(a uuid, p_vnd int, p_more jsonb default '{}') returns jsonb language plpgsql as $$
declare u uuid := auth.uid(); r jsonb;
begin
  if (p_more->>'before_count')::boolean then perform t.login((select user_id from memberships where outlet_id = a and role = 'owner' limit 1)); end if;
  r := t.chi1(a, p_vnd, p_more); perform t.login(u); update expenses set created_by = u where id = (r->>'id')::uuid; return r;
end $$;
create function t.ket(a uuid) returns int language sql as $$ -- tiền trong két lúc này, chưa bàn giao
  select ((x->>'counted_vnd')::int + (x->>'topup_vnd')::int + (x->>'delta_vnd')::int) from _cash_after_count(a, vn_today()) x
$$;
create function t.viec(p_like text) returns boolean language sql as $$
  select exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where (x->>'title') || ' | ' || coalesce(x->>'sub', '') like p_like)
$$;
create function t.dung(p_label text) returns void language plpgsql as $$ begin raise exception 'xong_%', p_label using errcode = 'P0099'; end $$;

do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; s uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid; d uuid; r jsonb; e uuid; i jsonb; c record; h uuid; p uuid; cat uuid; k uuid;
begin
  select x.id into cat from expense_categories x where x.org_id = (f->>'org')::uuid and x.code = 'khac' and x.valid_to is null limit 1;
  perform t.ok(cat is not null, 'có loại chi Khác');
  insert into org_cash_settings (org_id) values ((f->>'org')::uuid) on conflict do nothing;
  update org_cash_settings set expense_cash_source_on = true;
  -- Cờ tắt: không hỏi, như cũ
  begin
    perform t.login(s); d := t.ngay(a, 9700, 0, 'Không rõ');
    perform t.ok(fn_before_count_info(a, vn_today(), 50000) is null, 'cờ tắt thì không hỏi');
    r := t.chi(a, 50000);
    perform t.ok((select before_count is null from expenses where id = (r->>'id')::uuid), 'cờ tắt: không ghi câu trả lời');
    perform t.eq((_cash_calc(d)).net, -50300, 'cờ tắt: vẫn thiếu như cũ'); perform t.eq(t.ket(a), -40300, 'cờ tắt: két trừ thêm như cũ');
    perform t.eq(_cash_after_count(a, vn_today())->'items'->0->>'name', 'Dây gai buộc card', 'khoản chi sau khi đếm có tên và giờ');
    perform t.dung('tat');
  exception when sqlstate 'P0099' then null; end;
  update org_cash_settings set late_ask_on = true;

  -- Chưa đếm két: không hỏi (T1)
  begin
    perform t.login(s); perform t.ok(fn_before_count_info(a, vn_today(), 50000) is null, 'chưa đếm thì không hỏi'); perform t.chi(a, 5000);
    perform t.dung('chua dem');
  exception when sqlstate 'P0099' then null; end;

  -- Trước khi đếm: thiếu 50.300 thành thiếu 300, két vẫn 9.700
  begin
    perform t.login(s); d := t.ngay(a, 9700, 0, 'Không rõ');
    perform t.login(ow); perform t.throws(format('select t.chi(%L, 50000)', a), 'chủ thiếu câu trả lời thì chặn', '%Chọn lấy tiền ra trước hay sau khi kiểm két%'); perform t.login(s);
    i := fn_before_count_info(a, vn_today(), 50000);
    perform t.eq((i->>'net_vnd')::int, -50300, 'xem trước: đang thiếu'); perform t.eq((i->>'after_net_vnd')::int, -300, 'xem trước: chọn Trước còn thiếu 300');
    perform t.eq((i->>'box_vnd')::int, 9700, 'xem trước: tiền trong két');
    perform t.login(ow); perform t.ok(t.viec('%két thiếu 50.300%'), 'trước khi ghi bù: có ở Cần xử lý'); perform t.login(s);
    r := t.chi(a, 50000, '{"before_count": true}'); e := (r->>'id')::uuid;
    perform t.eq((r->'late'->>'net_vnd')::int, -300, 'trả kết quả mới');
    perform t.eq(t.ket(a), 9700, 'chọn Trước: két không trừ thêm');
    perform t.eq((_cash_after_count(a, vn_today())->>'diff_at_count_vnd')::int, -300, 'lệch lúc đếm còn 300');
    perform t.eq((_cash_fix(a, vn_today())->>'shift_expense_vnd')::int, 50000, 'app biết phần ghi bù');
    perform t.login(ow); perform t.ok(not t.viec('%két thiếu%'), 'còn 300: ra khỏi Cần xử lý');
    perform t.eq((fn_shrinkage(vn_today(), vn_today(), a)->>'cash_diff')::int, -300, 'hao hụt tính theo kết quả mới');
    -- Hủy khoản chi: trở lại như trước
    perform t.login(s); perform fn_reverse_expense(e, 'Trùng');
    perform t.eq((_cash_calc(d)).net, -50300, 'hủy khoản chi: thiếu lại 50.300'); perform t.eq(t.ket(a), 9700, 'hủy: két vẫn 9.700');
    -- Ghi lại rồi đổi câu trả lời khi sửa
    r := t.chi(a, 50000, '{"before_count": true}');
    r := fn_edit_expense((r->>'id')::uuid, jsonb_build_object('client_id', gen_random_uuid(), 'amount_vnd', 40000, 'spent_on', vn_today(), 'category_id', cat));
    perform t.eq((_cash_calc(d)).net, -10300, 'sửa số tiền: giữ câu trả lời Trước');
    r := fn_edit_expense((r->>'id')::uuid, jsonb_build_object('client_id', gen_random_uuid(), 'amount_vnd', 40000, 'spent_on', vn_today(), 'category_id', cat, 'before_count', false));
    perform t.eq((_cash_calc(d)).net, -10300, 'nhân viên đổi sang Sau: giữ dấu của chủ'); perform t.login(ow);
    r := fn_edit_expense((r->>'id')::uuid, jsonb_build_object('client_id', gen_random_uuid(), 'amount_vnd', 40000, 'spent_on', vn_today(), 'category_id', cat, 'before_count', false));
    perform t.eq((_cash_calc(d)).net, -50300, 'đổi sang Sau: thiếu lại'); perform t.eq(t.ket(a), -30300, 'đổi sang Sau: két trừ 40.000');
    perform t.dung('truoc');
  exception when sqlstate 'P0099' then null; end;

  -- Két khớp mà chủ chọn Trước: thành thừa, vẫn cho lưu; có lý do thì giữ (0212)
  begin
    perform t.login(s); d := t.ngay(a, 60000, 0, null);
    r := t.chi(a, 20000, '{"before_count": true, "before_reason": "Trả nhầm tiền thối"}');
    perform t.eq((_cash_calc(d)).net, 20000, 'thừa 20.000');
    perform t.login(ow); perform t.ok(t.viec('%két thừa 20.000%Trả nhầm tiền thối%'), 'thừa vào Cần xử lý kèm lý do');
    perform t.dung('thua');
  exception when sqlstate 'P0099' then null; end;

  -- Đã bù ở Kiểm tiền, chưa bàn giao: lấy lại phần dư từ két (SD11)
  begin
    perform t.login(s); d := t.ngay(a, 9700, 50300, null); perform t.eq(t.ket(a), 60000, 'đã bù đủ');
    i := fn_before_count_info(a, vn_today(), 50000);
    perform t.eq((i->>'excess_vnd')::int, 50000, 'xem trước: bù dư 50.000'); perform t.eq((i->>'from_owner')::boolean, false, 'tự lấy lại từ két');
    r := t.chi(a, 50000, '{"before_count": true}');
    perform t.eq((r->'late'->>'back_vnd')::int, 50000, 'lấy lại 50.000'); perform t.eq(t.ket(a), 10000, 'két còn 9.700 + 300');
    select * into c from _cash_calc(d); perform t.eq(c.bu, 300, 'bù thật 300'); perform t.eq(c.net, 0, 'khớp'); perform t.eq(c.due, 0, 'không còn phải trả');
    h := (fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 10000, 'keep_vnd', 0, 'counted_vnd', 10000))->>'id')::uuid;
    perform t.eq((select expected_vnd from cash_handovers where id = h), 10000, 'bàn giao: lẽ ra 10.000');
    perform t.eq((select known_short_vnd from cash_handovers where id = h), 0, 'bàn giao: không còn thiếu đã biết');
    perform t.login(ow); perform t.ok(not t.viec('%két %'), 'không còn việc về két');
    insert into attendance_events (outlet_id, user_id, kind, business_date) values (a, s, 'in', vn_today());
    perform t.eq((select (x->>'cash_diff')::int from fn_staff_month(a, s, vn_today(), vn_today()) x), -300, 'báo cáo nhân viên: lệch lúc đếm 300');
    perform t.eq((select (x->>'cash_topup')::int from fn_staff_month(a, s, vn_today(), vn_today()) x), 300, 'báo cáo nhân viên: đã bù 300');
    perform t.dung('bu');
  exception when sqlstate 'P0099' then null; end;

  -- Đã bù, đã bàn giao: chủ trả lại, két không đổi, quỹ giảm (SD12, SD13)
  begin
    insert into outlets (org_id, name, model) values ((f->>'org')::uuid, 'Bếp kiểm thử', 'KITCHEN') returning id into k;
    update outlets set kitchen_id = k where id = a;
    perform t.login(s); d := t.ngay(a, 9700, 50300, null);
    h := (fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 60000, 'keep_vnd', 0))->>'id')::uuid;
    i := fn_before_count_info(a, vn_today(), 50000); perform t.eq((i->>'from_owner')::boolean, true, 'đã bàn giao: chủ trả');
    r := t.chi(a, 50000, '{"before_count": true}');
    perform t.eq((r->'late'->>'due_vnd')::int, 50000, 'chủ còn phải trả 50.000'); perform t.eq((_cash_calc(d)).net, 0, 'két khớp');
    perform t.throws(format('select fn_return_topup(%L::jsonb)', jsonb_build_object('outlet_id', a, 'business_date', vn_today(), 'amount_vnd', 50000)), 'nhân viên không ghi được', '%Chỉ chủ cơ sở%');
    perform t.login(ow); perform t.ok(t.viec('%cần trả lại nhân viên 50.000%'), 'có ở Cần xử lý');
    perform t.throws(format('select fn_return_topup(%L::jsonb)', jsonb_build_object('outlet_id', a, 'business_date', vn_today(), 'amount_vnd', 40000)), 'sai số thì chặn', '%vừa đổi thành 50.000%');
    p := gen_random_uuid();
    perform fn_return_topup(jsonb_build_object('outlet_id', a, 'business_date', vn_today(), 'amount_vnd', 50000, 'client_id', p));
    perform t.eq((fn_return_topup(jsonb_build_object('outlet_id', a, 'business_date', vn_today(), 'amount_vnd', 50000, 'client_id', p))->>'duplicate')::boolean, true, 'gửi lại không trùng');
    perform t.eq((select cash from _fund_items(k, '-infinity') where kind = 'topup_back'), -50000, 'tiền mặt của quỹ giảm 50.000');
    perform t.eq((fn_topup_due(a, vn_today())->>'due_vnd')::int, 0, 'trả xong'); perform t.ok(not t.viec('%cần trả lại%'), 'ra khỏi Cần xử lý');
    perform t.eq((_cash_calc(d)).net, 0, 'két vẫn khớp'); perform t.eq(t.ket(a), 60000, 'chủ trả bằng quỹ: tiền két không đổi');
    perform fn_reverse_expense((r->>'id')::uuid, 'Nhầm'); perform t.eq((_cash_calc(d)).net, -50000, 'hủy sau khi đã trả: thiếu lại 50.000');
    perform t.dung('chu tra');
  exception when sqlstate 'P0099' then null; end;

  -- Bù ở màn Bàn giao: cũng là bù dư, chủ trả
  begin
    perform t.login(s); d := t.ngay(a, 9700, 0, 'Không rõ');
    h := (fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 60000, 'keep_vnd', 0, 'counted_vnd', 9700, 'topup_vnd', 50300))->>'id')::uuid;
    perform t.eq((_cash_calc(d)).net, 0, 'bù ở bàn giao: đủ');
    r := t.chi(a, 50000, '{"before_count": true}'); select * into c from _cash_calc(d);
    perform t.eq(c.due, 50000, 'chủ trả 50.000'); perform t.eq(c.net, 0, 'khớp'); perform t.eq(c.bu, 300, 'bù thật 300');
    perform t.dung('bu ban giao');
  exception when sqlstate 'P0099' then null; end;

  -- Khoản chi ghi SAU bàn giao, chọn Sau khi đếm: chưa bàn giao, không báo oan "đưa nhiều hơn két"
  begin
    perform t.login(s); d := t.ngay(a, 60000, 0, null);
    h := (fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'give_vnd', 60000, 'keep_vnd', 20000))->>'id')::uuid;
    r := t.chi(a, 5000, '{"before_count": false}'); update expenses set created_at = clock_timestamp() where id = (r->>'id')::uuid;
    perform t.eq((_cash_after_count(a, vn_today())->>'pending_vnd')::int, -5000, 'chi sau bàn giao: chưa vào lần bàn giao nào');
    perform t.eq(_handover_avail(h), 60000, 'lần bàn giao trước không bị trừ 5.000');
    perform t.dung('sau ban giao');
  exception when sqlstate 'P0099' then null; end;

  -- Nhập hàng: một phiếu nhiều nhóm chi, cùng câu trả lời; sửa phiếu giữ câu trả lời
  begin
    perform t.login(s); d := t.ngay(a, 9700, 0, 'Không rõ');
    i := jsonb_build_object('outlet_id', a, 'business_date', vn_today(), 'total_vnd', 50000, 'cash_source', 'till', 'lines', (select jsonb_agg(jsonb_build_object('ingredient_id', x.id, 'qty', 10, 'unit_cost_vnd', 2500))
          from (select distinct on (grp) id from ingredients where org_id = (f->>'org')::uuid and status = 'active' and code in ('day_gai_m', 'thot_not', 'duong_thot_not', 'chai_330', 'dau_do') order by grp) x));
    perform t.login(ow); perform t.throws(format('select fn_post_purchase(%L::jsonb)', i || jsonb_build_object('client_id', gen_random_uuid())), 'nhập hàng cũng hỏi', '%Chọn lấy tiền ra trước%');
    r := fn_post_purchase(i || jsonb_build_object('client_id', gen_random_uuid(), 'before_count', true));
    perform t.eq((select sum(amount_vnd)::int from expenses where purchase_id = (r->>'id')::uuid and before_count), 50000, 'mọi khoản chi của phiếu theo câu trả lời');
    perform t.eq((_cash_calc(d)).net, -300, 'nhập hàng: còn thiếu 300');
    perform t.login(ow); r := fn_edit_purchase((r->>'id')::uuid, 'Sai số', (i - 'cash_source') || '{"total_vnd": 45000}'::jsonb);
    perform t.eq((_cash_calc(d)).net, -5300, 'sửa phiếu giữ câu trả lời');
    perform t.dung('nhap hang');
  exception when sqlstate 'P0099' then null; end;

  -- Khoản có từ trước lúc đếm: sửa, hủy giữ quy tắc 13/12 (S8), không hỏi; đổi ngày cũ thì không hỏi nếu ngày đó chưa đếm
  begin
    perform t.login(s); r := t.chi(a, 10000); update expenses set created_at = now() - interval '2 hours' where id = (r->>'id')::uuid;
    d := t.ngay(a, 50000, 0, null);
    perform t.ok(fn_before_count_info(a, vn_today(), 15000, (r->>'id')::uuid) is null, 'sửa khoản cũ: không hỏi');
    r := fn_edit_expense((r->>'id')::uuid, jsonb_build_object('client_id', gen_random_uuid(), 'amount_vnd', 15000, 'spent_on', vn_today(), 'category_id', cat));
    perform t.eq((_cash_calc(d)).net, 0, 'lệch lúc đếm giữ nguyên'); perform t.eq(t.ket(a), 45000, 'két giảm thêm 5.000 như cũ');
    perform t.dung('S8');
  exception when sqlstate 'P0099' then null; end;

  -- Ngày cũ (T6): số chụp từng được tính bù nên đã gồm khoản ghi sau khi đếm (Gò Dầu 09/12); không tách thành dòng riêng
  begin
    perform t.login(s); r := t.chi(a, 10000); d := t.ngay(a, 50000, 0, null);
    update day_ends set created_at = '2026-12-09 12:43+07' where id = d;
    perform t.eq((select shift_expense_vnd from day_ends where id = d), 10000, 'số chụp đã gồm khoản chi');
    -- các dòng còn lại là đơn bán của ngày thử, ghi sau mốc 09/12
    perform t.eq((select count(*)::int from jsonb_array_elements(_cash_after_count(a, vn_today())->'items') x where x->>'kind' like '%expense%'), 0, 'ngày cũ giữ nguyên');
    perform t.dung('ngay cu');
  exception when sqlstate 'P0099' then null; end;

  -- Chủ giao sau khi đếm có giờ
  begin
    perform t.login(s); d := t.ngay(a, 60000, 0, null); perform t.login(ow);
    perform fn_post_cash_give(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 100000, 'business_date', vn_today()));
    select x into i from jsonb_array_elements(_cash_after_count(a, vn_today())->'items') x where x->>'kind' = 'other:cash_given_vnd';
    perform t.eq((i->>'amount_vnd')::int, 100000, 'chủ giao sau khi đếm'); perform t.ok(i->>'at' is not null, 'có giờ');
    perform t.eq(t.ket(a), 160000, 'tổng két không đổi cách tính');
    perform t.dung('chu giao');
  exception when sqlstate 'P0099' then null; end;
end $$;

-- Quyền
do $$
begin
  perform t.ok(not has_function_privilege('authenticated', 'public._before_done(uuid, date, uuid[], text)', 'execute'), 'hàm nội bộ không gọi từ app được');
  perform t.ok(not has_table_privilege('authenticated', 'public.cash_topup_returns', 'insert'), 'app không ghi thẳng bảng trả lại');
end $$;
rollback;
