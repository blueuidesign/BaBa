-- 0088 · Bàn giao tiền mặt giữa nhân viên và chủ (thiết kế TM01–TM09)
-- Nguồn: tin nhắn thoại của Hà (Tùng chuyển 08/12/2026 15:13) và Tùng 08/12/2026 15:30, ghi ở docs/Thong_tin_cung_cap.md:
--   · nhân viên để lại 200.000 trong két cho hôm sau (dùng chung mọi cơ sở), giao phần còn lại cho chủ;
--   · không bắt giao mỗi ngày: hôm nay chưa giao thì tiền nằm lại trong két, hôm sau giao gộp;
--   · chủ bấm đã nhận đủ, hoặc ghi số thực nhận kèm ghi chú khi thiếu;
--   · có lịch sử; đã bấm đã nhận mà đổi thành chưa nhận thì phải có lý do;
--   · chủ tự đứng bán cũng ghi bàn giao.
-- Sổ chỉ thêm: mỗi lần bấm là một dòng mới trong cash_handover_events, không sửa, không xóa.
-- Bàn giao tiền không đụng tới kho và không làm đổi lãi lỗ.

create table public.org_cash_settings (
  org_id uuid primary key references public.orgs(id),
  keep_vnd integer not null default 200000 check (keep_vnd >= 0),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
insert into public.org_cash_settings (org_id) select id from public.orgs on conflict do nothing;

-- Mỗi lần nhân viên báo giao tiền. declared_vnd = 0 nghĩa là "hôm nay chưa giao".
create table public.cash_handovers (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  client_id uuid unique,
  business_date date not null,
  day_end_id uuid references public.day_ends(id),
  box_vnd integer not null check (box_vnd >= 0),
  keep_vnd integer not null check (keep_vnd >= 0),
  declared_vnd integer not null check (declared_vnd >= 0),
  self_received boolean not null default false,
  note text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (box_vnd = keep_vnd + declared_vnd)
);
create index cash_handovers_outlet_date on public.cash_handovers (outlet_id, business_date desc, created_at desc);

-- Lịch sử: chủ nhận đủ, nhận thiếu, nhận thừa, đổi thành chưa nhận, hủy lần báo giao
create table public.cash_handover_events (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,  -- thứ tự ghi; không dựa vào created_at vì nhiều lần bấm có thể trùng giờ
  handover_id uuid not null references public.cash_handovers(id),
  client_id uuid unique,
  kind text not null check (kind in ('received', 'short', 'over', 'unreceived', 'cancelled')),
  received_vnd integer check (received_vnd >= 0),
  note text,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index cash_handover_events_handover on public.cash_handover_events (handover_id, seq);

alter table public.org_cash_settings enable row level security;
alter table public.cash_handovers enable row level security;
alter table public.cash_handover_events enable row level security;
create policy org_cash_settings_read on public.org_cash_settings for select to authenticated using (
  exists (select 1 from public.outlets o where o.org_id = org_cash_settings.org_id and public.can_access_outlet(o.id)));
create policy cash_handovers_read on public.cash_handovers for select to authenticated using (public.can_access_outlet(outlet_id));
create policy cash_handover_events_read on public.cash_handover_events for select to authenticated using (
  exists (select 1 from public.cash_handovers h where h.id = cash_handover_events.handover_id and public.can_access_outlet(h.outlet_id)));

-- Số tiền mặc định để lại trong két của cơ sở
create or replace function public.cash_keep_default(p_outlet uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select s.keep_vnd from org_cash_settings s join outlets o on o.org_id = s.org_id where o.id = p_outlet), 200000)
$$;

-- Trạng thái hiện tại của một lần báo giao: pending, skipped, received, short, over, unreceived, cancelled
create or replace function public._cash_handover_state(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select e.kind from cash_handover_events e where e.handover_id = p_id order by e.seq desc limit 1),
    (select case when h.declared_vnd = 0 then 'skipped' else 'pending' end from cash_handovers h where h.id = p_id))
$$;
revoke all on function public._cash_handover_state(uuid) from public, anon, authenticated;

-- Admin đổi số tiền để lại trong két (dùng chung mọi cơ sở)
create or replace function public.fn_set_cash_keep(p_vnd integer) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_org_admin() then raise exception 'Chỉ admin được đổi số tiền để lại trong két' using errcode = '42501'; end if;
  if p_vnd is null or p_vnd < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
  insert into org_cash_settings (org_id, keep_vnd, updated_by) select id, p_vnd, auth.uid() from orgs
  on conflict (org_id) do update set keep_vnd = excluded.keep_vnd, updated_by = excluded.updated_by, updated_at = now();
  return jsonb_build_object('keep_vnd', p_vnd);
end $$;

-- Nhân viên (hoặc chủ tự đứng bán) báo giao tiền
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

-- Chủ nhận tiền: đủ, thiếu hoặc thừa. Khác số nhân viên báo thì bắt buộc ghi chú.
create or replace function public.fn_confirm_cash_handover(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p->>'handover_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  h cash_handovers; v_recv int; v_kind text; v_state text; v_ev uuid;
begin
  select * into h from cash_handovers where id = v_id;
  if not found or auth.uid() is null or not public.can_manage_outlet(h.outlet_id) then
    raise exception 'Chỉ chủ cơ sở được xác nhận đã nhận tiền' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_ev from cash_handover_events where client_id = v_client;
    if found then return jsonb_build_object('id', v_ev, 'duplicate', true); end if;
  end if;
  v_state := public._cash_handover_state(v_id);
  if v_state not in ('pending', 'unreceived') then
    raise exception 'Lần giao tiền này không ở trạng thái chờ nhận' using errcode = 'P0001';
  end if;
  v_recv := coalesce(nullif(p->>'received_vnd', '')::int, h.declared_vnd);
  if v_recv < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
  v_kind := case when v_recv = h.declared_vnd then 'received' when v_recv < h.declared_vnd then 'short' else 'over' end;
  if v_kind <> 'received' and v_note is null then
    raise exception 'Số thực nhận khác số nhân viên báo giao. Ghi chú lý do rồi lưu lại.' using errcode = 'P0001';
  end if;
  insert into cash_handover_events (handover_id, client_id, kind, received_vnd, note) values (v_id, v_client, v_kind, v_recv, v_note) returning id into v_ev;
  return jsonb_build_object('id', v_ev, 'kind', v_kind, 'received_vnd', v_recv, 'diff_vnd', v_recv - h.declared_vnd);
end $$;

-- Đổi "đã nhận" thành "chưa nhận": bắt buộc lý do
create or replace function public.fn_unreceive_cash_handover(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p->>'handover_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_reason text := nullif(btrim(coalesce(p->>'reason', '')), '');
  h cash_handovers; v_ev uuid;
begin
  select * into h from cash_handovers where id = v_id;
  if not found or auth.uid() is null or not public.can_manage_outlet(h.outlet_id) then
    raise exception 'Chỉ chủ cơ sở được đổi trạng thái nhận tiền' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_ev from cash_handover_events where client_id = v_client;
    if found then return jsonb_build_object('id', v_ev, 'duplicate', true); end if;
  end if;
  if public._cash_handover_state(v_id) not in ('received', 'short', 'over') then
    raise exception 'Lần giao tiền này chưa được ghi là đã nhận' using errcode = 'P0001';
  end if;
  if v_reason is null then raise exception 'Ghi lý do đổi thành chưa nhận' using errcode = 'P0001'; end if;
  insert into cash_handover_events (handover_id, client_id, kind, note) values (v_id, v_client, 'unreceived', v_reason) returning id into v_ev;
  return jsonb_build_object('id', v_ev);
end $$;

-- Hủy lần báo giao khi chủ chưa nhận (báo nhầm số): người báo hoặc chủ cơ sở
create or replace function public.fn_cancel_cash_handover(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p->>'handover_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  h cash_handovers; v_ev uuid;
begin
  select * into h from cash_handovers where id = v_id;
  if not found or auth.uid() is null or not (public.can_manage_outlet(h.outlet_id) or (h.created_by = auth.uid() and public.can_access_outlet(h.outlet_id))) then
    raise exception 'Chỉ người đã báo giao hoặc chủ cơ sở được hủy lần báo này' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_ev from cash_handover_events where client_id = v_client;
    if found then return jsonb_build_object('id', v_ev, 'duplicate', true); end if;
  end if;
  if public._cash_handover_state(v_id) not in ('pending', 'skipped', 'unreceived') then
    raise exception 'Chủ đã nhận tiền của lần báo này. Nhờ chủ đổi thành chưa nhận trước khi hủy.' using errcode = 'P0001';
  end if;
  insert into cash_handover_events (handover_id, client_id, kind, note) values (v_id, v_client, 'cancelled', nullif(btrim(coalesce(p->>'reason', '')), '')) returning id into v_ev;
  return jsonb_build_object('id', v_ev);
end $$;

-- Danh sách bàn giao kèm lịch sử và tên người, cho cả chủ (mọi cơ sở mình quản lý) và nhân viên (cơ sở của mình)
create or replace function public.fn_cash_handovers(p_outlet uuid default null, p_from date default null, p_to date default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x->>'business_date') desc, (x->>'created_at') desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', h.id, 'outlet_id', h.outlet_id, 'outlet_name', o.name, 'business_date', h.business_date,
      'box_vnd', h.box_vnd, 'keep_vnd', h.keep_vnd, 'declared_vnd', h.declared_vnd, 'self_received', h.self_received, 'note', h.note,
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

revoke all on function public.cash_keep_default(uuid), public.fn_set_cash_keep(integer), public.fn_declare_cash_handover(jsonb), public.fn_confirm_cash_handover(jsonb),
  public.fn_unreceive_cash_handover(jsonb), public.fn_cancel_cash_handover(jsonb), public.fn_cash_handovers(uuid, date, date) from public, anon;
grant execute on function public.cash_keep_default(uuid), public.fn_set_cash_keep(integer), public.fn_declare_cash_handover(jsonb), public.fn_confirm_cash_handover(jsonb),
  public.fn_unreceive_cash_handover(jsonb), public.fn_cancel_cash_handover(jsonb), public.fn_cash_handovers(uuid, date, date) to authenticated;
