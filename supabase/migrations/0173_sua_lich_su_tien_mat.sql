-- 0173 · Chủ cơ sở và admin sửa, hủy lịch sử tiền mặt (Tùng 13/12/2026 08:29, duyệt S1–S11 lúc 20:35–20:44; thiết kế ST01–ST09)
-- Sự cố: Gò Dầu 12/12 10:50 Hà tự giao 387.000 trong khi trong hộp chỉ có 339.000; Phan Văn Hớn 12/12 18:31 ghi Loan đưa 385.600
-- (két lẽ ra 316.000). Trước bản này chỉ hủy được lần giao chưa nhận, không sửa được số.
--   · Sửa được: bàn giao, giao tiền cho chủ (kể cả chủ tự giao), tiền chủ giao cho chi nhánh (kể cả đã nhận), két đầu ngày.
--     Hủy được: bàn giao, giao tiền cho chủ, tiền chủ giao (kể cả đã nhận). Két đầu ngày chỉ sửa, không hủy.
--   · Sổ chỉ thêm: sửa = bản cũ thêm sự kiện "cancelled" (lý do) + bản mới (edit_of) giữ giờ gốc và người ghi gốc;
--     bản cũ đã nhận thì bản mới coi là đã nhận theo số mới. Mỗi lần sửa, hủy ghi một dòng cash_edits.
--   · S8: kết quả két lúc đếm thay số đã sửa vào số chụp: số chụp ở day_ends giữ nguyên, cộng thêm phần chênh của các lần sửa,
--     hủy làm SAU giờ đếm với bản ghi diễn ra TRƯỚC giờ đếm (_cash_fix). Phần chênh này không còn hiện ở "Sau khi đếm".
--   · Cần xử lý: két lệch đổi sau khi sửa; chủ ghi lý do lệch mới (day_end_cash_notes) thì việc đó xong.
--   · Không đổi cơ sở, không đổi ngày; lý do bắt buộc; báo người ghi gốc khi người sửa là người khác.

alter table public.cash_handovers add column if not exists edit_of uuid references public.cash_handovers(id);
alter table public.cash_gives add column if not exists edit_of uuid references public.cash_gives(id);
alter table public.cash_opens add column if not exists edit_of uuid references public.cash_opens(id);

create table if not exists public.cash_edits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid unique,
  kind text not null check (kind in ('handover', 'give', 'open')),
  outlet_id uuid not null references public.outlets(id),
  business_date date not null,
  old_id uuid not null,
  new_id uuid,                    -- null: hủy
  reason text not null check (btrim(reason) <> ''),
  old_vnd int not null,           -- số đang tính trước khi sửa: giao chủ = chủ giữ; chủ giao = số đang có hiệu lực; két đầu = số đếm
  new_vnd int not null,           -- 0 khi hủy
  orig_at timestamptz not null,   -- giờ gốc của bản ghi
  in_shift boolean not null default false,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists cash_edits_outlet_date on public.cash_edits (outlet_id, business_date, created_at);
alter table public.cash_edits enable row level security;
drop policy if exists cash_edits_read on public.cash_edits;
create policy cash_edits_read on public.cash_edits for select to authenticated using (public.can_access_outlet(outlet_id));

-- Lý do lệch két mới sau khi sửa, chủ ghi ở báo cáo cuối ngày (ST09)
create table if not exists public.day_end_cash_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid unique,
  day_end_id uuid not null references public.day_ends(id),
  reason text not null check (btrim(reason) <> ''),
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists day_end_cash_notes_day_end on public.day_end_cash_notes (day_end_id, created_at);
alter table public.day_end_cash_notes enable row level security;
drop policy if exists day_end_cash_notes_read on public.day_end_cash_notes;
create policy day_end_cash_notes_read on public.day_end_cash_notes for select to authenticated
  using (exists (select 1 from public.day_ends d where d.id = day_end_id and public.can_access_outlet(d.outlet_id)));

-- Phần chênh do sửa, hủy sau giờ đếm của một bản ghi cuối ngày: két đầu ca, chủ giao trong ca, giao chủ trong ca
create or replace function public._cash_fix_d(p_day_end uuid, out fo int, out fg int, out ft int)
language sql stable security definer set search_path = public as $$
  with d as (select * from day_ends where id = p_day_end),
  o as (select max(c.created_at) as at from cash_opens c, d where c.outlet_id = d.outlet_id and c.business_date = d.business_date and c.created_at <= d.created_at),
  e as (select x.* from cash_edits x, d where x.outlet_id = d.outlet_id and x.business_date = d.business_date
          and x.created_at > d.created_at and x.orig_at <= d.created_at)
  select coalesce((select sum(new_vnd - old_vnd) from e where kind = 'open'), 0)::int,
         coalesce((select sum(new_vnd - old_vnd) from e, o where kind = 'give' and (o.at is null or e.orig_at > o.at)), 0)::int,
         coalesce((select sum(new_vnd - old_vnd) from e, o where kind = 'handover' and e.in_shift and (o.at is null or e.orig_at > o.at)), 0)::int
$$;
revoke all on function public._cash_fix_d(uuid) from public, anon, authenticated;

-- Phần chênh + danh sách các lần sửa, hủy sau giờ đếm cho bản ghi cuối ngày đang dùng của một ngày (để màn báo cáo hiện)
create or replace function public._cash_fix(p_outlet uuid, p_date date) returns jsonb
language sql stable security definer set search_path = public as $$
  with d as (select * from day_ends where outlet_id = p_outlet and business_date = p_date and status = 'active' order by created_at desc limit 1),
  f as (select x.* from d, lateral public._cash_fix_d(d.id) x),
  o as (select max(c.created_at) as at from cash_opens c, d where c.outlet_id = d.outlet_id and c.business_date = d.business_date and c.created_at <= d.created_at),
  e as (select x.*, case when x.kind = 'open' then 'cash_open_vnd'
                         when x.kind = 'give' and (o.at is null or x.orig_at > o.at) then 'cash_given_vnd'
                         when x.kind = 'handover' and x.in_shift and (o.at is null or x.orig_at > o.at) then 'cash_taken_vnd' end as key
          from cash_edits x, d, o
         where x.outlet_id = d.outlet_id and x.business_date = d.business_date and x.created_at > d.created_at and x.orig_at <= d.created_at)
  select case when not exists (select 1 from d) then null else jsonb_build_object(
    'cash_open_vnd', (select fo from f), 'cash_given_vnd', (select fg from f), 'cash_taken_vnd', (select ft from f),
    'edits', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'key', e.key, 'record_id', coalesce(e.new_id, e.old_id),
               'old_vnd', e.old_vnd, 'new_vnd', e.new_vnd, 'cancel', e.new_id is null, 'orig_at', e.orig_at, 'at', e.created_at,
               'by', public._person_label(e.created_by), 'reason', e.reason) order by e.created_at) from e where e.key is not null), '[]'::jsonb),
    'note', (select jsonb_build_object('reason', n.reason, 'at', n.created_at, 'by', public._person_label(n.created_by))
               from day_end_cash_notes n, d where n.day_end_id = d.id
                and n.created_at > coalesce((select max(e.created_at) from e where e.key is not null), '-infinity'::timestamptz)
              order by n.created_at desc limit 1)) end
$$;
revoke all on function public._cash_fix(uuid, date) from public, anon, authenticated;

-- Lệch lúc đếm: số chụp + phần đã sửa (thay cho bản 0171)
create or replace function public._cash_diff_count(p_outlet uuid, p_date date, p_counted int) returns int
language sql stable security definer set search_path = public as $$
  select case when p_counted is null then null else p_counted - (
    select coalesce(d.cash_open_vnd, 0) + coalesce(d.cash_given_vnd, 0) + coalesce(d.expected_cash_vnd, 0) - coalesce(d.shift_expense_vnd, 0) - coalesce(d.cash_taken_vnd, 0)
           + fx.fo + fx.fg - fx.ft
      from day_ends d cross join lateral public._cash_fix_d(d.id) fx
     where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active' order by d.created_at desc limit 1) end
$$;
revoke all on function public._cash_diff_count(uuid, date, int) from public, anon, authenticated;

-- Số tính lại cho màn báo cáo: thêm phần đã sửa (fix)
create or replace function public.fn_cash_live_days(p_outlets uuid[], p_from date, p_to date)
returns table(outlet_id uuid, business_date date, live jsonb)
language sql stable security definer set search_path = public as $$
  select d.outlet_id, d.business_date, public._cash_live(d.outlet_id, d.business_date) || jsonb_build_object('fix', public._cash_fix(d.outlet_id, d.business_date))
    from day_ends d
   where d.outlet_id = any(p_outlets) and d.status = 'active' and d.business_date between p_from and p_to
     and public.can_access_outlet(d.outlet_id)
$$;

do $$
declare v_def text; v_new text;
begin
  -- 1. Sau khi đếm: so với số lúc đếm đã thay phần sửa, để phần sửa không hiện thêm ở "Sau khi đếm"
  select pg_get_functiondef('public._cash_after_count(uuid, date)'::regprocedure) into v_def;
  v_new := replace(v_def,
$o$    select d.created_at as t, d.cash_counted_vnd as counted,
           coalesce(d.cash_open_vnd, 0) + coalesce(d.cash_given_vnd, 0) + coalesce(d.expected_cash_vnd, 0)
             - coalesce(d.shift_expense_vnd, 0) - coalesce(d.cash_taken_vnd, 0) as box_at,
           d.cash_open_vnd, d.cash_given_vnd, d.shift_expense_vnd, d.cash_taken_vnd, d.expected_cash_vnd
      from day_ends d where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active'$o$,
$n$    select d.created_at as t, d.cash_counted_vnd as counted,
           coalesce(d.cash_open_vnd, 0) + coalesce(d.cash_given_vnd, 0) + coalesce(d.expected_cash_vnd, 0)
             - coalesce(d.shift_expense_vnd, 0) - coalesce(d.cash_taken_vnd, 0) + fx.fo + fx.fg - fx.ft as box_at,
           d.cash_open_vnd + fx.fo as cash_open_vnd, coalesce(d.cash_given_vnd, 0) + fx.fg as cash_given_vnd, d.shift_expense_vnd,
           coalesce(d.cash_taken_vnd, 0) + fx.ft as cash_taken_vnd, d.expected_cash_vnd
      from day_ends d cross join lateral public._cash_fix_d(d.id) fx where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active'$n$);
  if v_new = v_def then raise exception 'không vá được _cash_after_count'; end if;
  execute v_new;

  -- 2. Cần xử lý: lệch két tính theo số đã sửa; lệch đổi do sửa thì ghi "sau khi sửa"; chủ ghi lý do lệch mới thì xong
  select pg_get_functiondef('public.fn_attention(date)'::regprocedure) into v_def;
  v_new := replace(v_def,
    'as d0, coalesce(d.cash_counted_vnd, 0) - coalesce(d.cash_open_vnd, 0) - coalesce(d.cash_given_vnd, 0) + coalesce(d.cash_taken_vnd, 0) + coalesce(d.shift_expense_vnd, 0) - coalesce(d.expected_cash_vnd, 0) as diff) x',
    'as d0, public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd) as diff) x');
  if v_new = v_def then raise exception 'không vá được fn_attention (lệch đã sửa)'; end if;
  v_def := v_new;
  v_new := replace(v_def, $o$'lệch đổi sau lúc đếm · '$o$, $n$'lệch đổi sau khi sửa · '$n$);
  v_new := replace(v_new, $o$then 'Lúc đếm ' || case when x.d0$o$, $n$then 'Trước khi sửa ' || case when x.d0$n$);
  if v_new = v_def then raise exception 'không vá được fn_attention (chữ)'; end if;
  v_def := v_new;
  v_new := replace(v_def,
    'where d.cash_counted_vnd is not null and (abs(x.diff) > public._cash_ignore(m.id) or abs(x.diff - x.d0) > public._cash_ignore(m.id))',
    'where d.cash_counted_vnd is not null and (abs(x.diff) > public._cash_ignore(m.id) or abs(x.diff - x.d0) > public._cash_ignore(m.id))
       and not (x.diff <> x.d0 and (public._cash_fix(d.outlet_id, d.business_date)->>''note'') is not null)');
  if v_new = v_def then raise exception 'không vá được fn_attention (lý do lệch mới)'; end if;
  execute v_new;

  -- 3. Thông báo: bản mới, sự kiện nhận do sửa sinh ra thì không báo như lần giao mới (hàm sửa tự báo người ghi gốc)
  select pg_get_functiondef('public.trg_cash_handover_notify()'::regprocedure) into v_def;
  v_new := replace(v_def, E'begin\n  if new.declared_vnd > 0', E'begin\n  if new.edit_of is not null then return new; end if;\n  if new.declared_vnd > 0');
  if v_new = v_def then raise exception 'không vá được trg_cash_handover_notify'; end if;
  execute v_new;
  select pg_get_functiondef('public.trg_cash_event_notify()'::regprocedure) into v_def;
  v_new := replace(v_def, E'  select * into h from cash_handovers where id = new.handover_id;\n',
    E'  select * into h from cash_handovers where id = new.handover_id;\n  if h.edit_of is not null and not exists (select 1 from cash_handover_events where handover_id = h.id and id <> new.id) then return new; end if;\n');
  if v_new = v_def then raise exception 'không vá được trg_cash_event_notify'; end if;
  execute v_new;
  select pg_get_functiondef('public.trg_cash_open_notify()'::regprocedure) into v_def;
  v_new := replace(v_def, E'begin\n  if new.expected_vnd is not null', E'begin\n  if new.edit_of is not null then return new; end if;\n  if new.expected_vnd is not null');
  if v_new = v_def then raise exception 'không vá được trg_cash_open_notify'; end if;
  execute v_new;

  -- 4. Danh sách cho màn Tiền mặt: thêm edit_of
  select pg_get_functiondef('public.fn_cash_handovers(uuid, date, date)'::regprocedure) into v_def;
  v_new := replace(v_def, $o$'state', public._cash_handover_state(h.id),$o$, $n$'state', public._cash_handover_state(h.id), 'edit_of', h.edit_of,$n$);
  if v_new = v_def then raise exception 'không vá được fn_cash_handovers'; end if;
  execute v_new;
  select pg_get_functiondef('public.fn_cash_gives(uuid, date, date)'::regprocedure) into v_def;
  v_new := replace(v_def, $o$'amount_vnd', g.amount_vnd,$o$, $n$'amount_vnd', g.amount_vnd, 'edit_of', g.edit_of,$n$);
  if v_new = v_def then raise exception 'không vá được fn_cash_gives'; end if;
  execute v_new;

  -- 5. Lịch sử bản ghi: giao tiền, chủ giao theo trạng thái thật (đã sửa, đã hủy)
  select pg_get_functiondef('public.fn_history(uuid, date, date)'::regprocedure) into v_def;
  v_new := replace(v_def, 'h.note, h.declared_vnd, ''active'', h.created_by',
    'h.note, h.declared_vnd, case when exists (select 1 from cash_handovers n where n.edit_of = h.id) then ''edited'' when public._cash_handover_state(h.id) = ''cancelled'' then ''reversed'' else ''active'' end, h.created_by');
  if v_new = v_def then raise exception 'không vá được fn_history (giao tiền)'; end if;
  v_def := v_new;
  v_new := replace(v_new, 'g.note, g.amount_vnd, ''active'', g.created_by',
    'g.note, g.amount_vnd, case when exists (select 1 from cash_gives n where n.edit_of = g.id) then ''edited'' when (public._cash_give_state(g.id)).state = ''cancelled'' then ''reversed'' else ''active'' end, g.created_by');
  if v_new = v_def then raise exception 'không vá được fn_history (chủ giao)'; end if;
  v_def := v_new;
  v_new := replace(v_new, 'case when exists (select 1 from cash_opens n where n.outlet_id = co.outlet_id and n.business_date = co.business_date and n.created_at > co.created_at) then ''superseded'' else ''active'' end',
    'case when exists (select 1 from cash_opens n where n.edit_of = co.id) then ''edited'' when exists (select 1 from cash_opens n where n.outlet_id = co.outlet_id and n.business_date = co.business_date and n.created_at > co.created_at) then ''superseded'' else ''active'' end');
  if v_new = v_def then raise exception 'không vá được fn_history (két đầu ngày)'; end if;
  execute v_new;
end $$;

-- Báo người ghi gốc (S10) khi người sửa là người khác
create or replace function public._cash_edit_notify(p_outlet uuid, p_user uuid, p_title text, p_body text, p_key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  perform public._notify(p_outlet, 'cash_handover', 'warn', p_title, p_body || ' · ' || public._person_label(auth.uid()), '/tien-mat/lich-su', p_key, 'user', p_user);
end $$;
revoke all on function public._cash_edit_notify(uuid, uuid, text, text, text) from public, anon, authenticated;

create or replace function public._cash_edit_check(p_outlet uuid, p_reason text, p_client uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is null or not public.can_manage_outlet(p_outlet) then
    raise exception 'Chỉ chủ cơ sở hoặc admin được sửa, hủy lịch sử tiền mặt' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'Chưa lưu: cần lý do sửa, ví dụ Gõ nhầm số' using errcode = 'P0001'; end if;
  if p_client is not null then select coalesce(new_id, old_id) into v from cash_edits where client_id = p_client; end if;
  return v;
end $$;
revoke all on function public._cash_edit_check(uuid, text, uuid) from public, anon, authenticated;

-- Sửa một lần giao tiền cho chủ / bàn giao: số đưa chủ (box) và số để lại két (keep); chủ giữ = box − keep
create or replace function public.fn_edit_cash_handover(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p->>'id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_reason text := btrim(coalesce(p->>'reason', ''));
  v_box int := nullif(p->>'box_vnd', '')::int;
  v_keep int := coalesce(nullif(p->>'keep_vnd', '')::int, 0);
  h cash_handovers; v_state text; v_new uuid; v_dup uuid;
begin
  select * into h from cash_handovers where id = v_id;
  if not found then raise exception 'Không tìm thấy lần giao tiền này' using errcode = 'P0001'; end if;
  v_dup := public._cash_edit_check(h.outlet_id, v_reason, v_client);
  if v_dup is not null then return jsonb_build_object('id', v_dup, 'duplicate', true); end if;
  v_state := public._cash_handover_state(h.id);
  if v_state = 'cancelled' then raise exception 'Lần giao này đã hủy hoặc đã được sửa thành bản khác. Mở bản đang dùng để sửa.' using errcode = 'P0001'; end if;
  if v_box is null or v_box < 0 or v_keep < 0 then raise exception 'Số tiền không được để trống hoặc âm' using errcode = 'P0001'; end if;
  if v_keep > v_box then raise exception 'Số để lại két lớn hơn số đưa chủ' using errcode = 'P0001'; end if;
  if v_box = h.box_vnd and v_keep = h.keep_vnd then raise exception 'Số mới giống số cũ, không có gì để sửa' using errcode = 'P0001'; end if;
  insert into cash_handover_events (handover_id, kind, note) values (h.id, 'cancelled', 'Sửa: ' || v_reason);
  insert into cash_handovers (outlet_id, business_date, day_end_id, box_vnd, keep_vnd, declared_vnd, self_received, note, created_by, created_at,
                              in_shift, recorded_late, handback, box_avail_vnd, edit_of)
  values (h.outlet_id, h.business_date, h.day_end_id, v_box, v_keep, v_box - v_keep, h.self_received, h.note, h.created_by, h.created_at,
          h.in_shift, h.recorded_late, h.handback, h.box_avail_vnd, h.id)
  returning id into v_new;
  -- S5: bản cũ đã nhận thì bản mới coi là đã nhận theo số mới
  if v_state in ('received', 'short', 'over') and v_box - v_keep > 0 then
    insert into cash_handover_events (handover_id, kind, received_vnd, note) values (v_new, 'received', v_box - v_keep, 'Theo bản sửa');
  end if;
  insert into cash_edits (client_id, kind, outlet_id, business_date, old_id, new_id, reason, old_vnd, new_vnd, orig_at, in_shift)
  values (v_client, 'handover', h.outlet_id, h.business_date, h.id, v_new, v_reason, h.declared_vnd, v_box - v_keep, h.created_at, h.in_shift);
  perform public._cash_edit_notify(h.outlet_id, h.created_by, 'Chủ đã sửa lần giao tiền của bạn',
    to_char(h.business_date, 'DD/MM') || ' ' || to_char(h.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || ': đưa chủ '
      || public._vnd(h.box_vnd) || ' → ' || public._vnd(v_box) || ', để lại két ' || public._vnd(h.keep_vnd) || ' → ' || public._vnd(v_keep) || ' · lý do: ' || v_reason,
    'cash-edit-' || v_new);
  return jsonb_build_object('id', v_new);
end $$;
revoke all on function public.fn_edit_cash_handover(jsonb) from public, anon;
grant execute on function public.fn_edit_cash_handover(jsonb) to authenticated;

-- Sửa tiền chủ giao cho chi nhánh
create or replace function public.fn_edit_cash_give(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p->>'id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_reason text := btrim(coalesce(p->>'reason', ''));
  v_amount int := nullif(p->>'amount_vnd', '')::int;
  g cash_gives; s record; v_new uuid; v_dup uuid;
begin
  select * into g from cash_gives where id = v_id;
  if not found then raise exception 'Không tìm thấy lần chủ giao tiền này' using errcode = 'P0001'; end if;
  v_dup := public._cash_edit_check(g.outlet_id, v_reason, v_client);
  if v_dup is not null then return jsonb_build_object('id', v_dup, 'duplicate', true); end if;
  s := public._cash_give_state(g.id);
  if s.state = 'cancelled' then raise exception 'Lần chủ giao này đã hủy hoặc đã được sửa thành bản khác. Mở bản đang dùng để sửa.' using errcode = 'P0001'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'Số tiền phải lớn hơn 0. Không giao nữa thì bấm Hủy lần này.' using errcode = 'P0001'; end if;
  if v_amount = s.effective_vnd and s.state in ('pending', 'received') and v_amount = g.amount_vnd then raise exception 'Số mới giống số cũ, không có gì để sửa' using errcode = 'P0001'; end if;
  insert into cash_give_events (give_id, kind, reason) values (g.id, 'cancelled', 'Sửa: ' || v_reason);
  insert into cash_gives (outlet_id, from_outlet, business_date, amount_vnd, note, created_by, created_at, edit_of)
  values (g.outlet_id, g.from_outlet, g.business_date, v_amount, g.note, g.created_by, g.created_at, g.id)
  returning id into v_new;
  if s.state in ('received', 'short', 'over') then
    insert into cash_give_events (give_id, kind, received_vnd, reason) values (v_new, 'received', v_amount, null);
  end if;
  insert into cash_edits (client_id, kind, outlet_id, business_date, old_id, new_id, reason, old_vnd, new_vnd, orig_at)
  values (v_client, 'give', g.outlet_id, g.business_date, g.id, v_new, v_reason, s.effective_vnd, v_amount, g.created_at);
  perform public._notify(g.outlet_id, 'cash_give', 'warn', 'Chủ đã sửa tiền giao cho chi nhánh',
    to_char(g.business_date, 'DD/MM') || ': ' || public._vnd(s.effective_vnd) || ' → ' || public._vnd(v_amount) || ' · lý do: ' || v_reason || ' · ' || public._person_label(auth.uid()),
    '/tien-mat', 'cash-give-edit-' || v_new, 'all');
  return jsonb_build_object('id', v_new);
end $$;
revoke all on function public.fn_edit_cash_give(jsonb) from public, anon;
grant execute on function public.fn_edit_cash_give(jsonb) to authenticated;

-- Sửa két đầu ngày (bản đang dùng của ngày đó). Bản mới đứng ngay sau bản cũ (giờ gốc + 1 micro giây) để giữ thứ tự.
create or replace function public.fn_edit_cash_open(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p->>'id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_reason text := btrim(coalesce(p->>'reason', ''));
  v_amount int := nullif(p->>'amount_vnd', '')::int;
  c cash_opens; v_new uuid; v_dup uuid;
begin
  select * into c from cash_opens where id = v_id;
  if not found then raise exception 'Không tìm thấy lần ghi két đầu ngày này' using errcode = 'P0001'; end if;
  v_dup := public._cash_edit_check(c.outlet_id, v_reason, v_client);
  if v_dup is not null then return jsonb_build_object('id', v_dup, 'duplicate', true); end if;
  if exists (select 1 from cash_opens n where n.outlet_id = c.outlet_id and n.business_date = c.business_date and n.created_at > c.created_at) then
    raise exception 'Đây không phải số két đầu ngày đang dùng. Mở bản mới nhất để sửa.' using errcode = 'P0001';
  end if;
  if v_amount is null or v_amount < 0 then raise exception 'Số tiền không được để trống hoặc âm' using errcode = 'P0001'; end if;
  if v_amount = c.amount_vnd then raise exception 'Số mới giống số cũ, không có gì để sửa' using errcode = 'P0001'; end if;
  insert into cash_opens (outlet_id, business_date, amount_vnd, expected_vnd, note, created_by, created_at, edit_of)
  values (c.outlet_id, c.business_date, v_amount, c.expected_vnd, c.note, c.created_by, c.created_at + interval '1 microsecond', c.id)
  returning id into v_new;
  insert into cash_edits (client_id, kind, outlet_id, business_date, old_id, new_id, reason, old_vnd, new_vnd, orig_at)
  values (v_client, 'open', c.outlet_id, c.business_date, c.id, v_new, v_reason, c.amount_vnd, v_amount, c.created_at);
  perform public._cash_edit_notify(c.outlet_id, c.created_by, 'Chủ đã sửa két đầu ngày bạn ghi',
    to_char(c.business_date, 'DD/MM') || ': ' || public._vnd(c.amount_vnd) || ' → ' || public._vnd(v_amount) || ' · lý do: ' || v_reason, 'cash-open-edit-' || v_new);
  return jsonb_build_object('id', v_new);
end $$;
revoke all on function public.fn_edit_cash_open(jsonb) from public, anon;
grant execute on function public.fn_edit_cash_open(jsonb) to authenticated;

-- Hủy một lần giao tiền cho chủ hoặc một lần chủ giao, kể cả khi đã nhận (S6)
create or replace function public.fn_cancel_cash_record(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_kind text := p->>'kind';
  v_id uuid := (p->>'id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_reason text := btrim(coalesce(p->>'reason', ''));
  h cash_handovers; g cash_gives; s record; v_dup uuid;
begin
  if v_kind = 'handover' then
    select * into h from cash_handovers where id = v_id;
    if not found then raise exception 'Không tìm thấy lần giao tiền này' using errcode = 'P0001'; end if;
    v_dup := public._cash_edit_check(h.outlet_id, v_reason, v_client);
    if v_dup is not null then return jsonb_build_object('id', v_dup, 'duplicate', true); end if;
    if public._cash_handover_state(h.id) = 'cancelled' then raise exception 'Lần giao này đã hủy rồi' using errcode = 'P0001'; end if;
    insert into cash_handover_events (handover_id, kind, note) values (h.id, 'cancelled', v_reason);
    insert into cash_edits (client_id, kind, outlet_id, business_date, old_id, new_id, reason, old_vnd, new_vnd, orig_at, in_shift)
    values (v_client, 'handover', h.outlet_id, h.business_date, h.id, null, v_reason, h.declared_vnd, 0, h.created_at, h.in_shift);
    perform public._cash_edit_notify(h.outlet_id, h.created_by, 'Chủ đã hủy lần giao tiền của bạn',
      to_char(h.business_date, 'DD/MM') || ' ' || to_char(h.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || ': ' || public._vnd(h.declared_vnd) || ' · lý do: ' || v_reason,
      'cash-cancel-' || h.id);
    return jsonb_build_object('id', h.id);
  elsif v_kind = 'give' then
    select * into g from cash_gives where id = v_id;
    if not found then raise exception 'Không tìm thấy lần chủ giao tiền này' using errcode = 'P0001'; end if;
    v_dup := public._cash_edit_check(g.outlet_id, v_reason, v_client);
    if v_dup is not null then return jsonb_build_object('id', v_dup, 'duplicate', true); end if;
    s := public._cash_give_state(g.id);
    if s.state = 'cancelled' then raise exception 'Lần chủ giao này đã hủy rồi' using errcode = 'P0001'; end if;
    insert into cash_give_events (give_id, kind, reason) values (g.id, 'cancelled', v_reason);
    insert into cash_edits (client_id, kind, outlet_id, business_date, old_id, new_id, reason, old_vnd, new_vnd, orig_at)
    values (v_client, 'give', g.outlet_id, g.business_date, g.id, null, v_reason, s.effective_vnd, 0, g.created_at);
    perform public._notify(g.outlet_id, 'cash_give', 'warn', 'Chủ đã hủy tiền giao cho chi nhánh',
      to_char(g.business_date, 'DD/MM') || ': ' || public._vnd(s.effective_vnd) || ' · lý do: ' || v_reason || ' · ' || public._person_label(auth.uid()),
      '/tien-mat', 'cash-give-cancel-' || g.id, 'all');
    return jsonb_build_object('id', g.id);
  else
    raise exception 'Loại bản ghi không hủy được ở đây' using errcode = 'P0001';
  end if;
end $$;
revoke all on function public.fn_cancel_cash_record(jsonb) from public, anon;
grant execute on function public.fn_cancel_cash_record(jsonb) to authenticated;

-- Chủ ghi lý do lệch két mới sau khi sửa (ST09)
create or replace function public.fn_save_cash_fix_note(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_date date := (p->>'business_date')::date;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_reason text := btrim(coalesce(p->>'reason', ''));
  v_de uuid; v_id uuid;
begin
  if auth.uid() is null or not public.can_manage_outlet(v_outlet) then raise exception 'Chỉ chủ cơ sở hoặc admin ghi lý do này' using errcode = '42501'; end if;
  if v_client is not null then select id into v_id from day_end_cash_notes where client_id = v_client; if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if; end if;
  if v_reason = '' then raise exception 'Chưa lưu: cần lý do lệch' using errcode = 'P0001'; end if;
  select id into v_de from day_ends where outlet_id = v_outlet and business_date = v_date and status = 'active' order by created_at desc limit 1;
  if v_de is null then raise exception 'Ngày này chưa ghi cuối ngày' using errcode = 'P0001'; end if;
  insert into day_end_cash_notes (client_id, day_end_id, reason) values (v_client, v_de, left(v_reason, 300)) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.fn_save_cash_fix_note(jsonb) from public, anon;
grant execute on function public.fn_save_cash_fix_note(jsonb) to authenticated;

-- Két đầu ngày đang dùng (bản mới nhất mỗi ngày) cho màn Lịch sử tiền mặt
create or replace function public.fn_cash_opens(p_outlets uuid[], p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'outlet_id', c.outlet_id, 'outlet', o.name, 'business_date', c.business_date,
           'amount_vnd', c.amount_vnd, 'expected_vnd', c.expected_vnd, 'created_at', c.created_at, 'by', public._person_label(c.created_by),
           'edit_of', c.edit_of) order by c.business_date desc, c.created_at desc), '[]'::jsonb)
    from cash_opens c join outlets o on o.id = c.outlet_id
   where c.outlet_id = any(p_outlets) and c.business_date between p_from and p_to and public.can_access_outlet(c.outlet_id)
     and not exists (select 1 from cash_opens n where n.outlet_id = c.outlet_id and n.business_date = c.business_date and n.created_at > c.created_at)
$$;
revoke all on function public.fn_cash_opens(uuid[], date, date) from public, anon;
grant execute on function public.fn_cash_opens(uuid[], date, date) to authenticated;

-- Chi tiết một bản ghi tiền mặt: số đang dùng, các bản trước, lần sửa, hủy, ảnh hưởng tới Kiểm tiền (ST02, ST05)
create or replace function public.fn_cash_record(p_kind text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_outlet uuid; v_date date; v_at timestamptz; v_ids uuid[] := array[p_id]; v_cur uuid := p_id; v_next uuid; r jsonb; v_de day_ends; v_open_at timestamptz;
begin
  if p_kind = 'handover' then select outlet_id, business_date, created_at into v_outlet, v_date, v_at from cash_handovers where id = p_id;
  elsif p_kind = 'give' then select outlet_id, business_date, created_at into v_outlet, v_date, v_at from cash_gives where id = p_id;
  elsif p_kind = 'open' then select outlet_id, business_date, created_at into v_outlet, v_date, v_at from cash_opens where id = p_id;
  else raise exception 'Loại bản ghi không đúng' using errcode = 'P0001'; end if;
  if v_outlet is null then raise exception 'Không tìm thấy bản ghi' using errcode = 'P0001'; end if;
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  -- đi tới bản đang dùng
  loop
    if p_kind = 'handover' then select id into v_next from cash_handovers where edit_of = v_cur;
    elsif p_kind = 'give' then select id into v_next from cash_gives where edit_of = v_cur;
    else select id into v_next from cash_opens where edit_of = v_cur; end if;
    exit when v_next is null;
    v_cur := v_next; v_ids := v_ids || v_next;
  end loop;
  -- lùi về bản gốc
  v_next := p_id;
  loop
    if p_kind = 'handover' then select edit_of into v_next from cash_handovers where id = v_next;
    elsif p_kind = 'give' then select edit_of into v_next from cash_gives where id = v_next;
    else select edit_of into v_next from cash_opens where id = v_next; end if;
    exit when v_next is null;
    v_ids := v_next || v_ids;
  end loop;
  select * into v_de from day_ends where outlet_id = v_outlet and business_date = v_date and status = 'active' order by created_at desc limit 1;
  if p_kind = 'handover' then
    select jsonb_build_object('kind', 'handover', 'id', h.id, 'outlet_id', h.outlet_id, 'outlet', o.name, 'business_date', h.business_date, 'at', h.created_at,
      'by', public._person_label(h.created_by), 'box_vnd', h.box_vnd, 'keep_vnd', h.keep_vnd, 'declared_vnd', h.declared_vnd,
      'self_received', h.self_received, 'in_shift', h.in_shift, 'handback', h.handback, 'recorded_late', h.recorded_late, 'state', public._cash_handover_state(h.id),
      'edited', h.edit_of is not null)
      into r from cash_handovers h join outlets o on o.id = h.outlet_id where h.id = v_cur;
  elsif p_kind = 'give' then
    select jsonb_build_object('kind', 'give', 'id', g.id, 'outlet_id', g.outlet_id, 'outlet', o.name, 'business_date', g.business_date, 'at', g.created_at,
      'by', public._person_label(g.created_by), 'amount_vnd', g.amount_vnd, 'state', s.state, 'effective_vnd', s.effective_vnd, 'received_vnd', s.received_vnd,
      'received_at', s.received_at, 'edited', g.edit_of is not null)
      into r from cash_gives g join outlets o on o.id = g.outlet_id, lateral public._cash_give_state(g.id) s where g.id = v_cur;
  else
    select jsonb_build_object('kind', 'open', 'id', c.id, 'outlet_id', c.outlet_id, 'outlet', o.name, 'business_date', c.business_date, 'at', c.created_at,
      'by', public._person_label(c.created_by), 'amount_vnd', c.amount_vnd, 'expected_vnd', c.expected_vnd, 'state', 'active', 'edited', c.edit_of is not null)
      into r from cash_opens c join outlets o on o.id = c.outlet_id where c.id = v_cur;
  end if;
  select max(c.created_at) into v_open_at from cash_opens c where c.outlet_id = v_outlet and c.business_date = v_date and c.created_at <= v_de.created_at;
  return r || jsonb_build_object(
    'can_edit', public.can_manage_outlet(v_outlet) and coalesce(r->>'state', '') <> 'cancelled',
    'counted_at', v_de.created_at, 'before_count', v_de.id is not null and v_at <= v_de.created_at,
    -- cùng điều kiện với _cash_fix_d: sửa bản ghi này thì kết quả lúc đếm đổi theo
    'affects_count', v_de.id is not null and v_de.cash_counted_vnd is not null and v_at <= v_de.created_at
       and (p_kind = 'open' or ((p_kind = 'give' or (p_kind = 'handover' and coalesce((r->>'in_shift')::boolean, false))) and (v_open_at is null or v_at > v_open_at))),
    'counted_vnd', v_de.cash_counted_vnd,
    'diff_at_count', case when v_de.id is not null then public._cash_diff_count(v_outlet, v_date, v_de.cash_counted_vnd) end,
    'versions', coalesce((select jsonb_agg(x order by ord) from (
        select k.ord, case when p_kind = 'handover' then (select jsonb_build_object('id', h.id, 'box_vnd', h.box_vnd, 'keep_vnd', h.keep_vnd, 'declared_vnd', h.declared_vnd) from cash_handovers h where h.id = k.id)
                           when p_kind = 'give' then (select jsonb_build_object('id', g.id, 'amount_vnd', g.amount_vnd) from cash_gives g where g.id = k.id)
                           else (select jsonb_build_object('id', c.id, 'amount_vnd', c.amount_vnd) from cash_opens c where c.id = k.id) end as x
          from unnest(v_ids) with ordinality k(id, ord)) q), '[]'::jsonb),
    'edits', coalesce((select jsonb_agg(jsonb_build_object('at', e.created_at, 'by', public._person_label(e.created_by), 'reason', e.reason,
               'old_vnd', e.old_vnd, 'new_vnd', e.new_vnd, 'cancel', e.new_id is null, 'old_id', e.old_id, 'new_id', e.new_id) order by e.created_at)
               from cash_edits e where e.kind = p_kind and e.old_id = any(v_ids)), '[]'::jsonb),
    'events', case when p_kind = 'handover' then coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'received_vnd', e.received_vnd, 'note', e.note,
               'at', e.created_at, 'by', public._person_label(e.created_by), 'handover_id', e.handover_id) order by e.seq)
               from cash_handover_events e where e.handover_id = any(v_ids)
                 and not (e.kind = 'cancelled' and exists (select 1 from cash_edits x where x.kind = 'handover' and x.old_id = e.handover_id))
                 and not (e.note = 'Theo bản sửa')), '[]'::jsonb)
                   when p_kind = 'give' then coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'received_vnd', e.received_vnd, 'note', e.reason,
               'at', e.created_at, 'by', public._person_label(e.created_by)) order by e.created_at)
               from cash_give_events e where e.give_id = any(v_ids)
                 and not (e.kind = 'cancelled' and exists (select 1 from cash_edits x where x.kind = 'give' and x.old_id = e.give_id))
                 and not exists (select 1 from cash_gives ng where ng.id = e.give_id and ng.edit_of is not null and e.kind = 'received' and e.reason is null
                                  and e.created_at <= (select min(x.created_at) + interval '1 second' from cash_edits x where x.new_id = ng.id))), '[]'::jsonb)
                   else '[]'::jsonb end,
    'first_at', v_at, 'orig_id', v_ids[1]);
end $$;
revoke all on function public.fn_cash_record(text, uuid) from public, anon;
grant execute on function public.fn_cash_record(text, uuid) to authenticated;
