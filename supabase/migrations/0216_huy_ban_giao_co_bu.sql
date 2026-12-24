-- 0216: hủy lần bàn giao có tiền bù (M16, Tùng 24/12 16:07, 16:12; thiết kế HB01–HB04). Không đổi bản ghi cũ.
-- Hủy lần bàn giao chỉ bỏ việc đưa tiền cho chủ. Số đếm lúc đó và tiền nhân viên bù vẫn là chuyện đã xảy ra, nên hỏi tiền bù đang ở đâu:
--   taken: nhân viên đã lấy lại, két còn số đếm được, vẫn thiếu
--   left:  vẫn để trong két, vẫn tính là đã bù
--   none:  chưa từng bù, ghi nhầm: hủy hẳn như trước (app cũ không gửi gì cũng vậy)
-- taken, left: bản cũ hủy, thêm bản mới đưa chủ 0, để lại hết trong két (cancel_topup). Mọi chỗ tính két có sẵn tự ra đúng số.

alter table public.cash_handovers add column if not exists cancel_topup text check (cancel_topup in ('taken', 'left'));
comment on column public.cash_handovers.cancel_topup is '0216: bản giữ lại sau khi hủy lần bàn giao có tiền bù; taken = nhân viên đã lấy lại, left = tiền bù vẫn trong két';

create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0216), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

-- Giữ lại số đếm và tiền bù của lần bàn giao vừa hủy. Trả null khi không có gì để giữ (hủy hẳn).
create or replace function public._keep_cancelled_topup(p_h cash_handovers, p_where text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare o cash_handovers := p_h; v_top int; v_new uuid;
begin
  if p_where is not null and p_where not in ('taken', 'left', 'none') then
    raise exception 'Chọn tiền bù đang ở đâu rồi hủy lại.' using errcode = 'P0001';
  end if;
  -- chọn lại: lấy số của lần bàn giao gốc
  while o.cancel_topup is not null loop select * into o from cash_handovers where id = o.edit_of; end loop;
  -- giữa ca thì bước Kiểm tiền sẽ đếm lại két, không cần giữ
  if coalesce(p_where, 'none') = 'none' or o.in_shift or o.topup_vnd = 0 then return null; end if;
  v_top := case when p_where = 'left' then o.topup_vnd else 0 end;
  insert into cash_handovers (outlet_id, business_date, day_end_id, box_vnd, keep_vnd, declared_vnd, self_received, note, created_by, created_at,
                              in_shift, recorded_late, handback, edit_of, counted_vnd, topup_vnd, expected_vnd, known_short_vnd, short_reason, cancel_topup)
  values (o.outlet_id, o.business_date, o.day_end_id, o.counted_vnd + v_top, o.counted_vnd + v_top, 0, false,
          'Đã hủy bàn giao, tiền bù ' || public._vnd(o.topup_vnd) || case when p_where = 'left' then ' đ vẫn để trong két' else ' đ nhân viên đã lấy lại' end,
          o.created_by, o.created_at, false, false, true, p_h.id, o.counted_vnd, v_top, o.expected_vnd, o.known_short_vnd, o.short_reason, p_where)
  returning id into v_new;
  return v_new;
end $$;
revoke all on function public._keep_cancelled_topup(cash_handovers, text) from public, anon, authenticated;

-- Nhân viên hủy lần mình vừa báo, chủ chưa nhận
select pg_temp.patch('fn_cancel_cash_handover',
  'h cash_handovers; v_ev uuid;', 'h cash_handovers; v_ev uuid; v_new uuid;',
  'if public._cash_handover_state(v_id) not in', 'if h.cancel_topup is not null then
    raise exception ''Lần bàn giao này đã hủy rồi'' using errcode = ''P0001'';
  end if;
  if public._cash_handover_state(v_id) not in',
  'returning id into v_ev;', E'returning id into v_ev;\n  v_new := public._keep_cancelled_topup(h, nullif(p->>''topup_at'', ''''));',
  'return jsonb_build_object(''id'', v_ev);', 'return jsonb_build_object(''id'', v_ev, ''kept_id'', v_new);');

-- Chủ, admin hủy; bản giữ lại thì chọn lại được tiền bù đang ở đâu
select pg_temp.patch('fn_cancel_cash_record',
  's record; v_dup uuid;', 's record; v_dup uuid; v_new uuid;',
  'values (h.id, ''cancelled'', v_reason);', E'values (h.id, ''cancelled'', v_reason);\n    v_new := public._keep_cancelled_topup(h, nullif(p->>''topup_at'', ''''));',
  'h.business_date, h.id, null, v_reason, h.declared_vnd', 'h.business_date, h.id, v_new, v_reason, h.declared_vnd',
  '''Chủ đã hủy lần giao tiền của bạn''', 'case when h.cancel_topup is null then ''Chủ đã hủy lần giao tiền của bạn'' else ''Chủ đã chọn lại tiền bù của lần bàn giao đã hủy'' end',
  '|| public._vnd(h.declared_vnd) || '' · lý do: '' || v_reason', '|| case when h.cancel_topup is null then public._vnd(h.declared_vnd) else ''lần đã hủy'' end || coalesce((select '' · '' || lower(left(k.note, 1)) || substr(k.note, 2) from cash_handovers k where k.id = v_new), '''') || '' · lý do: '' || v_reason',
  'return jsonb_build_object(''id'', h.id);', 'return jsonb_build_object(''id'', coalesce(v_new, h.id));');

select pg_temp.patch('fn_edit_cash_handover',
  'if v_state = ''cancelled'' then', 'if v_state = ''cancelled'' or h.cancel_topup is not null then');

select pg_temp.patch('fn_cash_handovers', '''edit_of'', h.edit_of,', '''edit_of'', h.edit_of, ''cancel_topup'', h.cancel_topup,');

select pg_temp.patch('fn_cash_record',
  '''short_reason'', h.short_reason)', '''short_reason'', h.short_reason, ''cancel_topup'', case when public._cash_handover_state(h.id) <> ''cancelled'' then h.cancel_topup end,
      ''can_rechoose'', h.cancel_topup is not null and public._cash_handover_state(h.id) <> ''cancelled'' and public.can_manage_outlet(h.outlet_id))
      || case when h.cancel_topup is null then ''{}''::jsonb else (select jsonb_build_object(''box_vnd'', x.box_vnd, ''keep_vnd'', x.keep_vnd, ''declared_vnd'', x.declared_vnd, ''topup_vnd'', x.topup_vnd, ''state'', ''cancelled'', ''edited'', false)
           from cash_handovers x where x.id = any(v_ids) and x.cancel_topup is null order by array_position(v_ids, x.id) desc limit 1) end',
  '''cancel'', e.new_id is null,', '''cancel'', e.new_id is null or exists (select 1 from cash_handovers k where k.id = e.new_id and k.cancel_topup is not null), ''topup_at'', (select k.cancel_topup from cash_handovers k where k.id = e.new_id),');

-- Tiền bù dư: lần đã hủy không còn là đã đưa chủ
select pg_temp.patch('_cash_calc', 'select max(h.created_at), coalesce(', 'select max(h.created_at) filter (where h.cancel_topup is null), coalesce(');

-- Cần xử lý: phần thiếu của lần đã hủy còn đó kể cả khi đã bàn giao lại
select pg_temp.patch('fn_attention',
  'and public._cash_handover_state(x.id) <> ''cancelled'' order by x.created_at desc limit 1) h',
  'and public._cash_handover_state(x.id) <> ''cancelled'' and (x.cancel_topup is not null or not exists (select 1 from cash_handovers y
               where y.outlet_id = x.outlet_id and y.business_date = x.business_date and not y.in_shift and y.counted_vnd is not null and y.created_at > x.created_at
                 and public._cash_handover_state(y.id) <> ''cancelled''))) h');

-- Lịch sử: một dòng "đã hủy" với số đã giao, không thêm dòng 0 đồng
select pg_temp.patch('fn_history',
  'case when exists (select 1 from cash_handovers n where n.edit_of = h.id) then ''edited''', 'case when exists (select 1 from cash_handovers n where n.edit_of = h.id and n.cancel_topup is null) then ''edited''',
  'from cash_handovers h where h.outlet_id = p_outlet and h.business_date between p_from and p_to', 'from cash_handovers h where h.outlet_id = p_outlet and h.cancel_topup is null and h.business_date between p_from and p_to');
