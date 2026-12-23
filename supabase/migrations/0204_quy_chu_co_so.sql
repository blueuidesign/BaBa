-- 0204 · Quỹ chủ cơ sở (việc 21; Tùng 23/12/2026 09:58, 10:20, 10:35, 10:45, 10:46, 10:47, 10:51, 11:18; thiết kế QY01–QY16)
-- Một quỹ chung cho bếp và các chi nhánh của bếp, tách tiền mặt (chủ cầm) và tài khoản (tài khoản chung của chủ cơ sở).
-- Số dư KHÔNG lưu sẵn: = số ở lần kiểm làm mốc gần nhất + mọi khoản vào, ra sau mốc. Sửa, hủy bản ghi gốc thì số tự đúng lại.
--   Vào tiền mặt: chủ xác nhận đã nhận bàn giao. Vào tài khoản: đơn được đánh dấu chuyển khoản.
--   Ra: khoản chi chọn Tài khoản / Tiền mặt (quỹ cơ sở), chủ giao tiền cho chi nhánh. Chi từ két không trừ quỹ (đã làm tiền bàn giao ít đi).
--   Mốc = lúc khởi tạo, lần kiểm khớp, lần kiểm chủ chọn sửa quỹ theo số đếm. Lần kiểm "để đó, tìm thêm" không làm mốc.
-- Nhân viên chỉ ghi chi phí, phiếu nhập từ két. Chủ, admin bắt buộc chọn nguồn, app không chọn sẵn.
-- Cờ org_cash_settings.fund_on mặc định tắt: tắt thì mọi thứ như 0177.

alter table public.org_cash_settings add column if not exists fund_on boolean not null default false;

alter table public.expenses
  add column if not exists fund_place text check (fund_place in ('cash', 'bank')),
  add column if not exists fund_skip boolean not null default false,
  add column if not exists fund_at timestamptz;
comment on column public.expenses.fund_place is '0204: khoản không lấy từ két thì trả bằng gì của quỹ chủ cơ sở: cash = tiền mặt, bank = tài khoản. null = lấy từ két hoặc khoản ghi trước khi có quỹ.';
comment on column public.expenses.fund_skip is '0204: true = khoản có trước lần kiểm quỹ, tiền đếm được đã thiếu khoản này rồi nên không trừ quỹ thêm.';
comment on column public.expenses.fund_at is '0204: giờ khoản này ảnh hưởng quỹ khi khác created_at (bản sửa giữ giờ của bản gốc). null = created_at.';

alter table public.purchases
  add column if not exists fund_place text check (fund_place in ('cash', 'bank')),
  add column if not exists fund_skip boolean not null default false,
  add column if not exists till_outlet_id uuid references public.outlets(id);
comment on column public.purchases.till_outlet_id is '0204: phiếu nhập của bếp lấy tiền từ két chi nhánh nào. null = két của chính outlet_id.';

alter table public.orders add column if not exists transfer_at timestamptz;
comment on column public.orders.transfer_at is '0204: lúc đơn được đánh dấu chuyển khoản, tức lúc tiền vào quỹ. null ở đơn cũ thì lấy created_at.';
alter table public.cash_handover_events add column if not exists fund_at timestamptz;
comment on column public.cash_handover_events.fund_at is '0204: giờ nhận tiền gốc khi dòng này do bản sửa sinh ra. null = created_at.';

create table if not exists public.fund_counts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid unique,
  kitchen_id uuid not null references public.outlets(id),
  kind text not null check (kind in ('init', 'count')),
  at timestamptz not null default clock_timestamp(),
  cash_vnd int not null check (cash_vnd >= 0),
  bank_vnd int not null check (bank_vnd >= 0),
  app_cash_vnd int,
  app_bank_vnd int,
  action text not null check (action in ('init', 'match', 'adjust', 'keep')),
  reason text,
  status text not null default 'active' check (status in ('active', 'replaced')),
  edit_of uuid references public.fund_counts(id),
  edit_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
comment on table public.fund_counts is '0204: khởi tạo và các lần kiểm quỹ chủ cơ sở. Sửa = bản cũ thành replaced + bản mới giữ giờ kiểm gốc (at), edit_of trỏ bản cũ.';
create unique index if not exists fund_counts_one_init on public.fund_counts (kitchen_id) where kind = 'init' and status = 'active';
create index if not exists fund_counts_kitchen_at on public.fund_counts (kitchen_id, at desc);

create table if not exists public.fund_moves (
  id uuid primary key default gen_random_uuid(),
  client_id uuid unique,
  kitchen_id uuid not null references public.outlets(id),
  kind text not null check (kind in ('deposit', 'withdraw', 'in', 'out')),
  source text check (source in ('investor', 'other')),
  place text check (place in ('cash', 'bank')),
  amount_vnd int not null check (amount_vnd > 0),
  note text,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  cancel_reason text,
  cancelled_by uuid,
  cancelled_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp(),
  check ((kind in ('in', 'out')) = (place is not null)),
  check ((kind = 'in') = (source is not null))
);
comment on table public.fund_moves is '0204: ghi tiền vào, ra quỹ. deposit = nộp vào tài khoản (từ tiền mặt), withdraw = rút tiền (từ tài khoản), in = nhập thêm (investor = quỹ chủ đầu tư), out = lấy ra khỏi quỹ.';
create index if not exists fund_moves_kitchen_at on public.fund_moves (kitchen_id, created_at);

alter table public.fund_counts enable row level security;
alter table public.fund_moves enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'fund_counts' and policyname = 'fund_counts_read') then
    create policy fund_counts_read on public.fund_counts for select to authenticated using (public.can_manage_outlet(kitchen_id));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'fund_moves' and policyname = 'fund_moves_read') then
    create policy fund_moves_read on public.fund_moves for select to authenticated using (public.can_manage_outlet(kitchen_id));
  end if;
end $$;
revoke insert, update, delete, truncate on public.fund_counts, public.fund_moves from anon, authenticated;

-- ───────────── Hàm nền ─────────────

-- Quỹ của cơ sở này nằm ở bếp nào; null = chưa bật quỹ hoặc cơ sở không thuộc bếp nào
create or replace function public._fund_kitchen(p_outlet uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select k.id from outlets k join org_cash_settings s on s.org_id = k.org_id
   where k.id = public._outlet_cluster(p_outlet) and k.model = 'KITCHEN' and s.fund_on and s.expense_cash_source_on
$$;

create or replace function public._fund_anchor(p_kitchen uuid, p_at timestamptz default 'infinity') returns public.fund_counts
language sql stable security definer set search_path = public as $$
  select c.* from fund_counts c where c.kitchen_id = p_kitchen and c.status = 'active' and c.action <> 'keep' and c.at <= p_at order by c.at desc limit 1
$$;

-- Mọi khoản vào, ra quỹ trong khoảng (p_from, p_to]. cash, bank là số cộng (+) hay trừ (−) vào từng nơi.
create or replace function public._fund_items(p_kitchen uuid, p_from timestamptz, p_to timestamptz default 'infinity')
returns table (at timestamptz, kind text, ref_id uuid, outlet_id uuid, cash int, bank int, title text, day date, skipped boolean, by_id uuid, amount int, source text)
language sql stable security definer set search_path = public as $$
  with o as (select x.id from outlets x where public._outlet_cluster(x.id) = p_kitchen),
  ho as (
    select coalesce(e.fund_at, e.created_at) as at, h.id, h.outlet_id, e.received_vnd, h.business_date, e.created_by
      from cash_handovers h join o on o.id = h.outlet_id
      join lateral (select * from cash_handover_events v where v.handover_id = h.id order by v.seq desc limit 1) e on e.kind in ('received', 'short', 'over')
  ),
  al as (
    select ho.at, 'handover'::text as kind, ho.id as ref_id, ho.outlet_id, ho.received_vnd as cash, 0 as bank, null::text as title, ho.business_date as day, false as skipped, ho.created_by as by_id, ho.received_vnd as amount, null::text as source
      from ho where coalesce(ho.received_vnd, 0) <> 0
    union all
    select coalesce(r.transfer_at, r.created_at), 'transfer', r.id, r.outlet_id, 0, r.total_vnd, null, r.business_date, false, r.created_by, r.total_vnd, null
      from orders r join o on o.id = r.outlet_id
     where r.status = 'active' and r.payment_method = 'transfer' and not r.is_gift and r.total_vnd > 0
    union all
    select coalesce(x.fund_at, x.created_at), 'expense', x.id, x.outlet_id,
           case when x.fund_place = 'cash' and not x.fund_skip then -x.amount_vnd else 0 end,
           case when x.fund_place = 'bank' and not x.fund_skip then -x.amount_vnd else 0 end,
           coalesce(x.item_name, 'Khoản chi'), x.spent_on, x.fund_skip, x.created_by, x.amount_vnd, x.fund_place
      from expenses x join o on o.id = x.outlet_id
     where x.status = 'active' and x.cash_source = 'outside' and x.fund_place is not null
    union all
    select g.created_at, 'give', g.id, g.outlet_id, -s.effective_vnd, 0, null, g.business_date, false, g.created_by, s.effective_vnd, null
      from cash_gives g join o on o.id = g.outlet_id cross join lateral public._cash_give_state(g.id) s
     where s.state <> 'cancelled' and s.effective_vnd <> 0
    union all
    select m.created_at, m.kind, m.id, null,
           case m.kind when 'deposit' then -m.amount_vnd when 'withdraw' then m.amount_vnd
                       when 'in' then case when m.place = 'cash' then m.amount_vnd else 0 end else case when m.place = 'cash' then -m.amount_vnd else 0 end end,
           case m.kind when 'deposit' then m.amount_vnd when 'withdraw' then -m.amount_vnd
                       when 'in' then case when m.place = 'bank' then m.amount_vnd else 0 end else case when m.place = 'bank' then -m.amount_vnd else 0 end end,
           m.note, (m.created_at at time zone 'Asia/Ho_Chi_Minh')::date, false, m.created_by, m.amount_vnd, m.source
      from fund_moves m where m.kitchen_id = p_kitchen and m.status = 'active'
  )
  select * from al where al.at > p_from and al.at <= p_to
$$;

-- Số dư quỹ ở một thời điểm: mốc gần nhất trước đó + các khoản sau mốc
create or replace function public._fund_balance(p_kitchen uuid, p_at timestamptz default 'infinity', out cash int, out bank int)
language plpgsql stable security definer set search_path = public as $$
declare a fund_counts; begin
  a := public._fund_anchor(p_kitchen, p_at);
  if a.id is null then return; end if;
  select a.cash_vnd + coalesce(sum(i.cash), 0), a.bank_vnd + coalesce(sum(i.bank), 0) into cash, bank from public._fund_items(p_kitchen, a.at, p_at) i;
end $$;

-- Trường quỹ của một khoản chi, phiếu nhập: kiểm, điền mặc định.
create or replace function public._fund_fields(p_outlet uuid, p_src text, p jsonb, p_date date, out place text, out skip boolean, out till uuid)
language plpgsql stable security definer set search_path = public as $$
declare v_kitchen uuid := public._fund_kitchen(p_outlet); a fund_counts;
begin
  skip := false;
  if v_kitchen is null then return; end if;
  if p_src = 'till' then
    till := nullif(p->>'till_outlet_id', '')::uuid;
    if till is null and p_outlet = v_kitchen then
      raise exception 'Bếp không có két riêng. Chọn két chi nhánh đã trả khoản này.' using errcode = 'P0001';
    end if;
    if till is not null and (till = v_kitchen or public._outlet_cluster(till) is distinct from v_kitchen) then
      raise exception 'Két được chọn không thuộc chi nhánh của bếp này.' using errcode = 'P0001';
    end if;
    till := nullif(till, p_outlet);
    return;
  end if;
  place := nullif(p->>'fund_place', '');
  if place is null then
    -- fund_keep: sửa, chuyển khoản cũ ghi trước khi có quỹ mà không đổi nguồn tiền
    if coalesce((p->>'fund_keep')::boolean, false) then return; end if;
    raise exception 'Chọn nguồn tiền: Từ két, Tài khoản (quỹ cơ sở) hoặc Tiền mặt (quỹ cơ sở). Nếu app chưa hiện ba lựa chọn này thì đóng app rồi mở lại.' using errcode = 'P0001';
  end if;
  if place not in ('cash', 'bank') then raise exception 'Quỹ cơ sở chỉ có Tiền mặt và Tài khoản' using errcode = 'P0001'; end if;
  a := public._fund_anchor(v_kitchen);
  if a.id is not null and p_date < (a.at at time zone 'Asia/Ho_Chi_Minh')::date then
    skip := coalesce((p->>'fund_skip')::boolean, true);
  end if;
end $$;

revoke all on function public._fund_kitchen(uuid) from public, anon, authenticated;
revoke all on function public._fund_anchor(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public._fund_items(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public._fund_balance(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public._fund_fields(uuid, text, jsonb, date) from public, anon, authenticated;

-- ───────────── Nguồn tiền khi ghi chi phí, nhập hàng ─────────────

create or replace function public._cash_source_pick(p_outlet uuid, p_val text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_fund boolean;
begin
  if not public._cash_source_on(p_outlet) then return null; end if;
  v_fund := coalesce((select s.fund_on from outlets o join org_cash_settings s on s.org_id = o.org_id where o.id = p_outlet), false);
  if v_fund and not public.can_manage_outlet(p_outlet) then
    if coalesce(nullif(p_val, ''), 'till') <> 'till' then
      raise exception 'Nhân viên chỉ ghi được khoản lấy từ két. Khoản trả bằng tiền khác thì báo chủ cơ sở ghi.' using errcode = 'P0001';
    end if;
    return 'till';
  end if;
  if nullif(p_val, '') is null then return public._default_cash_source(p_outlet); end if;
  if p_val not in ('till', 'outside') then raise exception 'Chọn nguồn tiền: Tiền két hoặc Không lấy từ két' using errcode = 'P0001'; end if;
  return p_val;
end $$;
revoke all on function public._cash_source_pick(uuid, text) from public, anon, authenticated;

-- Màn ghi chi phí hỏi thêm: có quỹ chưa, mốc kiểm gần nhất, các két chọn được khi ghi cho bếp, số dư (chỉ chủ của bếp thấy)
create or replace function public.fn_cash_source_default(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k uuid; a fund_counts; v_cash int; v_bank int; v_see boolean; v_fund boolean;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  k := public._fund_kitchen(p_outlet);
  v_fund := coalesce((select s.fund_on from outlets o join org_cash_settings s on s.org_id = o.org_id where o.id = p_outlet), false);
  if k is not null then
    a := public._fund_anchor(k);
    v_see := public.can_manage_outlet(k);
    if v_see and a.id is not null then select z.cash, z.bank into v_cash, v_bank from public._fund_balance(k) z; end if;
  end if;
  return jsonb_build_object('on', public._cash_source_on(p_outlet), 'default', public._default_cash_source(p_outlet),
    'staff_till_only', v_fund and not public.can_manage_outlet(p_outlet),
    'fund', k is not null,
    'anchor_at', a.at,
    'balance', case when v_see and a.id is not null then jsonb_build_object('cash', v_cash, 'bank', v_bank) end,
    'tills', case when k = p_outlet then coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by o.name) from outlets o where o.kitchen_id = k and o.status <> 'closed'), '[]'::jsonb) end);
end $$;
revoke all on function public.fn_cash_source_default(uuid) from public, anon;
grant execute on function public.fn_cash_source_default(uuid) to authenticated;

-- Vá các hàm ghi: giữ nguyên phần còn lại của hàm đang chạy, chỉ thêm trường quỹ. Không khớp chỗ vá thì dừng cả migration.
create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0204), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

select pg_temp.patch('fn_post_expense_v2',
  'v_src text;', 'v_src text; v_f record;',
  E'v_src := public._cash_source_pick(v_outlet, p->>''cash_source'');', E'v_src := public._cash_source_pick(v_outlet, p->>''cash_source'');\n  v_f := public._fund_fields(v_outlet, v_src, p, v_date);',
  E'''skip_expense'', true, ''cash_source'', v_src,', E'''skip_expense'', true, ''cash_source'', v_src, ''fund_place'', v_f.place, ''fund_skip'', v_f.skip, ''till_outlet_id'', v_f.till, ''fund_keep'', true,',
  'replaces_id, created_by, cash_source)', 'replaces_id, created_by, cash_source, fund_place, fund_skip, till_outlet_id)',
  'auth.uid(), v_src)', 'auth.uid(), v_src, v_f.place, v_f.skip, v_f.till)');

select pg_temp.patch('fn_post_purchase',
  'v_src text;', 'v_src text; v_f record;',
  E'v_src := public._cash_source_pick(v_outlet, p->>''cash_source'');', E'v_src := public._cash_source_pick(v_outlet, p->>''cash_source'');\n  v_f := public._fund_fields(v_outlet, v_src, case when coalesce(v_total, 0) > 0 then p else p || ''{"fund_keep": true}'' end, v_date);',
  'note, receipt_url, cash_source)', 'note, receipt_url, cash_source, fund_place, fund_skip, till_outlet_id)',
  E'p->>''receipt_url'', v_src)', E'p->>''receipt_url'', v_src, v_f.place, v_f.skip, v_f.till)',
  'qty, created_by, cash_source)', 'qty, created_by, cash_source, fund_place, fund_skip, till_outlet_id)',
  'auth.uid(), v_src', 'auth.uid(), v_src, v_f.place, v_f.skip, v_f.till');

-- Sửa khoản chi: không gửi thì giữ nguồn, cách trả, két cũ; quỹ vẫn tính theo giờ của bản gốc nên sửa sau lần kiểm không trừ hai lần
select pg_temp.patch('fn_edit_expense',
  E'  v_r := public.fn_reverse_expense(p_id,', E'  p := jsonb_strip_nulls(jsonb_build_object(''fund_place'', v.fund_place, ''till_outlet_id'', v.till_outlet_id, ''fund_skip'', case when v.fund_place is not null then v.fund_skip end,\n         ''fund_keep'', case when v.fund_place is null and not public.in_till(v) then true end)) || (p - ''fund_keep'');\n  v_r := public.fn_reverse_expense(p_id,',
  E'  if v.moved_from_id is not null then', E'  update expenses set fund_at = coalesce(v.fund_at, v.created_at) where id = (v_new->>''id'')::uuid and replaces_id = p_id;\n  if v.moved_from_id is not null then',
  E'case when cash_source = ''till'' then v.till_outlet_id end', E'case when cash_source = ''till'' then coalesce(till_outlet_id, v.till_outlet_id) end');

select pg_temp.patch('fn_edit_purchase',
  E'  v_rev := public.fn_reverse_purchase(p_id,', E'  select min(coalesce(e.fund_at, e.created_at)) into v_fat from expenses e where e.purchase_id = p_id and e.status = ''active'';\n  p := jsonb_strip_nulls(jsonb_build_object(''fund_place'', v.fund_place, ''till_outlet_id'', coalesce(v.till_outlet_id, v_exp.till_outlet_id), ''fund_skip'', case when v.fund_place is not null then v.fund_skip end,\n         ''fund_keep'', case when v.fund_place is null and v_src = ''outside'' then true end)) || (p - ''fund_keep'');\n  v_rev := public.fn_reverse_purchase(p_id,',
  'v_src text; v_any expenses;', 'v_src text; v_any expenses; v_fat timestamptz;',
  'moved_from_id, moved_by, moved_at, till_outlet_id)', 'moved_from_id, moved_by, moved_at, till_outlet_id, fund_place, fund_skip)',
  E'then v_exp.till_outlet_id end;', E'then coalesce((select till_outlet_id from purchases where id = v_new_id), v_exp.till_outlet_id) end,\n           (select fund_place from purchases where id = v_new_id), (select fund_skip from purchases where id = v_new_id);',
  E'  return jsonb_build_object(''id'', v_new_id,', E'  update expenses set fund_at = v_fat where purchase_id = v_new_id and status = ''active'' and v_fat is not null;\n  return jsonb_build_object(''id'', v_new_id,');

-- Chuyển khoản chi sang cơ sở cùng bếp: cùng một quỹ nên cách trả, giờ tính quỹ đi theo
select pg_temp.patch('fn_move_expense',
  E'''skip_expense'', true, ''cash_source'', v_src,', E'''skip_expense'', true, ''cash_source'', v_src, ''fund_place'', v.fund_place, ''fund_skip'', v.fund_skip, ''till_outlet_id'', v_till, ''fund_keep'', true,',
  'moved_from_id, moved_by, moved_at)', 'moved_from_id, moved_by, moved_at, fund_place, fund_skip, fund_at)',
  'p_id, auth.uid(), now())', 'p_id, auth.uid(), now(), v.fund_place, v.fund_skip, v.fund_at)');

-- Đơn: nhớ lúc đánh dấu chuyển khoản
create or replace function public._order_transfer_at() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.payment_method = 'transfer' then
    if tg_op = 'INSERT' then new.transfer_at := coalesce(new.transfer_at, clock_timestamp());
    elsif old.payment_method is distinct from 'transfer' then new.transfer_at := clock_timestamp(); end if;
  else new.transfer_at := null; end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'orders_transfer_at' and tgrelid = 'public.orders'::regclass) then
    create trigger orders_transfer_at before insert or update of payment_method on public.orders for each row execute function public._order_transfer_at();
  end if;
end $$;
revoke all on function public._order_transfer_at() from public, anon, authenticated;

select pg_temp.patch('fn_edit_order',
  E'  v_new := (v_res->>''id'')::uuid;', E'  v_new := (v_res->>''id'')::uuid;\n  if v.payment_method = ''transfer'' then update orders set transfer_at = coalesce(v.transfer_at, v.created_at) where id = v_new and payment_method = ''transfer''; end if;');
select pg_temp.patch('fn_move_orders',
  E'    returning id into v_new;', E'    returning id into v_new;\n    if v.payment_method = ''transfer'' then update orders set transfer_at = coalesce(v.transfer_at, v.created_at) where id = v_new; end if;');
-- Sửa lần bàn giao đã nhận: giờ tiền vào quỹ là giờ nhận gốc
select pg_temp.patch('fn_edit_cash_handover',
  E'insert into cash_handover_events (handover_id, kind, received_vnd, note) values (v_new, ''received'', v_box - v_keep, ''Theo bản sửa'');',
  E'insert into cash_handover_events (handover_id, kind, received_vnd, note, fund_at)\n    values (v_new, ''received'', v_box - v_keep, ''Theo bản sửa'',\n            (select coalesce(e.fund_at, e.created_at) from cash_handover_events e where e.handover_id = h.id and e.kind in (''received'', ''short'', ''over'') order by e.seq desc limit 1));');

-- Lịch sử từng bản ghi: nói rõ trả bằng tiền mặt hay tài khoản của quỹ
select pg_temp.patch('fn_history_detail',
  E'''cash_source'', e.cash_source,', E'''cash_source'', e.cash_source, ''fund_place'', e.fund_place, ''fund_skip'', e.fund_skip,',
  E'''cash_source'', pu.cash_source,', E'''cash_source'', pu.cash_source, ''fund_place'', pu.fund_place, ''fund_skip'', pu.fund_skip,');

-- ───────────── Hàm cho app ─────────────

create or replace function public._fund_check(p_kitchen uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or p_kitchen is null or not public.can_manage_outlet(p_kitchen) then raise exception 'Chỉ chủ của bếp và admin xem được quỹ' using errcode = '42501'; end if;
  if public._fund_kitchen(p_kitchen) is distinct from p_kitchen then raise exception 'Quỹ chỉ mở ở bếp chính' using errcode = 'P0001'; end if;
end $$;
revoke all on function public._fund_check(uuid) from public, anon, authenticated;

create or replace function public._fund_count_json(c public.fund_counts) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when c.id is null then null else jsonb_build_object('id', c.id, 'kind', c.kind, 'at', c.at, 'cash', c.cash_vnd, 'bank', c.bank_vnd,
    'app_cash', c.app_cash_vnd, 'app_bank', c.app_bank_vnd, 'action', c.action, 'reason', c.reason, 'edit_reason', c.edit_reason,
    'edited', c.edit_of is not null, 'by', public._person_label(c.created_by)) end
$$;
revoke all on function public._fund_count_json(public.fund_counts) from public, anon, authenticated;

-- Toàn bộ số liệu màn Quỹ. on = false: tính năng chưa bật ở bếp này.
create or replace function public.fn_fund(p_kitchen uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a fund_counts; l fund_counts; b record; d0 date;
begin
  if auth.uid() is null or not public.can_manage_outlet(p_kitchen) or public._fund_kitchen(p_kitchen) is distinct from p_kitchen then return jsonb_build_object('on', false); end if;
  a := public._fund_anchor(p_kitchen);
  if a.id is null then return jsonb_build_object('on', true, 'started', false); end if;
  select * into l from fund_counts where kitchen_id = p_kitchen and status = 'active' order by at desc limit 1;
  b := public._fund_balance(p_kitchen);
  d0 := public.vn_today() - 30;
  return jsonb_build_object('on', true, 'started', true, 'now', clock_timestamp(), 'cash', b.cash, 'bank', b.bank,
    'anchor', public._fund_count_json(a), 'last', public._fund_count_json(l),
    'lines', coalesce((select jsonb_agg(to_jsonb(g)) from (
        select i.kind, i.source, case when i.kind in ('handover', 'transfer', 'give') then i.outlet_id end as outlet_id, sum(i.cash)::int as cash, sum(i.bank)::int as bank, count(*)::int as n
          from public._fund_items(p_kitchen, a.at) i where not i.skipped group by 1, 2, 3) g), '[]'::jsonb),
    'skipped', (select jsonb_build_object('n', count(*), 'vnd', coalesce(sum(i.amount), 0)) from public._fund_items(p_kitchen, a.at) i where i.skipped),
    -- Đối chiếu từ mốc: doanh thu của đơn ghi sau mốc, chi phí ghi sau mốc
    'revenue', (select jsonb_build_object('cash', coalesce(sum(r.total_vnd) filter (where r.payment_method = 'cash'), 0), 'bank', coalesce(sum(r.total_vnd) filter (where r.payment_method = 'transfer'), 0),
                         'none', coalesce(sum(r.total_vnd) filter (where r.payment_method is null), 0))
                  from orders r where public._outlet_cluster(r.outlet_id) = p_kitchen and r.status = 'active' and not r.is_gift and r.placed_at > a.at),
    'till_expense', (select jsonb_build_object('n', count(*), 'vnd', coalesce(sum(e.amount_vnd), 0)) from expenses e
                      where public._outlet_cluster(e.outlet_id) = p_kitchen and e.status = 'active' and coalesce(e.fund_at, e.created_at) > a.at and e.cash_source = 'till'),
    'unmarked', coalesce((select jsonb_agg(to_jsonb(u)) from (
        select r.outlet_id, count(*)::int as n, sum(r.total_vnd)::int as vnd, min(r.business_date) as from_day, max(r.business_date) as to_day from orders r
         where public._outlet_cluster(r.outlet_id) = p_kitchen and r.status = 'active' and not r.is_gift and r.total_vnd > 0 and r.payment_method is null and r.business_date >= d0
         group by 1) u), '[]'::jsonb),
    'branches', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'last_at', h.at, 'last_vnd', h.cash,
                   'today', coalesce((h.at at time zone 'Asia/Ho_Chi_Minh')::date = public.vn_today(), false)) order by o.name)
                 from outlets o left join lateral (select i.at, i.cash from public._fund_items(p_kitchen, '-infinity') i where i.kind = 'handover' and i.outlet_id = o.id order by i.at desc limit 1) h on true
                where o.kitchen_id = p_kitchen and o.status <> 'closed'), '[]'::jsonb),
    'last_expense', (select jsonb_build_object('name', coalesce(e.item_name, 'Khoản chi'), 'vnd', e.amount_vnd, 'at', e.created_at) from expenses e
                      where public._outlet_cluster(e.outlet_id) = p_kitchen and e.status = 'active' order by e.created_at desc limit 1));
end $$;

create or replace function public.fn_fund_init(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k uuid := (p->>'kitchen_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; v_cash int := nullif(p->>'cash_vnd', '')::int; v_bank int := nullif(p->>'bank_vnd', '')::int; v_id uuid;
begin
  perform public._fund_check(k);
  perform pg_advisory_xact_lock(hashtext('fund' || k::text));
  select id into v_id from fund_counts where client_id = v_client;
  if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  if exists (select 1 from fund_counts where kitchen_id = k and status = 'active') then raise exception 'Quỹ đã khởi tạo rồi. Muốn đổi số bắt đầu thì vào Quỹ, bấm Sửa ở lần kiểm.' using errcode = 'P0001'; end if;
  if v_cash is null or v_bank is null or v_cash < 0 or v_bank < 0 then raise exception 'Ghi cả tiền mặt và số dư tài khoản. Không có thì ghi 0.' using errcode = 'P0001'; end if;
  insert into fund_counts (client_id, kitchen_id, kind, cash_vnd, bank_vnd, action) values (v_client, k, 'init', v_cash, v_bank, 'init') returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.fn_fund_move(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k uuid := (p->>'kitchen_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; v_kind text := p->>'kind'; v_amount int := nullif(p->>'amount_vnd', '')::int; v_id uuid;
        v_place text := nullif(p->>'place', ''); v_source text := nullif(p->>'source', '');
begin
  perform public._fund_check(k);
  select id into v_id from fund_moves where client_id = v_client;
  if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  if (public._fund_anchor(k)).id is null then raise exception 'Khởi tạo quỹ trước đã' using errcode = 'P0001'; end if;
  if v_kind is null or v_kind not in ('deposit', 'withdraw', 'in', 'out') then raise exception 'Chọn việc cần ghi' using errcode = 'P0001'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'Số tiền phải lớn hơn 0' using errcode = 'P0001'; end if;
  if v_kind in ('in', 'out') and (v_place is null or v_place not in ('cash', 'bank')) then raise exception 'Chọn Tiền mặt hoặc Tài khoản' using errcode = 'P0001'; end if;
  if v_kind = 'in' and (v_source is null or v_source not in ('investor', 'other')) then raise exception 'Chọn tiền này từ đâu' using errcode = 'P0001'; end if;
  insert into fund_moves (client_id, kitchen_id, kind, source, place, amount_vnd, note)
  values (v_client, k, v_kind, case when v_kind = 'in' then v_source end, case when v_kind in ('in', 'out') then v_place end, v_amount, nullif(left(btrim(coalesce(p->>'note', '')), 200), '')) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.fn_fund_cancel_move(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m fund_moves;
begin
  select * into m from fund_moves where id = p_id for update;
  perform public._fund_check(m.kitchen_id);
  if m.status <> 'active' then raise exception 'Lần ghi này đã hủy rồi' using errcode = 'P0001'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'Cần ghi lý do hủy' using errcode = 'P0001'; end if;
  update fund_moves set status = 'cancelled', cancel_reason = btrim(p_reason), cancelled_by = auth.uid(), cancelled_at = clock_timestamp() where id = p_id;
  return jsonb_build_object('id', p_id);
end $$;

create or replace function public._fund_action(p_diff boolean, p jsonb) returns text
language plpgsql immutable set search_path = public as $$
begin
  if not p_diff then return 'match'; end if;
  if coalesce(p->>'action', '') not in ('keep', 'adjust') then raise exception 'Số đếm khác số trên app. Chọn để đó tìm thêm, hoặc sửa quỹ theo số đếm.' using errcode = 'P0001'; end if;
  if p->>'action' = 'adjust' and btrim(coalesce(p->>'reason', '')) = '' then raise exception 'Ghi lý do sửa quỹ theo số đếm' using errcode = 'P0001'; end if;
  return p->>'action';
end $$;
revoke all on function public._fund_action(boolean, jsonb) from public, anon, authenticated;

create or replace function public.fn_fund_count(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k uuid := (p->>'kitchen_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; v_cash int := nullif(p->>'cash_vnd', '')::int; v_bank int := nullif(p->>'bank_vnd', '')::int;
        b record; v_id uuid; v_act text;
begin
  perform public._fund_check(k);
  perform pg_advisory_xact_lock(hashtext('fund' || k::text));
  select id into v_id from fund_counts where client_id = v_client;
  if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  if v_cash is null or v_bank is null or v_cash < 0 or v_bank < 0 then raise exception 'Ghi cả tiền mặt và số dư tài khoản. Không có thì ghi 0.' using errcode = 'P0001'; end if;
  b := public._fund_balance(k);
  if b.cash is null then raise exception 'Khởi tạo quỹ trước đã' using errcode = 'P0001'; end if;
  if (p->>'app_cash_vnd')::int is distinct from b.cash or (p->>'app_bank_vnd')::int is distinct from b.bank then
    raise exception 'Số trên app vừa đổi vì có khoản mới được ghi. Xem lại kết quả rồi lưu.' using errcode = 'P0001', hint = 'stale';
  end if;
  v_act := public._fund_action(v_cash <> b.cash or v_bank <> b.bank, p);
  insert into fund_counts (client_id, kitchen_id, kind, cash_vnd, bank_vnd, app_cash_vnd, app_bank_vnd, action, reason)
  values (v_client, k, 'count', v_cash, v_bank, b.cash, b.bank, v_act, case when v_act <> 'match' then nullif(left(btrim(coalesce(p->>'reason', '')), 200), '') end) returning id into v_id;
  return jsonb_build_object('id', v_id, 'action', v_act);
end $$;

-- Sửa một lần kiểm hoặc số khởi tạo (Tùng 23/12 11:18, QY16)
create or replace function public.fn_fund_edit_count(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c fund_counts; v_client uuid := nullif(p->>'client_id', '')::uuid; v_cash int := nullif(p->>'cash_vnd', '')::int; v_bank int := nullif(p->>'bank_vnd', '')::int;
        v_why text := btrim(coalesce(p->>'edit_reason', '')); v_id uuid; v_act text; b record;
begin
  select id into v_id from fund_counts where client_id = v_client;
  if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  select * into c from fund_counts where id = (p->>'id')::uuid for update;
  perform public._fund_check(c.kitchen_id);
  perform pg_advisory_xact_lock(hashtext('fund' || c.kitchen_id::text));
  if c.status <> 'active' then raise exception 'Lần kiểm này đã được sửa. Mở bản mới nhất để sửa.' using errcode = 'P0001'; end if;
  if v_cash is null or v_bank is null or v_cash < 0 or v_bank < 0 then raise exception 'Ghi cả tiền mặt và số dư tài khoản. Không có thì ghi 0.' using errcode = 'P0001'; end if;
  if v_why = '' then raise exception 'Cần ghi lý do sửa' using errcode = 'P0001'; end if;
  v_act := case when c.kind = 'init' then 'init'
                else public._fund_action(v_cash <> c.app_cash_vnd or v_bank <> c.app_bank_vnd, p || jsonb_build_object('reason', coalesce(nullif(btrim(coalesce(p->>'reason', '')), ''), c.reason, v_why))) end;
  if v_cash = c.cash_vnd and v_bank = c.bank_vnd and v_act = c.action then raise exception 'Số mới giống số cũ, không có gì để sửa' using errcode = 'P0001'; end if;
  update fund_counts set status = 'replaced' where id = c.id;
  insert into fund_counts (client_id, kitchen_id, kind, at, cash_vnd, bank_vnd, app_cash_vnd, app_bank_vnd, action, reason, edit_of, edit_reason)
  values (v_client, c.kitchen_id, c.kind, c.at, v_cash, v_bank, c.app_cash_vnd, c.app_bank_vnd, v_act,
          case when v_act in ('keep', 'adjust') then coalesce(nullif(left(btrim(coalesce(p->>'reason', '')), 200), ''), c.reason, v_why) end, c.id, left(v_why, 200)) returning id into v_id;
  b := public._fund_balance(c.kitchen_id);
  return jsonb_build_object('id', v_id, 'action', v_act, 'cash', b.cash, 'bank', b.bank);
end $$;

-- Lịch sử quỹ theo ngày ghi (giờ Việt Nam), mới nhất trên cùng; mỗi ngày kèm số quỹ cuối ngày
create or replace function public.fn_fund_history(p_kitchen uuid, p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_init fund_counts; f timestamptz; t timestamptz; v_to date := least(coalesce(p_to, public.vn_today()), public.vn_today());
begin
  perform public._fund_check(p_kitchen);
  select * into v_init from fund_counts where kitchen_id = p_kitchen and status = 'active' order by at limit 1;
  if v_init.id is null then return jsonb_build_object('items', '[]'::jsonb, 'counts', '[]'::jsonb, 'days', '[]'::jsonb); end if;
  f := greatest(coalesce(p_from, v_to - 30)::timestamp at time zone 'Asia/Ho_Chi_Minh', v_init.at);
  t := (v_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh';
  return jsonb_build_object('started_at', v_init.at,
    'items', coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object('by', public._person_label(i.by_id)) order by i.at desc) from public._fund_items(p_kitchen, f, t) i), '[]'::jsonb),
    'counts', coalesce((select jsonb_agg(public._fund_count_json(c) order by c.at desc) from fund_counts c where c.kitchen_id = p_kitchen and c.status = 'active' and c.at >= f and c.at < t), '[]'::jsonb),
    'cancelled', coalesce((select jsonb_agg(jsonb_build_object('at', m.created_at, 'kind', m.kind, 'amount', m.amount_vnd, 'reason', m.cancel_reason) order by m.created_at desc)
                             from fund_moves m where m.kitchen_id = p_kitchen and m.status = 'cancelled' and m.created_at > f and m.created_at < t), '[]'::jsonb),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'cash', z.cash, 'bank', z.bank) order by x.day desc), '[]'::jsonb)
               from (select (i.at at time zone 'Asia/Ho_Chi_Minh')::date as day from public._fund_items(p_kitchen, f, t) i
                     union select (c.at at time zone 'Asia/Ho_Chi_Minh')::date from fund_counts c where c.kitchen_id = p_kitchen and c.status = 'active' and c.at >= f and c.at < t) x
              cross join lateral public._fund_balance(p_kitchen, (x.day + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh') z));
end $$;

create or replace function public.fn_fund_get_count(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c fund_counts;
begin
  select * into c from fund_counts where id = p_id;
  perform public._fund_check(c.kitchen_id);
  return public._fund_count_json(c) || jsonb_build_object('status', c.status, 'kitchen_id', c.kitchen_id, 'is_anchor', c.id = (public._fund_anchor(c.kitchen_id)).id,
    'has_later', exists (select 1 from fund_counts x where x.kitchen_id = c.kitchen_id and x.status = 'active' and x.action <> 'keep' and x.at > c.at),
    'olds', coalesce((with recursive r as (select o.* from fund_counts o where o.id = c.edit_of union all select o.* from fund_counts o join r on o.id = r.edit_of)
                      select jsonb_agg(jsonb_build_object('cash', r.cash_vnd, 'bank', r.bank_vnd, 'at', r.created_at, 'by', public._person_label(r.created_by)) order by r.created_at desc) from r), '[]'::jsonb));
end $$;

do $$ declare f text; begin
  foreach f in array array['fn_fund(uuid)', 'fn_fund_init(jsonb)', 'fn_fund_move(jsonb)', 'fn_fund_cancel_move(uuid, text)', 'fn_fund_count(jsonb)', 'fn_fund_edit_count(jsonb)', 'fn_fund_history(uuid, date, date)', 'fn_fund_get_count(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
