-- 0155 · Bàn giao tiền (Tùng 11/12 10:35, 10:42; thiết kế BG01–BG04, KT10–KT11)
-- Bước Bàn giao tiền riêng, luôn bấm được: nhân viên đưa chủ toàn bộ tiền mặt (give_vnd), chủ đưa lại làm két ngày mai (keep_vnd, mặc định 200.000).
-- Lưu như một lần giao: box_vnd = số nhân viên đưa, keep_vnd = số chủ đưa lại, declared_vnd = phần chủ giữ (box − keep).
-- Chưa ghi cuối ngày thì là giao giữa ca (in_shift), phần chủ giữ được trừ khi kiểm tiền như 0154.
-- Bật lại bước cân nguyên liệu ở Ghi cuối ngày (đã tạm ẩn ở 0149), Tùng 11/12 10:35, 10:42: cho nhân viên dùng thử.

alter table public.cash_handovers add column if not exists handback boolean not null default false;
alter table public.cash_handovers add column if not exists box_avail_vnd int;
comment on column public.cash_handovers.box_avail_vnd is 'Bàn giao sau khi ghi cuối ngày (0155): tiền lẽ ra còn trong két lúc bàn giao; box_vnd lớn hơn số này thì hiện ở Cần xử lý';
comment on column public.cash_handovers.handback is 'Ghi từ bước Bàn giao tiền (0155): box_vnd = nhân viên đưa chủ, keep_vnd = chủ đưa lại';

create or replace function public.fn_declare_cash_handover(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_keep int := nullif(p->>'keep_vnd', '')::int;
  v_amount int := nullif(p->>'amount_vnd', '')::int;
  v_give int := nullif(p->>'give_vnd', '')::int;
  v_late boolean := coalesce((p->>'late')::boolean, false);
  v_box int; v_counted int; v_end uuid; v_id uuid; v_declared int; v_self boolean; v_shift boolean; v_avail int;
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
  if v_date <> public.vn_today() and not v_self and not v_shift then
    raise exception 'Nhân viên chỉ báo giao tiền cho hôm nay. Tiền ngày trước chưa giao thì cộng vào lần giao hôm nay.' using errcode = '42501';
  end if;
  if not v_shift then
    v_avail := greatest(coalesce(v_counted, 0) - coalesce((select sum(h.declared_vnd) from cash_handovers h
                 where h.outlet_id = v_outlet and h.business_date = v_date and not h.in_shift
                   and public._cash_handover_state(h.id) <> 'cancelled'), 0), 0)::int;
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
  insert into cash_handovers (outlet_id, client_id, business_date, day_end_id, box_vnd, keep_vnd, declared_vnd, self_received, note, in_shift, recorded_late, handback, box_avail_vnd)
  values (v_outlet, v_client, v_date, v_end, v_box, v_keep, v_declared, v_self and v_declared > 0, nullif(btrim(coalesce(p->>'note', '')), ''), v_shift, v_late, v_give is not null,
          case when v_give is not null and not v_shift then v_avail end)
  returning id into v_id;
  if v_self and v_declared > 0 then
    insert into cash_handover_events (handover_id, kind, received_vnd) values (v_id, 'received', v_declared);
  end if;
  return jsonb_build_object('id', v_id, 'box_vnd', v_box, 'keep_vnd', v_keep, 'declared_vnd', v_declared, 'in_shift', v_shift,
    'state', public._cash_handover_state(v_id));
end $$;

create or replace function public.trg_cash_handover_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.declared_vnd > 0 and not new.self_received then
    perform public._notify(new.outlet_id, 'cash_handover', 'info',
      public._person_label(new.created_by) || case when new.handback then ' bàn giao ' || public._vnd(new.box_vnd) || ' tiền mặt'
                                                   else ' báo giao ' || public._vnd(new.declared_vnd) || ' tiền mặt' end,
      'Ngày ' || to_char(new.business_date, 'DD/MM') || ' · '
        || case when new.handback then 'chủ đưa lại ' || public._vnd(new.keep_vnd) || ', chủ giữ ' || public._vnd(new.declared_vnd)
                when new.in_shift then case when new.recorded_late then 'giao trong ca, ghi lúc kiểm tiền' else 'giao giữa ca' end
                else 'để lại ' || public._vnd(new.keep_vnd) || ' trong két' end || ' · bấm để nhận',
      '/tien-mat', 'cash-' || new.id, 'managers');
  end if;
  return new;
end $$;

create or replace function public.fn_cash_handovers(p_outlet uuid default null, p_from date default null, p_to date default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x->>'business_date') desc, (x->>'created_at') desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', h.id, 'outlet_id', h.outlet_id, 'outlet_name', o.name, 'business_date', h.business_date,
      'box_vnd', h.box_vnd, 'keep_vnd', h.keep_vnd, 'declared_vnd', h.declared_vnd, 'self_received', h.self_received, 'note', h.note,
      'in_shift', h.in_shift, 'recorded_late', h.recorded_late, 'handback', h.handback, 'box_avail_vnd', h.box_avail_vnd,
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

-- Cần xử lý: bàn giao nhiều hơn tiền trong két (chủ và nhân viên đều thấy, như 0121)
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_attention(date)'::regprocedure) into v_def;
  v_new := replace(v_def, '    -- Nguyên liệu lệch vượt mức khi cân cuối ngày', $r$    -- 0155: bàn giao nhiều hơn tiền lẽ ra trong két (Tùng 11/12 10:44)
    select 'tien', 3, m.id, m.name,
           m.name || ': bàn giao ' || public._vnd(h.box_vnd) || ', nhiều hơn két ' || public._vnd(h.box_vnd - h.box_avail_vnd),
           public._person_label(h.created_by) || ' bàn giao · két lẽ ra còn ' || public._vnd(h.box_avail_vnd),
           '/bao-cao-ngay?o=' || m.id || '&d=' || h.business_date, h.created_at
      from mine m join cash_handovers h on h.outlet_id = m.id and h.business_date = v_date
     where h.handback and h.box_avail_vnd is not null and h.box_vnd > h.box_avail_vnd
       and public._cash_handover_state(h.id) <> 'cancelled'
    union all
    -- Nguyên liệu lệch vượt mức khi cân cuối ngày$r$);
  if v_new = v_def then raise exception 'không vá được fn_attention'; end if;
  execute v_new;
end $$;

-- Bật lại bước cân nguyên liệu ở Ghi cuối ngày
update public.org_kitchen_settings set weigh_enabled = true where weigh_enabled = false;
