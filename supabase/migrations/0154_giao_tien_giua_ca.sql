-- 0154 · Giao tiền cho chủ giữa ca, nhiều lần trong ngày; bỏ Lấy tiền khỏi két
-- (Tùng 11/12/2026 09:16, 09:22, 09:31, 09:46, 09:51, 10:08; thiết kế GH03, GH04, KT04–KT09, TM10, TM14)
-- 1. Không cần ghi cuối ngày trước khi giao: chưa có bản ghi cuối ngày của ngày đó thì lần giao là "giao chủ trong ca" (in_shift),
--    chỉ ghi số tiền giao. Giao bao nhiêu lần trong ngày cũng được.
-- 2. Đã ghi cuối ngày thì giao như cũ (để lại bao nhiêu trong két), két tính từ số đếm trừ các lần giao sau lúc ghi cuối ngày.
-- 3. Giao chủ trong ca (sau lúc đếm két đầu ca) trừ vào số lẽ ra trong hộp ở Kiểm tiền, báo cáo, Cần xử lý, thông báo, Tổng quan, Hao hụt.
-- 4. Ở bước Kiểm tiền thêm được lần giao quên ghi (recorded_late); ghi bù ngày trước thì lần giao tính vào đúng ngày đó.
-- 5. Chủ tự giao cho mình: ghi đã nhận ngay, không cần xác nhận (như cũ).

alter table public.cash_handovers add column if not exists in_shift boolean not null default false;
alter table public.cash_handovers add column if not exists recorded_late boolean not null default false;
-- Thứ tự giữa lần đếm két đầu ca và các lần giao trong cùng một giao dịch (kiểm thử): lấy giờ thật lúc ghi
alter table public.cash_handovers alter column created_at set default clock_timestamp();
alter table public.cash_opens alter column created_at set default clock_timestamp();

-- Giao chủ trong ca: các lần giao trước khi ghi cuối ngày, sau lúc đếm két đầu ca, chưa hủy
create or replace function public._cash_taken(p_outlet uuid, p_date date) returns int
language sql stable security definer set search_path = public as $$
  with o as (select max(created_at) as at from cash_opens where outlet_id = p_outlet and business_date = p_date)
  select coalesce(sum(h.declared_vnd), 0)::int
    from cash_handovers h, o
   where h.outlet_id = p_outlet and h.business_date = p_date and h.in_shift
     and (o.at is null or h.created_at > o.at)
     and public._cash_handover_state(h.id) <> 'cancelled'
$$;
revoke all on function public._cash_taken(uuid, date) from public, anon, authenticated;

create or replace function public.fn_declare_cash_handover(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_keep int := nullif(p->>'keep_vnd', '')::int;
  v_amount int := nullif(p->>'amount_vnd', '')::int;
  v_late boolean := coalesce((p->>'late')::boolean, false);
  v_box int; v_counted int; v_end uuid; v_id uuid; v_declared int; v_self boolean; v_shift boolean;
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
  select id, cash_counted_vnd into v_end, v_counted from day_ends where outlet_id = v_outlet and business_date = v_date and status = 'active';
  v_shift := v_end is null;
  -- Nhân viên: ngày trước chỉ ghi được khi đang ghi bù cuối ngày cho ngày đó (chưa có bản ghi cuối ngày)
  if v_date <> public.vn_today() and not v_self and not v_shift then
    raise exception 'Nhân viên chỉ báo giao tiền cho hôm nay. Tiền ngày trước chưa giao thì cộng vào lần giao hôm nay.' using errcode = '42501';
  end if;
  if v_shift then
    -- Giao giữa ca: chỉ cần số tiền giao
    if v_amount is null or v_amount <= 0 then raise exception 'Gõ số tiền giao, lớn hơn 0.' using errcode = 'P0001'; end if;
    v_box := v_amount; v_keep := 0; v_declared := v_amount;
  else
    -- Đã ghi cuối ngày: két = số đếm trừ các lần giao sau lúc ghi cuối ngày
    v_box := greatest(coalesce(v_counted, 0) - coalesce((select sum(h.declared_vnd) from cash_handovers h
               where h.outlet_id = v_outlet and h.business_date = v_date and not h.in_shift
                 and public._cash_handover_state(h.id) <> 'cancelled'), 0), 0)::int;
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
  insert into cash_handovers (outlet_id, client_id, business_date, day_end_id, box_vnd, keep_vnd, declared_vnd, self_received, note, in_shift, recorded_late)
  values (v_outlet, v_client, v_date, v_end, v_box, v_keep, v_declared, v_self and v_declared > 0, nullif(btrim(coalesce(p->>'note', '')), ''), v_shift, v_late)
  returning id into v_id;
  -- Chủ tự giao cho mình: người giao và người nhận là một, ghi nhận luôn
  if v_self and v_declared > 0 then
    insert into cash_handover_events (handover_id, kind, received_vnd) values (v_id, 'received', v_declared);
  end if;
  return jsonb_build_object('id', v_id, 'box_vnd', v_box, 'keep_vnd', v_keep, 'declared_vnd', v_declared, 'in_shift', v_shift,
    'state', public._cash_handover_state(v_id));
end $$;

-- Báo chủ: giao giữa ca không có số để lại
create or replace function public.trg_cash_handover_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.declared_vnd > 0 and not new.self_received then
    perform public._notify(new.outlet_id, 'cash_handover', 'info',
      public._person_label(new.created_by) || ' báo giao ' || public._vnd(new.declared_vnd) || ' tiền mặt',
      'Ngày ' || to_char(new.business_date, 'DD/MM') || ' · '
        || case when new.in_shift then case when new.recorded_late then 'giao trong ca, ghi lúc kiểm tiền' else 'giao giữa ca' end
                else 'để lại ' || public._vnd(new.keep_vnd) || ' trong két' end || ' · bấm để nhận',
      '/tien-mat', 'cash-' || new.id, 'managers');
  end if;
  return new;
end $$;

-- Danh sách: thêm in_shift, recorded_late
create or replace function public.fn_cash_handovers(p_outlet uuid default null, p_from date default null, p_to date default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x->>'business_date') desc, (x->>'created_at') desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', h.id, 'outlet_id', h.outlet_id, 'outlet_name', o.name, 'business_date', h.business_date,
      'box_vnd', h.box_vnd, 'keep_vnd', h.keep_vnd, 'declared_vnd', h.declared_vnd, 'self_received', h.self_received, 'note', h.note,
      'in_shift', h.in_shift, 'recorded_late', h.recorded_late,
      'created_by', h.created_by, 'created_by_name', coalesce(nullif(btrim(pr.full_name), ''), pr.email), 'created_at', h.created_at,
      'state', public._cash_handover_state(h.id), 'can_manage', public.can_manage_outlet(h.outlet_id),
      'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'received_vnd', e.received_vnd, 'note', e.note,
                    'by_name', coalesce(nullif(btrim(ep.full_name), ''), ep.email), 'created_at', e.created_at) order by e.seq)
                  from cash_handover_events e left join profiles ep on ep.id = e.created_by where e.handover_id = h.id), '[]'::jsonb)) as x
    from cash_handovers h join outlets o on o.id = h.outlet_id left join profiles pr on pr.id = h.created_by
    where auth.uid() is not null and public.can_access_outlet(h.outlet_id)
      and (p_outlet is null or h.outlet_id = p_outlet)
      and (p_from is null or h.business_date >= p_from) and (p_to is null or h.business_date <= p_to)) q
$$;

-- Ghi cuối ngày chụp lại tiền giao chủ trong ca
alter table public.day_ends add column if not exists cash_taken_vnd int not null default 0;
create or replace function public.trg_day_end_cash_given() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.cash_given_open_vnd := public._cash_given(new.outlet_id, new.business_date, false);
  new.cash_given_vnd := public._cash_given(new.outlet_id, new.business_date, true);
  new.cash_taken_vnd := public._cash_taken(new.outlet_id, new.business_date);
  return new;
end $$;

-- Mọi chỗ tính két lệch trừ tiền giao chủ trong ca khỏi số lẽ ra trong hộp
do $$
declare f text; v_def text; v_new text; a text;
begin
  foreach f in array array['fn_attention', 'fn_chain_overview', 'fn_shrinkage', 'fn_staff_month'] loop
    select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.proname = f and p.pronamespace = 'public'::regnamespace;
    v_new := v_def;
    foreach a in array array['d', 'de'] loop
      v_new := replace(v_new, format('coalesce(%1$s.cash_open_vnd, 0) + coalesce(%1$s.cash_given_vnd, 0) - coalesce(%1$s.shift_expense_vnd, 0)', a),
                              format('coalesce(%1$s.cash_open_vnd, 0) + coalesce(%1$s.cash_given_vnd, 0) - coalesce(%1$s.cash_taken_vnd, 0) - coalesce(%1$s.shift_expense_vnd, 0)', a));
    end loop;
    if v_new = v_def then raise exception 'không vá được %', f; end if;
    execute v_new;
  end loop;
  select pg_get_functiondef('public.trg_day_end_notify()'::regprocedure) into v_def;
  v_new := replace(v_def, 'new.cash_counted_vnd - coalesce(new.cash_open_vnd, 0) - coalesce(new.cash_given_vnd, 0) - coalesce(new.expected_cash_vnd, 0) + coalesce(new.shift_expense_vnd, 0)',
                          'new.cash_counted_vnd - coalesce(new.cash_open_vnd, 0) - coalesce(new.cash_given_vnd, 0) + coalesce(new.cash_taken_vnd, 0) - coalesce(new.expected_cash_vnd, 0) + coalesce(new.shift_expense_vnd, 0)');
  if v_new = v_def then raise exception 'không vá được trg_day_end_notify'; end if;
  execute v_new;
  select pg_get_functiondef('public.fn_post_day_end(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, 'v_cash - coalesce(v_open, 0) - public._cash_given(v_outlet, v_date, true) + public._shift_expense(v_outlet, v_date) - v_ecash',
                          'v_cash - coalesce(v_open, 0) - public._cash_given(v_outlet, v_date, true) + public._cash_taken(v_outlet, v_date) + public._shift_expense(v_outlet, v_date) - v_ecash');
  if v_new = v_def then raise exception 'không vá được fn_post_day_end'; end if;
  execute v_new;
end $$;
