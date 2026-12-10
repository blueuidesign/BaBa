-- 0148 (chạy lên production với tên 0146_chu_giao_tien_mat) · Chủ giao tiền mặt cho chi nhánh (Tùng 10/12/2026 20:26, 20:29, 20:34; thiết kế GT01–GT06)
-- Chủ (ở bếp chính hoặc chủ chi nhánh) lập phiếu giao tiền; nhân viên chi nhánh xác nhận đã nhận đủ hoặc ghi số thực nhận kèm lý do.
-- Phiếu tính vào két ngày chủ giao (business_date lúc lập). Chưa nhận thì tính theo số chủ ghi; đã nhận thì theo số thực nhận; hủy thì không tính.
-- Giao trước lúc đếm két đầu ca thì đã nằm trong két đầu ca (chỉ ghi chú); giao sau lúc đó là "Chủ giao tiền mặt trong ca", cộng vào số lẽ ra trong hộp.
-- Mỗi bước là một dòng trong cash_give_events, không sửa, không xóa.

create table if not exists public.cash_gives (
  id uuid primary key default gen_random_uuid(),
  client_id uuid unique,
  outlet_id uuid not null references public.outlets(id),
  from_outlet uuid references public.outlets(id),
  business_date date not null default public.vn_today(),
  amount_vnd int not null check (amount_vnd > 0),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists cash_gives_outlet_date on public.cash_gives (outlet_id, business_date);

create table if not exists public.cash_give_events (
  id uuid primary key default gen_random_uuid(),
  give_id uuid not null references public.cash_gives(id),
  kind text not null check (kind in ('received', 'cancelled')),
  received_vnd int check (received_vnd >= 0),
  reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists cash_give_events_give on public.cash_give_events (give_id);

alter table public.cash_gives enable row level security;
alter table public.cash_give_events enable row level security;
drop policy if exists cash_gives_read on public.cash_gives;
create policy cash_gives_read on public.cash_gives for select to authenticated
  using (public.can_access_outlet(outlet_id) or (from_outlet is not null and public.can_manage_outlet(from_outlet)));
drop policy if exists cash_give_events_read on public.cash_give_events;
create policy cash_give_events_read on public.cash_give_events for select to authenticated
  using (exists (select 1 from public.cash_gives g where g.id = give_id
                  and (public.can_access_outlet(g.outlet_id) or (g.from_outlet is not null and public.can_manage_outlet(g.from_outlet)))));

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in
  ('reorder', 'expiry', 'day_close_missing', 'count_diff', 'invite', 'info', 'attendance_missing', 'attendance_late', 'checkout_missing',
   'day_end_missing', 'day_end_posted', 'day_end_edit', 'cash_handover', 'cash_open', 'attendance_pending', 'cash_give', 'cash_give_received'));

-- Trạng thái suy ra từ sự kiện mới nhất: pending / received / short / over / cancelled; số tính vào két
create or replace function public._cash_give_state(p_id uuid, out state text, out effective_vnd int, out received_vnd int, out received_at timestamptz, out reason text)
language sql stable security definer set search_path = public as $$
  select case when e.kind is null then 'pending' when e.kind = 'cancelled' then 'cancelled'
              when e.received_vnd = g.amount_vnd then 'received' when e.received_vnd < g.amount_vnd then 'short' else 'over' end,
         case when e.kind = 'cancelled' then 0 when e.kind = 'received' then e.received_vnd else g.amount_vnd end,
         case when e.kind = 'received' then e.received_vnd end, e.created_at, e.reason
    from cash_gives g left join lateral (select * from cash_give_events x where x.give_id = g.id order by x.created_at desc limit 1) e on true
   where g.id = p_id
$$;
revoke all on function public._cash_give_state(uuid) from public, anon, authenticated;

-- Tiền chủ giao trong ngày, tách phần trước lúc đếm két đầu ca (nằm trong két đầu ca) và phần trong ca
create or replace function public._cash_given(p_outlet uuid, p_date date, p_in_shift boolean) returns int
language sql stable security definer set search_path = public as $$
  with o as (select max(created_at) as at from cash_opens where outlet_id = p_outlet and business_date = p_date)
  select coalesce(sum((public._cash_give_state(g.id)).effective_vnd), 0)::int
    from cash_gives g, o
   where g.outlet_id = p_outlet and g.business_date = p_date
     and case when p_in_shift then o.at is null or g.created_at > o.at else o.at is not null and g.created_at <= o.at end
$$;
revoke all on function public._cash_given(uuid, date, boolean) from public, anon, authenticated;

create or replace function public.fn_post_cash_give(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_from uuid := nullif(p->>'from_outlet', '')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_amount int := nullif(p->>'amount_vnd', '')::int;
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_id uuid;
begin
  if auth.uid() is null or not (public.can_manage_outlet(v_outlet) or (v_from is not null and public.can_manage_outlet(v_from)
       and exists (select 1 from outlets o where o.id = v_outlet and o.kitchen_id = v_from))) then
    raise exception 'Chỉ chủ cơ sở giao tiền cho chi nhánh được.' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from cash_gives where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_amount is null or v_amount <= 0 then raise exception 'Số tiền giao phải lớn hơn 0.' using errcode = 'P0001'; end if;
  insert into cash_gives (client_id, outlet_id, from_outlet, amount_vnd, note) values (v_client, v_outlet, v_from, v_amount, v_note) returning id into v_id;
  perform public._notify(v_outlet, 'cash_give', 'info', 'Chủ giao ' || public._vnd(v_amount) || ' đ tiền mặt',
    public._person_label(auth.uid()) || coalesce(' · ' || v_note, '') || ' · bấm để xác nhận đã nhận', '/', 'cash-give-' || v_id, 'all');
  return jsonb_build_object('id', v_id);
end $$;
grant execute on function public.fn_post_cash_give(jsonb) to authenticated;

create or replace function public.fn_receive_cash_give(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p->>'give_id')::uuid;
  v_got int := nullif(p->>'received_vnd', '')::int;
  v_reason text := nullif(btrim(coalesce(p->>'reason', '')), '');
  g cash_gives; s record;
begin
  select * into g from cash_gives where id = v_id;
  if not found or auth.uid() is null or not public.can_access_outlet(g.outlet_id) then raise exception 'Bạn không có quyền nhận phiếu này.' using errcode = '42501'; end if;
  s := public._cash_give_state(v_id);
  if s.state <> 'pending' then raise exception 'Phiếu này đã % rồi.', case when s.state = 'cancelled' then 'bị hủy' else 'nhận' end using errcode = 'P0001'; end if;
  v_got := coalesce(v_got, g.amount_vnd);
  if v_got < 0 then raise exception 'Số tiền không được âm.' using errcode = 'P0001'; end if;
  if v_got <> g.amount_vnd and v_reason is null then raise exception 'Số nhận khác số chủ ghi. Ghi lý do rồi xác nhận lại.' using errcode = 'P0001'; end if;
  insert into cash_give_events (give_id, kind, received_vnd, reason) values (v_id, 'received', v_got, v_reason);
  perform public._notify(g.outlet_id, 'cash_give_received', case when v_got = g.amount_vnd then 'ok' else 'warn' end,
    case when v_got = g.amount_vnd then 'Đã nhận đủ ' || public._vnd(v_got) || ' đ tiền chủ giao'
         else 'Nhận ' || public._vnd(v_got) || ' đ, ' || case when v_got < g.amount_vnd then 'thiếu ' else 'thừa ' end || public._vnd(abs(g.amount_vnd - v_got)) || ' đ so với phiếu' end,
    public._person_label(auth.uid()) || coalesce(' · lý do: ' || v_reason, ''), '/giao-tien', 'cash-give-rcv-' || v_id,
    case when g.created_by is not null then 'user' else 'managers' end, g.created_by);
  return jsonb_build_object('id', v_id, 'received_vnd', v_got);
end $$;
grant execute on function public.fn_receive_cash_give(jsonb) to authenticated;

create or replace function public.fn_cancel_cash_give(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p->>'give_id')::uuid;
  v_reason text := nullif(btrim(coalesce(p->>'reason', '')), '');
  g cash_gives;
begin
  select * into g from cash_gives where id = v_id;
  if not found or auth.uid() is null or not (public.can_manage_outlet(g.outlet_id) or (g.from_outlet is not null and public.can_manage_outlet(g.from_outlet))) then
    raise exception 'Chỉ chủ cơ sở hủy được phiếu giao tiền.' using errcode = '42501';
  end if;
  if (public._cash_give_state(v_id)).state <> 'pending' then raise exception 'Phiếu đã nhận hoặc đã hủy, không hủy được. Sai thì giao phiếu mới.' using errcode = 'P0001'; end if;
  if v_reason is null then raise exception 'Ghi lý do hủy.' using errcode = 'P0001'; end if;
  insert into cash_give_events (give_id, kind, reason) values (v_id, 'cancelled', v_reason);
  return jsonb_build_object('id', v_id);
end $$;
grant execute on function public.fn_cancel_cash_give(jsonb) to authenticated;

-- Danh sách phiếu: của một chi nhánh, hoặc mọi chi nhánh của một bếp
create or replace function public.fn_cash_gives(p_outlet uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'outlet_id', g.outlet_id, 'outlet', o.name, 'business_date', g.business_date,
           'amount_vnd', g.amount_vnd, 'note', g.note, 'created_at', g.created_at, 'by', public._person_label(g.created_by),
           'state', s.state, 'effective_vnd', s.effective_vnd, 'received_vnd', s.received_vnd, 'received_at', s.received_at, 'reason', s.reason,
           'can_cancel', s.state = 'pending' and (public.can_manage_outlet(g.outlet_id) or (g.from_outlet is not null and public.can_manage_outlet(g.from_outlet))))
           order by g.created_at desc), '[]'::jsonb)
    from cash_gives g join outlets o on o.id = g.outlet_id, lateral public._cash_give_state(g.id) s
   where (g.outlet_id = p_outlet or o.kitchen_id = p_outlet) and g.business_date between p_from and p_to
     and (public.can_access_outlet(g.outlet_id) or (g.from_outlet is not null and public.can_manage_outlet(g.from_outlet)))
$$;
grant execute on function public.fn_cash_gives(uuid, date, date) to authenticated;

-- Ghi cuối ngày chụp lại tiền chủ giao: phần trong két đầu ca và phần trong ca
alter table public.day_ends add column if not exists cash_given_open_vnd int not null default 0;
alter table public.day_ends add column if not exists cash_given_vnd int not null default 0;
create or replace function public.trg_day_end_cash_given() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.cash_given_open_vnd := public._cash_given(new.outlet_id, new.business_date, false);
  new.cash_given_vnd := public._cash_given(new.outlet_id, new.business_date, true);
  return new;
end $$;
drop trigger if exists day_end_cash_given on public.day_ends;
create trigger day_end_cash_given before insert on public.day_ends for each row execute function public.trg_day_end_cash_given();

-- Mọi chỗ tính két lệch cộng tiền chủ giao trong ca vào số lẽ ra trong hộp
do $$
declare f text; v_def text; v_new text; a text;
begin
  foreach f in array array['fn_attention', 'fn_chain_overview', 'fn_shrinkage', 'fn_staff_month'] loop
    select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.proname = f and p.pronamespace = 'public'::regnamespace;
    v_new := v_def;
    foreach a in array array['d', 'de'] loop
      v_new := replace(v_new, format('coalesce(%1$s.cash_open_vnd, 0) - coalesce(%1$s.shift_expense_vnd, 0)', a),
                              format('coalesce(%1$s.cash_open_vnd, 0) + coalesce(%1$s.cash_given_vnd, 0) - coalesce(%1$s.shift_expense_vnd, 0)', a));
    end loop;
    if v_new = v_def then raise exception 'không vá được %', f; end if;
    execute v_new;
  end loop;
  select pg_get_functiondef('public.trg_day_end_notify()'::regprocedure) into v_def;
  v_new := replace(v_def, 'new.cash_counted_vnd - coalesce(new.cash_open_vnd, 0) - coalesce(new.expected_cash_vnd, 0) + coalesce(new.shift_expense_vnd, 0)',
                          'new.cash_counted_vnd - coalesce(new.cash_open_vnd, 0) - coalesce(new.cash_given_vnd, 0) - coalesce(new.expected_cash_vnd, 0) + coalesce(new.shift_expense_vnd, 0)');
  if v_new = v_def then raise exception 'không vá được trg_day_end_notify'; end if;
  execute v_new;
  select pg_get_functiondef('public.fn_post_day_end(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, 'v_cash - coalesce(v_open, 0) + public._shift_expense(v_outlet, v_date) - v_ecash',
                          'v_cash - coalesce(v_open, 0) - public._cash_given(v_outlet, v_date, true) + public._shift_expense(v_outlet, v_date) - v_ecash');
  if v_new = v_def then raise exception 'không vá được fn_post_day_end'; end if;
  execute v_new;
end $$;

-- Cần xử lý: phiếu giao tiền chưa nhận từ hôm trước, nhân viên nhận khác số chủ ghi
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.proname = 'fn_attention' and p.pronamespace = 'public'::regnamespace;
  -- Neo vào đầu CTE items (bản trên production không giữ dòng chú thích)
  v_new := regexp_replace(v_def, 'items as \(\n', $r$items as (
    -- 0146: tiền chủ giao chưa nhận từ hôm trước, hoặc nhận khác số
    select 'tien' as kind, 2 as level, m.id as outlet_id, m.name as outlet,
           m.name || ': ' || case when s.state = 'pending' then 'tiền chủ giao ' || public._vnd(g.amount_vnd) || ' chưa xác nhận nhận'
                                  else 'nhận tiền chủ giao ' || case when s.state = 'short' then 'thiếu ' else 'thừa ' end || public._vnd(abs(g.amount_vnd - s.received_vnd)) end as title,
           'Phiếu ngày ' || to_char(g.business_date, 'DD/MM') || coalesce(' · lý do: ' || s.reason, '') as sub, '/giao-tien' as link, g.created_at as at
      from mine m join cash_gives g on g.outlet_id = m.id, lateral public._cash_give_state(g.id) s
     where (s.state = 'pending' and g.business_date < public.vn_today() and g.business_date >= v_date - 7)
        or (s.state in ('short', 'over') and g.business_date = v_date)
    union all
$r$);
  if v_new = v_def then raise exception 'không vá được fn_attention (giao tiền)'; end if;
  execute v_new;
end $$;
