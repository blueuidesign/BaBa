-- 0216 (M16, Tùng 24/12 16:07): hủy lần bàn giao có tiền bù thì hỏi tiền bù đang ở đâu; két, lệch, Cần xử lý theo câu trả lời.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; md uuid := t.product('md'); v_de uuid; v_h uuid; k uuid; r cash_handovers; j jsonb; v_at text; v_n int;
begin
  perform t.login((f->>'staff')::uuid);
  perform fn_post_order(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'payment_method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('product_id', md, 'qty', 2)))); -- 30.000
  v_de := (fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 23000, 'cash_diff_reason', 'Không rõ', 'lines', '[]'::jsonb))->>'id')::uuid;
  update orders set created_at = now() - interval '2 hours' where outlet_id = a;
  update day_ends set created_at = now() - interval '1 hour' where id = v_de;
  -- Kiểm tiền thiếu 7.000 (đã biết), bàn giao đếm được 18.000 (thiếu thêm 5.000), bù đủ 12.000
  foreach v_at in array array['taken', 'left', 'none', ''] loop
    v_h := (fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'counted_vnd', 18000, 'topup_vnd', 12000, 'keep_vnd', 10000))->>'id')::uuid;
    perform t.eq(_cash_bu(v_de), 7000, 'bù đủ phần thiếu lúc kiểm tiền');
    j := fn_cancel_cash_handover(jsonb_build_object('handover_id', v_h, 'client_id', gen_random_uuid(), 'reason', 'Báo nhầm', 'topup_at', v_at));
    k := (j->>'kept_id')::uuid;
    perform t.eq(_cash_handover_state(v_h), 'cancelled', v_at || ': lần cũ đã hủy');
    perform t.ok((k is not null) = (v_at in ('taken', 'left')), v_at || ': bản giữ lại');
    perform t.eq(_cash_bu(v_de), case when v_at = 'left' then 7000 else 0 end, v_at || ': tiền bù còn tính');
    perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%bàn giao thiếu thêm 5.000%' and x->>'sub' like '%nhân viên đã lấy lại%') = (v_at = 'taken'), v_at || ': thiếu thêm 5.000 ở Cần xử lý');
    perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%: két thiếu 7.000%') = (v_at <> 'left'), v_at || ': thiếu 7.000 lúc kiểm tiền');
    -- bàn giao lại: lẽ ra trong két = tiền thật + phần thiếu lúc kiểm tiền chưa bù
    j := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'counted_vnd', case v_at when 'taken' then 18000 when 'left' then 30000 else 23000 end, 'keep_vnd', 0));
    select * into r from cash_handovers where id = (j->>'id')::uuid;
    perform t.eq(r.expected_vnd, case v_at when 'taken' then 25000 else 30000 end, v_at || ': lần sau lẽ ra trong két');
    perform t.eq(r.known_short_vnd, case v_at when 'left' then 0 else 7000 end, v_at || ': phần thiếu đã biết');
    perform t.ok(not exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%nhiều hơn két%'), v_at || ': không báo đưa nhiều hơn két');
    perform t.ok(exists (select 1 from jsonb_array_elements(fn_attention()->'items') x where x->>'title' like '%bàn giao thiếu thêm 5.000%') = (v_at = 'taken'), v_at || ': bàn giao lại rồi khoản thiếu 5.000 vẫn còn');
    -- dọn cho vòng sau
    perform t.login((f->>'owner')::uuid);
    perform fn_cancel_cash_record(jsonb_build_object('kind', 'handover', 'id', r.id, 'reason', 'Ghi thử'));
    if k is not null then
      j := fn_cash_record('handover', v_h);
      perform t.eq(j->>'state', 'cancelled', 'chi tiết ghi đã hủy');
      perform t.eq((j->>'declared_vnd')::int, 20000, 'chi tiết giữ số đã giao');
      perform t.ok((j->>'can_rechoose')::boolean, 'chủ chọn lại được');
      perform t.throws(format('select fn_edit_cash_handover(%L::jsonb)', jsonb_build_object('id', k, 'box_vnd', 1000, 'keep_vnd', 0, 'reason', 'x')), 'không sửa số bản giữ lại', '%đã hủy%');
      perform t.eq((select count(*)::int from jsonb_array_elements(fn_history(a, vn_today(), vn_today())) x where x->>'id' = k::text), 0, 'lịch sử không có dòng 0 đồng');
      perform t.eq((select x->>'status' from jsonb_array_elements(fn_history(a, vn_today(), vn_today())) x where x->>'id' = v_h::text), 'reversed', 'lịch sử ghi đã hủy');
      -- chọn lại: đổi qua lại, rồi hủy hẳn
      k := (fn_cancel_cash_record(jsonb_build_object('kind', 'handover', 'id', k, 'reason', 'Khác', 'topup_at', case v_at when 'taken' then 'left' else 'taken' end))->>'id')::uuid;
      perform t.eq((select topup_vnd from cash_handovers where id = k), case v_at when 'taken' then 12000 else 0 end, 'chọn lại lấy đúng số gốc');
      perform fn_cancel_cash_record(jsonb_build_object('kind', 'handover', 'id', k, 'reason', 'Khác', 'topup_at', 'none'));
      perform t.eq(_cash_bu(v_de), 0, 'hủy hẳn thì không còn tiền bù');
    end if;
    perform t.login((f->>'staff')::uuid);
  end loop;
  -- chủ hủy lần đã nhận: quỹ không còn tiền đó, báo người ghi
  v_h := (fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'counted_vnd', 23000, 'topup_vnd', 7000, 'keep_vnd', 10000))->>'id')::uuid;
  perform t.login((f->>'owner')::uuid);
  perform fn_confirm_cash_handover(jsonb_build_object('handover_id', v_h));
  perform t.throws(format('select fn_cancel_cash_record(%L::jsonb)', jsonb_build_object('kind', 'handover', 'id', v_h, 'reason', 'x', 'topup_at', 'abc')), 'câu trả lời lạ', '%tiền bù đang ở đâu%');
  j := fn_cancel_cash_record(jsonb_build_object('kind', 'handover', 'id', v_h, 'client_id', gen_random_uuid(), 'reason', 'Gõ nhầm số', 'topup_at', 'left'));
  perform t.eq(_cash_bu(v_de), 7000, 'chủ hủy, tiền bù vẫn để trong két');
  perform t.eq(_cash_handover_state((j->>'id')::uuid), 'skipped', 'bản giữ lại không chờ nhận');
  perform t.ok(exists (select 1 from notifications n where n.outlet_id = a and n.title = 'Chủ đã hủy lần giao tiền của bạn' and n.body like '%tiền bù 7.000 đ vẫn để trong két%Gõ nhầm số%'), 'báo người ghi kèm nơi để tiền bù');
  perform t.login((f->>'staff')::uuid);
  perform t.throws(format('select fn_cancel_cash_handover(%L::jsonb)', jsonb_build_object('handover_id', j->>'id')), 'nhân viên không hủy bản giữ lại', '%đã hủy rồi%');
end $$;
rollback;
