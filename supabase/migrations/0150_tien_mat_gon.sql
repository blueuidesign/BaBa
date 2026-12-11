-- 0150 · Tiền mặt gọn hơn (Tùng 11/12/2026 08:36–09:04; thiết kế DN01–DN02, GH01–GH02, CH01, TM10–TM12)
-- 1. Ghi đầu ngày: nhân viên chỉ gõ số tiền đếm được. expected_vnd vẫn lưu (số ước lượng = hôm trước để lại + chủ giao hôm nay),
--    khác số thì không bắt ghi chú; trigger cash_open_notify (0092) vẫn báo chủ "Két đầu ngày thiếu/thừa".
-- 2. Giao tiền cho chủ: nhân viên phải ghi cuối ngày (có số đếm tiền) rồi mới giao. Chủ giữ cách cũ.

create or replace function public.fn_confirm_cash_open(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_amount int := nullif(p->>'amount_vnd', '')::int;
  v_expected int := nullif(p->>'expected_vnd', '')::int;
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_date date := public.vn_today(); v_id uuid;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from cash_opens where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_amount is null or v_amount < 0 or v_expected < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
  -- 0150 (Tùng 11/12 08:36, 09:04): chỉ cần gõ số đếm được; khác số ước lượng thì không bắt ghi chú, trigger vẫn báo chủ két lệch
  if exists (select 1 from day_closes where outlet_id = v_outlet and business_date = v_date and is_current) then
    raise exception 'Hôm nay đã chốt; mở khóa ngày trước khi sửa tiền đầu ngày' using errcode = 'P0001';
  end if;
  insert into cash_opens (outlet_id, client_id, business_date, amount_vnd, expected_vnd, note)
  values (v_outlet, v_client, v_date, v_amount, v_expected, v_note) returning id into v_id;
  return jsonb_build_object('id', v_id, 'diff_vnd', v_amount - coalesce(v_expected, v_amount));
end $$;

create or replace function public.fn_declare_cash_handover(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_keep int := nullif(p->>'keep_vnd', '')::int;
  v_box int; v_end uuid; v_id uuid; v_declared int; v_self boolean;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then
    raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from cash_handovers where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  v_self := public.can_manage_outlet(v_outlet);
  if v_date > public.vn_today() then raise exception 'Không báo giao tiền cho ngày chưa tới' using errcode = 'P0001'; end if;
  if v_date <> public.vn_today() and not v_self then
    raise exception 'Nhân viên chỉ báo giao tiền cho hôm nay. Tiền ngày trước chưa giao thì cộng vào lần giao hôm nay.' using errcode = '42501';
  end if;
  if exists (select 1 from cash_handovers h where h.outlet_id = v_outlet and h.business_date = v_date and public._cash_handover_state(h.id) <> 'cancelled') then
    raise exception 'Ngày % đã báo giao tiền. Hủy lần báo đó trước khi báo lại.', to_char(v_date, 'DD/MM') using errcode = 'P0001';
  end if;
  -- Tiền trong két: lấy số đã đếm lúc ghi cuối ngày; chưa đếm thì dùng số người dùng nhập
  select id, cash_counted_vnd into v_end, v_box from day_ends where outlet_id = v_outlet and business_date = v_date and status = 'active';
  -- 0150 (Tùng 11/12 09:04): nhân viên ghi cuối ngày, đếm tiền rồi mới giao; chủ vẫn nhập được số trong két khi ghi bù ngày trước
  if v_box is null and not v_self then
    raise exception 'Chưa ghi cuối ngày nên app chưa biết két còn bao nhiêu. Ghi cuối ngày trước rồi giao tiền.' using errcode = 'P0001';
  end if;
  if v_box is null then v_box := nullif(p->>'box_vnd', '')::int; end if;
  if v_box is null then
    raise exception 'Chưa có số tiền trong két. Ghi cuối ngày và đếm tiền trước, hoặc nhập số tiền đang có trong két.' using errcode = 'P0001';
  end if;
  if v_box < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
  if v_keep is null then v_keep := least(public.cash_keep_default(v_outlet), v_box); end if;
  if v_keep < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
  if v_keep > v_box then
    raise exception 'Số để lại (%) nhiều hơn tiền đang có trong két (%)', v_keep, v_box using errcode = 'P0001';
  end if;
  v_declared := v_box - v_keep;
  insert into cash_handovers (outlet_id, client_id, business_date, day_end_id, box_vnd, keep_vnd, declared_vnd, self_received, note)
  values (v_outlet, v_client, v_date, v_end, v_box, v_keep, v_declared, v_self and v_declared > 0, nullif(btrim(coalesce(p->>'note', '')), ''))
  returning id into v_id;
  -- Chủ tự đứng bán: người giao và người nhận là một, ghi nhận luôn
  if v_self and v_declared > 0 then
    insert into cash_handover_events (handover_id, kind, received_vnd) values (v_id, 'received', v_declared);
  end if;
  return jsonb_build_object('id', v_id, 'box_vnd', v_box, 'keep_vnd', v_keep, 'declared_vnd', v_declared, 'state', public._cash_handover_state(v_id));
end $$;
