-- 0209 (Tùng 23/12): bàn giao khi đếm được khác số lẽ ra trong két. Không đổi bản ghi nào.
-- 1. fn_declare_cash_handover so v_topup > v_lack cả khi không bù; đếm thừa thì v_lack âm nên lần giao bị chặn.
--    Đúng quy tắc 0155 (Tùng 11/12 10:44): đưa nhiều hơn két vẫn ghi, hiện ở Cần xử lý.
-- 2. Lần bàn giao thứ hai trong ngày: phần thiếu, thừa đã đếm ra ở lần trước không còn trong két, phải tính vào số lẽ ra.

-- Phần két lệch phát hiện lúc bàn giao (âm là thiếu). Báo cáo cuối ngày ghi lại sau đó thì số đếm mới thay cho lần đếm này. Cùng cách tính với handLech (src/lib/till.ts).
create or replace function public._hand_lech(h public.cash_handovers) returns int language sql stable security definer set search_path to 'public' as $f$
  select case when h.counted_vnd is null or h.expected_vnd is null or h.in_shift
                or not exists (select 1 from day_ends d where d.outlet_id = h.outlet_id and d.business_date = h.business_date and d.status = 'active' and d.created_at < h.created_at) then 0
              else h.counted_vnd - (h.expected_vnd - coalesce(h.known_short_vnd, 0)) end
$f$;
revoke all on function public._hand_lech(public.cash_handovers) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_declare_cash_handover(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_keep int := nullif(p->>'keep_vnd', '')::int;
  v_amount int := nullif(p->>'amount_vnd', '')::int;
  v_give int := nullif(p->>'give_vnd', '')::int;
  v_late boolean := coalesce((p->>'late')::boolean, false);
  v_box int; v_counted int; v_end uuid; v_id uuid; v_declared int; v_self boolean; v_shift boolean; v_avail int;
  v_cnt int := nullif(p->>'counted_vnd', '')::int; v_topup int := coalesce(nullif(p->>'topup_vnd', '')::int, 0);
  v_expected int; v_known int := 0; v_lack int; v_diff int; v_reason text := nullif(btrim(coalesce(p->>'short_reason', '')), '');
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
  select id, cash_counted_vnd + cash_topup_vnd into v_end, v_counted from day_ends where outlet_id = v_outlet and business_date = v_date and status = 'active';
  v_shift := v_end is null;
  if v_date <> public.vn_today() and not v_self and not v_shift then
    raise exception 'Nhân viên chỉ báo giao tiền cho hôm nay. Tiền ngày trước chưa giao thì cộng vào lần giao hôm nay.' using errcode = '42501';
  end if;
  if not v_shift then
    v_avail := greatest(coalesce(v_counted, 0) + public._cash_after_until(v_outlet, v_date, now()) - coalesce((select sum(h.declared_vnd - h.topup_vnd - public._hand_lech(h)) from cash_handovers h
                 where h.outlet_id = v_outlet and h.business_date = v_date and not h.in_shift
                   and public._cash_handover_state(h.id) <> 'cancelled'), 0), 0)::int;
  end if;
  if v_cnt is not null then
    if v_cnt < 0 or v_topup < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
    -- G1: lẽ ra trong két. Đã ghi cuối ngày: tiền còn theo sổ + phần thiếu lúc đếm chưa bù; chưa ghi: như bước Kiểm tiền
    if not v_shift then
      if v_counted is not null then
        v_diff := (public._cash_after_count(v_outlet, v_date)->>'diff_at_count_vnd')::int;
        v_known := greatest(-(v_diff + public._cash_bu(v_end)), 0);
        v_expected := v_avail + v_known;
      end if;
    elsif exists (select 1 from cash_opens where outlet_id = v_outlet and business_date = v_date) then
      v_expected := greatest((public._cash_live(v_outlet, v_date)->>'box_vnd')::int, 0);
    end if;
    v_lack := v_expected - v_cnt;
    if v_topup > 0 and coalesce(v_lack, 0) <= public._cash_ignore(v_outlet) then
      raise exception 'Két không còn thiếu nên không cần bù. Số trên app vừa đổi, mở lại màn Bàn giao để xem.' using errcode = 'P0001';
    end if;
    if v_topup > 0 and v_topup > v_lack then
      raise exception 'Số bù (%) nhiều hơn số đang thiếu (%). Sửa lại số bù.', public._vnd(v_topup), public._vnd(v_lack) using errcode = 'P0001';
    end if;
    -- G4: thiếu thêm so với lúc kiểm tiền mà không bù thì phải có lý do; chưa ghi cuối ngày thì để bước Kiểm tiền hỏi
    if not v_shift and v_lack - v_topup - v_known > public._cash_ignore(v_outlet) and v_reason is null then
      raise exception 'Thiếu thêm % so với lúc kiểm tiền. Chọn lý do rồi bàn giao lại.', public._vnd(v_lack - v_topup - v_known) using errcode = 'P0001';
    end if;
    v_give := v_cnt + v_topup;
    v_avail := v_expected;
  end if;
  if v_give is not null then
    -- Bàn giao tiền (0155): nhân viên đưa hết, chủ đưa lại
    v_keep := coalesce(v_keep, 0);
    if v_give <= 0 then raise exception 'Gõ số tiền nhân viên đưa chủ, lớn hơn 0.' using errcode = 'P0001'; end if;
    if v_keep < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
    if v_keep >= v_give then raise exception 'Số chủ đưa lại (%) phải nhỏ hơn số nhân viên đưa chủ (%)', v_keep, v_give using errcode = 'P0001'; end if;
    -- Tùng 11/12 10:44: đưa nhiều hơn tiền trong két vẫn cho ghi, app cảnh báo và đưa vào Cần xử lý của chủ và nhân viên
    v_box := v_give; v_declared := v_give - v_keep; v_late := false;
  elsif v_shift then
    if v_amount is null or v_amount <= 0 then raise exception 'Gõ số tiền giao, lớn hơn 0.' using errcode = 'P0001'; end if;
    v_box := v_amount; v_keep := 0; v_declared := v_amount;
  else
    v_box := v_avail;
    if v_amount is not null then
      if v_amount <= 0 then raise exception 'Gõ số tiền giao, lớn hơn 0.' using errcode = 'P0001'; end if;
      if v_amount > v_box then raise exception 'Số giao (%) nhiều hơn tiền đang có trong két (%)', v_amount, v_box using errcode = 'P0001'; end if;
      v_keep := v_box - v_amount;
    end if;
    if v_keep is null then v_keep := least(public.cash_keep_default(v_outlet), v_box); end if;
    if v_keep < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
    if v_keep > v_box then
      raise exception 'Số để lại (%) nhiều hơn tiền đang có trong két (%)', v_keep, v_box using errcode = 'P0001';
    end if;
    v_declared := v_box - v_keep;
    v_late := false;
  end if;
  insert into cash_handovers (outlet_id, client_id, business_date, day_end_id, box_vnd, keep_vnd, declared_vnd, self_received, note, in_shift, recorded_late, handback, box_avail_vnd, counted_vnd, topup_vnd, expected_vnd, known_short_vnd, short_reason)
  values (v_outlet, v_client, v_date, v_end, v_box, v_keep, v_declared, v_self and v_declared > 0, nullif(btrim(coalesce(p->>'note', '')), ''), v_shift, v_late, v_give is not null,
          case when v_give is not null and not v_shift then v_avail end,
          v_cnt, case when v_cnt is null then 0 else v_topup end, v_expected, v_known, case when coalesce(v_lack, 0) > public._cash_ignore(v_outlet) then v_reason end)
  returning id into v_id;
  if v_self and v_declared > 0 then
    insert into cash_handover_events (handover_id, kind, received_vnd) values (v_id, 'received', v_declared);
  end if;
  return jsonb_build_object('id', v_id, 'box_vnd', v_box, 'keep_vnd', v_keep, 'declared_vnd', v_declared, 'in_shift', v_shift,
    'state', public._cash_handover_state(v_id));
end $function$
;

CREATE OR REPLACE FUNCTION public._handover_avail(p_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when h.counted_vnd is not null then h.known_short_vnd else 0 end + greatest(coalesce(d.cash_counted_vnd, 0) + d.cash_topup_vnd + public._cash_after_until(h.outlet_id, h.business_date, h.created_at)
           - coalesce((select sum(x.declared_vnd - x.topup_vnd - public._hand_lech(x)) from cash_handovers x
                        where x.outlet_id = h.outlet_id and x.business_date = h.business_date and not x.in_shift and x.id <> h.id
                          and x.created_at < h.created_at and public._cash_handover_state(x.id) <> 'cancelled'), 0), 0)::int
    from cash_handovers h join day_ends d on d.outlet_id = h.outlet_id and d.business_date = h.business_date and d.status = 'active'
   where h.id = p_id
$function$
;

CREATE OR REPLACE FUNCTION public.fn_before_count_info(p_outlet uuid, p_date date, p_amount integer, p_replaces uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare d day_ends; e expenses; v_old int; c0 record; c1 record; v_old_b int := 0; v_old_a int := 0; v_ac jsonb; v_box int; v_give int;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if not public._late_ask_on(p_outlet) then return null; end if;
  d := public._count_of(p_outlet, p_date);
  if d.id is null then return null; end if;
  if p_replaces is not null then
    select * into e from expenses where (id = p_replaces or purchase_id = p_replaces) and status = 'active' order by created_at limit 1;
    if e.id is not null and e.spent_on = p_date and coalesce(e.till_outlet_id, e.outlet_id) = p_outlet and public.in_till(e) then
      select sum(x.amount_vnd)::int into v_old from expenses x where (x.id = p_replaces or x.purchase_id = p_replaces) and x.status = 'active';
      if e.before_count is null or e.created_at <= d.created_at then return null; end if;
      if e.before_count then v_old_b := v_old; else v_old_a := v_old; end if;
    end if;
  end if;
  select * into c0 from public._cash_calc(d.id, -v_old_b);
  select * into c1 from public._cash_calc(d.id, greatest(coalesce(p_amount, 0), 0) - v_old_b);
  v_ac := public._cash_after_count(p_outlet, p_date);
  select coalesce(sum(h.declared_vnd - h.topup_vnd - public._hand_lech(h)), 0)::int into v_give from cash_handovers h where h.outlet_id = p_outlet and h.business_date = p_date and not h.in_shift
     and h.created_at > d.created_at and public._cash_handover_state(h.id) <> 'cancelled';
  v_box := d.cash_counted_vnd + d.cash_topup_vnd + (v_ac->>'delta_vnd')::int - v_give + v_old_a;
  return jsonb_build_object('counted_at', d.created_at, 'outlet', (select name from outlets where id = p_outlet), 'ignore_vnd', public._cash_ignore(p_outlet),
    'diff_vnd', c0.diff, 'topup_vnd', d.cash_topup_vnd + public._handover_topup(p_outlet, p_date), 'net_vnd', c0.net,
    'after_diff_vnd', c1.diff, 'after_net_vnd', c1.net, 'excess_vnd', greatest(c1.due - c0.due, 0),
    'from_owner', c1.handed_at is not null or d.cash_topup_vnd - c1.returned < c1.due, 'handover_at', c1.handed_at, 'box_vnd', v_box,
    'answer', case when e.before_count is not null then e.before_count end, 'reason', e.before_reason);
end $function$
;
