-- 0212: chủ cơ sở đổi một khoản tiền mặt ghi sau khi kiểm két thành "trước khi kiểm tiền"
-- (việc 24; Tùng 24/12 10:38, 10:40, 10:46, 10:49, duyệt code 11:06; thiết kế SD27–SD36).
-- 1) cash_timing_marks: dấu của chủ cho đơn, lần nhân viên giao chủ (một chiều), lần chủ giao. Chỉ thêm, dòng mới nhất có hiệu lực.
--    Số tiền luôn tính lại từ bản ghi gốc. Sửa đơn, sửa lần giao sinh bản mới thì dấu đi theo (khóa theo bản đầu tiên).
-- 2) Khoản chi, phiếu nhập vẫn dùng expenses.before_count (0206), nhưng chỉ chủ và admin chọn được "trước khi kiểm"; nhân viên luôn là sau khi kiểm, không bị hỏi.
-- Không bản ghi cũ nào đổi số: chưa có dấu nào thì mọi phép tính như trước.

create table if not exists public.cash_timing_marks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid unique,
  outlet_id uuid not null references public.outlets(id),
  business_date date not null,
  kind text not null check (kind in ('order', 'handover', 'give')),
  root_id uuid not null,
  before_count boolean not null,
  created_by uuid default auth.uid() references public.profiles(id),
  created_at timestamptz not null default clock_timestamp()
);
comment on table public.cash_timing_marks is '0212: chủ đổi khoản ghi sau khi kiểm két là tiền vào, ra trước hay sau lúc kiểm. root_id = bản đầu tiên của đơn hoặc lần giao. Chỉ thêm, dòng mới nhất có hiệu lực.';
create index if not exists cash_timing_marks_day on public.cash_timing_marks (outlet_id, business_date, kind, root_id, created_at desc);
create index if not exists audit_log_order_edit_old on public.audit_log ((old_row->>'order_id')) where table_name = 'orders' and action = 'edit';
alter table public.cash_timing_marks enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'cash_timing_marks') then
    create policy cash_timing_marks_read on public.cash_timing_marks for select to authenticated using (public.can_access_outlet(outlet_id));
  end if;
end $$;
revoke insert, update, delete on public.cash_timing_marks from anon, authenticated;

create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0212), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

-- Số của mọi ngày đã ghi trước khi đổi; cuối file so lại, lệch một đồng thì dừng cả migration
create temp table _0212_truoc on commit drop as
  select d.id, d.outlet_id, d.business_date, to_jsonb(public._cash_calc(d.id)) as c, public._cash_after_count(d.outlet_id, d.business_date) as a, public._cash_fix(d.outlet_id, d.business_date) as f
    from public.day_ends d where d.status = 'active';

-- ===== Bản đầu tiên của một đơn, một lần giao =====
create or replace function public._timing_root(p_kind text, p_id uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid := p_id; n uuid; i int := 0;
begin
  loop
    n := null; i := i + 1;
    if p_kind = 'order' then
      select (a.old_row->>'order_id')::uuid into n from audit_log a
       where a.table_name = 'orders' and a.row_id = v and a.action = 'edit' and a.old_row->>'business_date' = a.new_row->>'business_date' order by a.id limit 1;
    elsif p_kind = 'handover' then select edit_of into n from cash_handovers where id = v;
    else select edit_of into n from cash_gives where id = v; end if;
    exit when n is null or n = v or i > 100;
    v := n;
  end loop;
  return v;
end $$;

/* Dấu đang có hiệu lực: true = chủ đổi thành trước khi kiểm */
create or replace function public._timing_before(p_kind text, p_id uuid, p_outlet uuid, p_date date) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from cash_timing_marks m where m.outlet_id = p_outlet and m.business_date = p_date and m.kind = p_kind) then return false; end if;
  return coalesce((select m.before_count from cash_timing_marks m where m.outlet_id = p_outlet and m.business_date = p_date and m.kind = p_kind
                      and m.root_id = public._timing_root(p_kind, p_id) order by m.created_at desc limit 1), false);
end $$;

/* Một đơn (kể cả các lần sửa) làm tiền mặt đổi bao nhiêu sau lúc đếm: cùng cách tính với các dòng đơn ở _cash_after_count.
   what: new ghi sau khi đếm · edit sửa · cancel hủy · marked đánh dấu tiền mặt · unmark bỏ đánh dấu */
create or replace function public._timing_order(p_day_end uuid, p_root uuid,
  out cur uuid, out amount int, out was int, out at timestamptz, out what text, out seq int, out n int)
language sql stable security definer set search_path = public as $$
  with recursive d as (select * from day_ends where id = p_day_end),
  ch as (
    select p_root as id, 1 as n
    union all
    select a.row_id, ch.n + 1 from ch join audit_log a on a.table_name = 'orders' and a.action = 'edit' and a.old_row->>'order_id' = ch.id::text and a.old_row->>'business_date' = a.new_row->>'business_date'
     where ch.n < 100),
  s as (
    select o.id, ch.n, o.seq_in_day, o.created_at, o.status, d.created_at as t, r.created_at as cancel_at, pc.at as pm_at_changed,
           case when o.status = 'active' and o.payment_method = 'cash' and not o.is_gift then o.total_vnd else 0 end as now_vnd,
           case when o.created_at <= d.created_at and (r.created_at is null or r.created_at > d.created_at) and not o.is_gift
                 and (case when b.id is not null then b.new_row->>'payment_method' when a.id is not null then a.old_row->>'payment_method' else o.payment_method end) = 'cash' then o.total_vnd else 0 end as at_count
      from d join ch on true join orders o on o.id = ch.id and o.outlet_id = d.outlet_id and o.business_date = d.business_date and o.status <> 'reversal'
      left join lateral (select x.created_at from orders x where x.reversal_of = o.id and x.status = 'reversal' order by x.created_at limit 1) r on true
      left join lateral (select l.id, l.new_row from audit_log l where l.table_name = 'orders' and l.row_id = o.id and l.action = 'set_info'
                           and l.at <= d.created_at and l.new_row ? 'payment_method' order by l.at desc, l.id desc limit 1) b on true
      left join lateral (select l.id, l.old_row from audit_log l where l.table_name = 'orders' and l.row_id = o.id and l.action = 'set_info'
                           and l.at > d.created_at and l.old_row ? 'payment_method' order by l.at, l.id limit 1) a on true
      left join lateral (select max(l.at) as at from audit_log l where l.table_name = 'orders' and l.row_id = o.id and l.action = 'set_info' and l.at > d.created_at
                           and (l.old_row->>'payment_method') is distinct from (l.new_row->>'payment_method')) pc on true),
  z as (select * from s order by n desc limit 1)
  select z.id, (select sum(now_vnd - at_count) from s)::int, (select sum(at_count) from s)::int,
         case when z.status <> 'active' then z.cancel_at when z.n > 1 and z.created_at > z.t then z.created_at when z.pm_at_changed is not null then z.pm_at_changed else z.created_at end,
         case when z.status <> 'active' then 'cancel' when z.n > 1 and z.created_at > z.t then 'edit' when z.pm_at_changed is not null and z.now_vnd > 0 then 'marked'
              when z.pm_at_changed is not null then 'unmark' else 'new' end,
         z.seq_in_day, z.n
    from z
$$;

/* Các khoản chủ đã đổi thành trước khi kiểm của một lần đếm. amount: két tăng (+) hay giảm (−) bao nhiêu nhờ khoản đó. */
create or replace function public._timing_marks(p_day_end uuid)
returns table (kind text, root_id uuid, ref_id uuid, amount int, at timestamptz, what text, seq int, marked_by uuid, marked_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare d day_ends; m record; o record; g record; h record;
begin
  select * into d from day_ends where id = p_day_end;
  for m in select x.* from (select distinct on (c.kind, c.root_id) c.* from cash_timing_marks c where c.outlet_id = d.outlet_id and c.business_date = d.business_date
             order by c.kind, c.root_id, c.created_at desc) x where x.before_count order by x.created_at loop
    kind := m.kind; root_id := m.root_id; marked_by := m.created_by; marked_at := m.created_at; seq := null; amount := 0;
    if m.kind = 'order' then
      select * into o from public._timing_order(p_day_end, m.root_id);
      ref_id := o.cur; amount := o.amount; at := o.at; what := o.what; seq := o.seq;
    elsif m.kind = 'give' then
      with recursive ch as (select m.root_id as id union all select x.id from ch join cash_gives x on x.edit_of = ch.id)
      select x.id, x.created_at, s.effective_vnd into g from ch join cash_gives x on x.id = ch.id, lateral public._cash_give_state(x.id) s
       where s.state <> 'cancelled' and x.created_at > d.created_at limit 1;
      ref_id := g.id; amount := g.effective_vnd; at := g.created_at; what := 'give';
    else
      with recursive ch as (select m.root_id as id union all select x.id from ch join cash_handovers x on x.edit_of = ch.id)
      select x.id, x.created_at, x.declared_vnd into h from ch join cash_handovers x on x.id = ch.id
       where public._cash_handover_state(x.id) <> 'cancelled' and x.created_at > d.created_at limit 1;
      ref_id := h.id; amount := -h.declared_vnd; at := h.created_at; what := 'handover';
    end if;
    if ref_id is not null and coalesce(amount, 0) <> 0 then return next; end if;
  end loop;
end $$;
create or replace function public._timing_sum(p_day_end uuid, p_kind text default null) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(m.amount), 0)::int from public._timing_marks(p_day_end) m where p_kind is null or m.kind = p_kind
$$;

-- ===== Kết quả lúc đếm =====
select pg_temp.patch('_cash_diff_count', '- public._late_exp(d.id)', '- public._late_exp(d.id) + public._timing_sum(d.id)');
select pg_temp.patch('_cash_calc',
  'late := public._late_exp(p_day_end) + p_extra;', 'late := public._late_exp(p_day_end) - public._timing_sum(p_day_end) + p_extra; -- phần két lúc đếm bớt thiếu nhờ các khoản tính lại là trước khi kiểm',
  'and not h.in_shift', 'and not h.in_shift and not public._timing_before(''handover'', h.id, h.outlet_id, h.business_date)');
/* Giao chủ đã đổi thành trước khi kiểm thì như giao giữa ca */
select pg_temp.patch('_cash_taken', 'and h.in_shift', 'and (h.in_shift or public._timing_before(''handover'', h.id, h.outlet_id, h.business_date))');
select pg_temp.patch('_handover_avail', 'and not x.in_shift', 'and not x.in_shift and not public._timing_before(''handover'', x.id, x.outlet_id, x.business_date)');
select pg_temp.patch('fn_declare_cash_handover', 'and h.business_date = v_date and not h.in_shift', 'and h.business_date = v_date and not h.in_shift and not public._timing_before(''handover'', h.id, h.outlet_id, h.business_date)');
select pg_temp.patch('fn_cash_handovers', '''in_shift'', h.in_shift,', '''in_shift'', h.in_shift or public._timing_before(''handover'', h.id, h.outlet_id, h.business_date),');
select pg_temp.patch('fn_cash_gives', '''edit_of'', g.edit_of,', '''edit_of'', g.edit_of, ''before_count'', public._timing_before(''give'', g.id, g.outlet_id, g.business_date),');
select pg_temp.patch('fn_attention', '+ public._late_exp(d.id) as d0', '+ public._late_exp(d.id) - public._timing_sum(d.id) as d0');

create or replace function public._late_text(p_day_end uuid) returns text
language sql stable security definer set search_path = public as $$
  with l as (
    select e.created_at as at, true as chi, public._person_label(e.created_by) || ' ghi bù ' || coalesce(e.item_name, 'khoản chi') || ' ' || public._vnd(e.amount_vnd)
           || coalesce(' (lý do két thừa: ' || e.before_reason || ')', '') as t from public._late_expenses(p_day_end) e
    union all
    select m.marked_at, false, public._person_label(m.marked_by) || ' đổi ' || case m.kind when 'order' then 'đơn #' || m.seq when 'give' then 'lần chủ giao' else 'lần giao chủ' end
           || ' ' || public._vnd(abs(m.amount)) || ' thành trước khi kiểm' from public._timing_marks(p_day_end) m)
  select 'Trước khi ' || case when (select bool_and(chi) from l) then 'ghi bù ' else 'đổi ' end
         || case when x.v < 0 then 'thiếu ' || public._vnd(-x.v) when x.v > 0 then 'thừa ' || public._vnd(x.v) else 'khớp' end
         || ' · ' || (select string_agg(l.t, ', ' order by l.at) from l)
    from (select (c.diff - c.late)::int as v from public._cash_calc(p_day_end) c) x where exists (select 1 from l)
$$;

select pg_temp.patch('_cash_fix',
  '''shift_expense_vnd'', (select public._late_exp(d.id) from d),', '''shift_expense_vnd'', (select public._late_exp(d.id) from d),
    ''expected_cash_vnd'', (select public._timing_sum(d.id, ''order'') from d),
    ''marks'', coalesce((select jsonb_agg(jsonb_build_object(''kind'', m.kind, ''id'', m.ref_id, ''vnd'', m.amount, ''at'', m.at, ''what'', m.what, ''seq'', m.seq,
                ''by'', public._person_label(m.marked_by), ''marked_at'', m.marked_at) order by m.at) from d, lateral public._timing_marks(d.id) m), ''[]''::jsonb),',
  '''cash_given_vnd'', (select fg from f), ''cash_taken_vnd'', (select ft from f)',
  '''cash_given_vnd'', (select f.fg + public._timing_sum(d.id, ''give'') from f, d), ''cash_taken_vnd'', (select f.ft - public._timing_sum(d.id, ''handover'') from f, d)');

-- ===== Sau khi đếm: bỏ các khoản đã đổi thành trước, thêm khóa để app mở đúng màn sửa =====
select pg_temp.patch('_cash_after_count',
  '- public._late_exp(d.id) as box_at,', '- public._late_exp(d.id) + public._timing_sum(d.id) as box_at,',
  'coalesce(d.cash_given_vnd, 0) + fx.fg as cash_given_vnd,', 'coalesce(d.cash_given_vnd, 0) + fx.fg + public._timing_sum(d.id, ''give'') as cash_given_vnd,',
  'coalesce(d.cash_taken_vnd, 0) + fx.ft as cash_taken_vnd,', 'coalesce(d.cash_taken_vnd, 0) + fx.ft - public._timing_sum(d.id, ''handover'') as cash_taken_vnd,',
  'and rv.reversal_reason = ''Sửa đơn'' limit 1) as edit_from,', 'and rv.reversal_reason like ''Sửa đơn%'' limit 1) as edit_from,',
  'case when s.cancel_reason = ''Sửa đơn'' then', 'case when s.cancel_reason like ''Sửa đơn%'' and exists (select 1 from s n where n.edit_from = s.seq_in_day and n.created_at = s.cancel_at) then',
  '''shift_expense_vnd'' as k', '''shift_expense_vnd'' as k, ''expense'' as rk, ex.id as rid',
  'ex.amount_vnd, ''shift_expense_vnd''
', 'ex.amount_vnd, ''shift_expense_vnd'', null, null
',
  's.effective_vnd, ''cash_given_vnd''
', 's.effective_vnd, ''cash_given_vnd'', ''give'', g.id
',
  'and s.effective_vnd <> 0
', 'and s.effective_vnd <> 0
       and not public._timing_before(''give'', g.id, p_outlet, p_date)
',
  '-r.amount_vnd, null
', '-r.amount_vnd, null, null, null
',
  'h.business_date = p_date and not h.in_shift', 'h.business_date = p_date and not h.in_shift and not public._timing_before(''handover'', h.id, h.outlet_id, h.business_date)',
  'null::text as name from items where amount <> 0', 'null::text as name, ''order'' as rk, order_id as rid from items where amount <> 0
       and not public._timing_before(''order'', order_id, p_outlet, p_date)',
  'null, null, null, null, amount, name from timed', 'null, null, null, null, amount, name, rk, rid from timed',
  'null::timestamptz, amt, null from others)', 'null::timestamptz, amt, null, null, null from others)',
  '''amount_vnd'', amount, ''name'', name)', '''amount_vnd'', amount, ''name'', name, ''ref_kind'', rk, ''ref_id'', rid)',
  'from s where unpaid_at)', 'from s where unpaid_at and not public._timing_before(''order'', s.id, p_outlet, p_date))');

-- ===== Hỏi và đổi =====
/* Bù dư mà tiền bù còn trong két (chưa bàn giao): nhân viên lấy lại ngay từ két. Trả số đã lấy lại. */
create or replace function public._topup_take_back(p_day_end uuid, p_expense uuid) returns int
language plpgsql security definer set search_path = public as $$
declare d day_ends; c record;
begin
  select * into d from day_ends where id = p_day_end;
  select * into c from public._cash_calc(d.id);
  if c.due > 0 and c.handed_at is null and d.cash_topup_vnd - c.returned >= c.due then
    insert into cash_topup_returns (outlet_id, business_date, day_end_id, expense_id, source, amount_vnd, created_at)
    values (d.outlet_id, d.business_date, d.id, p_expense, 'till', c.due, now()); -- cùng giờ với khoản chi
    return c.due;
  end if;
  return 0;
end $$;

/* Khoản này có được đổi trước/sau không, đang tính thế nào, đổi thì két ra sao. null = không có gì để đổi.
   p_vnd: tiền mặt của đơn sau khi sửa (màn Sửa đơn hỏi trước khi lưu). */
create or replace function public._cash_timing(p_kind text, p_id uuid, p_vnd int default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d day_ends; v_outlet uuid; v_date date; v_amt int; v_cur int; v_at timestamptz; v_what text; v_seq int; o record; h cash_handovers; g cash_gives; s record;
        v_root uuid; m cash_timing_marks; v_before boolean; v_given int; cb record; ca record; v_mng boolean;
begin
  if p_kind = 'order' then select outlet_id, business_date into v_outlet, v_date from orders where id = p_id and status <> 'reversal';
  elsif p_kind = 'handover' then select * into h from cash_handovers where id = p_id; v_outlet := h.outlet_id; v_date := h.business_date;
  elsif p_kind = 'give' then select * into g from cash_gives where id = p_id; v_outlet := g.outlet_id; v_date := g.business_date;
  else raise exception 'Loại khoản không đúng' using errcode = 'P0001'; end if;
  if v_outlet is null or auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Không tìm thấy khoản này' using errcode = '42501'; end if;
  if not public._late_ask_on(v_outlet) then return null; end if;
  d := public._count_of(v_outlet, v_date);
  if d.id is null then return null; end if;
  v_root := public._timing_root(p_kind, p_id);
  select x.* into m from cash_timing_marks x where x.outlet_id = v_outlet and x.business_date = v_date and x.kind = p_kind and x.root_id = v_root order by x.created_at desc limit 1;
  v_before := coalesce(m.before_count, false);
  if p_kind = 'order' then
    select * into o from public._timing_order(d.id, v_root);
    if o.cur is distinct from p_id then return null; end if; -- bản cũ của đơn đã sửa: đổi ở đơn mới
    v_cur := o.amount; v_amt := o.amount; v_at := o.at; v_what := o.what; v_seq := o.seq;
    if p_vnd is not null and p_vnd - o.was <> o.amount then v_amt := p_vnd - o.was; v_at := null; v_what := 'edit'; end if;
  elsif p_kind = 'handover' then
    -- Bàn giao cuối ca làm trên tiền đang có trong két, giao giữa ca đã ở trước lúc đếm: không có gì để đổi
    if h.in_shift or h.handback or h.counted_vnd is not null or h.created_at <= d.created_at or public._cash_handover_state(h.id) = 'cancelled' then return null; end if;
    v_amt := -h.declared_vnd; v_cur := v_amt; v_at := h.created_at; v_what := 'handover';
  else
    s := public._cash_give_state(g.id);
    if s.state = 'cancelled' or g.created_at <= d.created_at then return null; end if;
    v_amt := s.effective_vnd; v_cur := v_amt; v_at := g.created_at; v_what := 'give';
    -- Lần đếm trước 23/12 13:00: số chụp có thể đã gồm lần giao này (T6), khi đó không có gì để đổi
    if not v_before and d.created_at < timestamptz '2026-12-23 13:00+07' then
      select coalesce(sum((x->>'amount_vnd')::int), 0)::int into v_given from jsonb_array_elements(public._cash_after_count(v_outlet, v_date)->'items') x where x->>'kind' = 'other:cash_given_vnd';
      if v_given < v_amt then return null; end if;
    end if;
  end if;
  if coalesce(v_amt, 0) = 0 then return null; end if;
  v_cur := case when v_before then coalesce(v_cur, 0) else 0 end; -- phần đang nằm trong kết quả lúc đếm
  select * into cb from public._cash_calc(d.id, v_cur - v_amt);
  select * into ca from public._cash_calc(d.id, v_cur);
  v_mng := public.can_manage_outlet(v_outlet);
  return jsonb_build_object('kind', p_kind, 'id', p_id, 'outlet_id', v_outlet, 'business_date', v_date, 'seq', v_seq, 'amount_vnd', v_amt, 'at', v_at, 'what', v_what, 'counted_at', d.created_at,
    'before', v_before, 'by', public._person_label(m.created_by), 'marked_at', m.created_at,
    'can_change', v_mng and v_date >= public.vn_today() - 7, 'too_old', v_date < public.vn_today() - 7, 'ignore_vnd', public._cash_ignore(v_outlet),
    'after_diff_vnd', ca.diff, 'after_net_vnd', ca.net, 'before_diff_vnd', cb.diff, 'before_net_vnd', cb.net,
    'excess_vnd', greatest(cb.due - ca.due, 0), 'from_owner', cb.handed_at is not null or d.cash_topup_vnd - cb.returned < cb.due, 'topup_vnd', d.cash_topup_vnd + public._handover_topup(v_outlet, v_date));
end $$;
create or replace function public.fn_cash_timing(p_kind text, p_id uuid, p_vnd int default null) returns jsonb
language sql stable security definer set search_path = public as $$ select public._cash_timing(p_kind, p_id, p_vnd) $$;

create or replace function public.fn_mark_cash_timing(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_kind text := p->>'kind'; v_id uuid := (p->>'id')::uuid; v_before boolean := (p->>'before_count')::boolean; v_client uuid := nullif(p->>'client_id', '')::uuid;
        i jsonb; d day_ends; c record; v_back int := 0; v_outlet uuid; v_date date;
begin
  i := public._cash_timing(v_kind, v_id);
  if v_client is not null and exists (select 1 from cash_timing_marks where client_id = v_client) then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  if v_kind = 'order' then select outlet_id into v_outlet from orders where id = v_id;
  elsif v_kind = 'handover' then select outlet_id into v_outlet from cash_handovers where id = v_id; else select outlet_id into v_outlet from cash_gives where id = v_id; end if;
  if not public.can_manage_outlet(v_outlet) then
    raise exception 'Chỉ chủ cơ sở đổi được tiền vào, ra trước hay sau khi kiểm két. Nhắn chủ cơ sở sửa giúp.' using errcode = '42501';
  end if;
  if v_before is null then raise exception 'Chọn trước hay sau khi kiểm tiền.' using errcode = 'P0001'; end if;
  if i is null then raise exception 'Khoản này không còn là tiền mặt ghi sau lần kiểm két nào, nên không có gì để đổi. Tải lại màn này để xem.' using errcode = 'P0001'; end if;
  v_date := (i->>'business_date')::date;
  if (i->>'too_old')::boolean then raise exception 'Ngày % đã quá 7 ngày nên không đổi được nữa.', to_char(v_date, 'DD/MM') using errcode = 'P0001'; end if;
  d := public._count_of(v_outlet, v_date);
  perform 1 from day_ends where id = d.id for update;
  if (i->>'before')::boolean is distinct from v_before then
    insert into cash_timing_marks (client_id, outlet_id, business_date, kind, root_id, before_count) values (v_client, v_outlet, v_date, v_kind, public._timing_root(v_kind, v_id), v_before);
    if v_before then v_back := public._topup_take_back(d.id, null); end if;
  end if;
  select * into c from public._cash_calc(d.id);
  return jsonb_build_object('id', v_id, 'before', v_before, 'diff_vnd', c.diff, 'net_vnd', c.net, 'due_vnd', c.due, 'back_vnd', v_back);
end $$;

-- Sửa đơn: chủ chọn luôn trước/sau rồi lưu một lần (SD29, Tùng 10:49)
select pg_temp.patch('fn_edit_order',
  'return v_res || jsonb_build_object(''replaced'', p_order);', 'if nullif(p->>''before_count'', '''') is not null and public._cash_timing(''order'', v_new) is not null then
    perform public.fn_mark_cash_timing(jsonb_build_object(''kind'', ''order'', ''id'', v_new, ''before_count'', p->>''before_count''));
  end if;
  return v_res || jsonb_build_object(''replaced'', p_order);');

-- ===== Khoản chi, nhập hàng: chỉ chủ chọn được "trước khi kiểm" (SD33, SD35, Tùng 10:46) =====
/* before_keep chỉ có giá trị khi chính máy chủ đặt (sửa, chuyển khoản, phiếu nhập kèm khoản chi): ghi dấu trong giao dịch, app không tự gửi được */
create or replace function public._before_pick(p_till uuid, p_date date, p_src text, p jsonb) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare d day_ends; v boolean := nullif(p->>'before_count', '')::boolean; v_mng boolean := public.can_manage_outlet(p_till);
begin
  if coalesce(p_src, '') <> 'till' then return null; end if;
  if coalesce((p->>'before_keep')::boolean, false) and (v_mng or not coalesce(v, false) or current_setting('baba.before_keep', true) = txid_current()::text) then return v; end if;
  if not public._late_ask_on(p_till) then return null; end if;
  d := public._count_of(p_till, p_date);
  if d.id is null then return null; end if;
  if not v_mng then return false; end if; -- nhân viên: luôn là sau khi kiểm, không hỏi
  if v is null then
    raise exception 'Két % đã kiểm lúc %. Chọn lấy tiền ra trước hay sau khi kiểm két rồi lưu lại. Nếu app chưa hiện câu hỏi này thì đóng app rồi mở lại.',
      to_char(p_date, 'DD/MM'), to_char(d.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') using errcode = 'P0001';
  end if;
  if v then perform set_config('baba.before_keep', txid_current()::text, true); end if;
  return v;
end $$;

/* Sửa khoản đang trừ cùng két, cùng ngày: nhân viên sửa thì giữ dấu cũ; chủ đổi được, kể cả khoản cũ chưa có câu trả lời mà ghi sau lúc kiểm, trong 7 ngày. */
create or replace function public._before_edit(p jsonb, p_was_till boolean, p_till uuid, p_date date, p_before boolean, p_at timestamptz, p_new_till uuid, p_new_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d day_ends; v boolean := nullif(p->>'before_count', '')::boolean;
begin
  if not p_was_till or p_till is distinct from p_new_till or p_date is distinct from p_new_date then return p - 'before_keep'; end if;
  d := public._count_of(p_till, p_date);
  if d.id is null or p_at <= d.created_at or (p_before is null and (v is null or d.created_at < timestamptz '2026-12-23 13:00+07')) or not public._late_ask_on(p_till) then
    v := p_before;
  elsif not public.can_manage_outlet(p_till) then v := p_before;
  else
    v := coalesce(v, p_before);
    if v is distinct from coalesce(p_before, false) and p_date < public.vn_today() - 7 then raise exception 'Ngày % đã quá 7 ngày nên không đổi trước, sau khi kiểm két được nữa.', to_char(p_date, 'DD/MM') using errcode = 'P0001'; end if;
  end if;
  if v then perform set_config('baba.before_keep', txid_current()::text, true); end if;
  return (p - 'before_count') || '{"before_keep": true}' || case when v is null then '{}'::jsonb else jsonb_build_object('before_count', v) end;
end $$;

select pg_temp.patch('_before_done',
  '    if v_reason is null then
      raise exception ''Két % thành thừa %. Chọn Sau khi đếm, hoặc chọn lý do két thừa rồi lưu lại.'', to_char(p_date, ''DD/MM''), public._vnd(c.net) using errcode = ''P0001'';
    end if;
    update expenses set before_reason = left(v_reason, 200)', '    -- 0212: chỉ chủ chọn được Trước nên không bắt lý do nữa, màn hình đã báo số lệch mới
    update expenses set before_reason = coalesce(left(v_reason, 200), before_reason)',
  '  if c.due > 0 and c.handed_at is null and d.cash_topup_vnd - c.returned >= c.due then
    -- Chưa bàn giao: tiền bù còn trong két, nhân viên lấy lại ngay. Tiền bù đã đưa chủ (bàn giao, giao giữa ca) thì chủ trả
    v_back := c.due;
    insert into cash_topup_returns (outlet_id, business_date, day_end_id, expense_id, source, amount_vnd, created_at)
    values (p_till, p_date, d.id, p_expenses[1], ''till'', v_back, now()); -- cùng giờ với khoản chi
    select * into c from public._cash_calc(d.id);
  end if;', '  -- Chưa bàn giao: tiền bù còn trong két, nhân viên lấy lại ngay. Tiền bù đã đưa chủ (bàn giao, giao giữa ca) thì chủ trả
  v_back := public._topup_take_back(d.id, p_expenses[1]);
  if v_back > 0 then select * into c from public._cash_calc(d.id); end if;',
  'then '' Lý do: '' || v_reason || ''.''', 'and v_reason is not null then '' Lý do: '' || v_reason || ''.''');

select pg_temp.patch('fn_before_count_info',
  'if e.before_count is null or e.created_at <= d.created_at then return null; end if;',
  'if e.created_at <= d.created_at or (e.before_count is null and d.created_at < timestamptz ''2026-12-23 13:00+07'') then return null; end if;',
  'and h.business_date = p_date and not h.in_shift', 'and h.business_date = p_date and not h.in_shift and not public._timing_before(''handover'', h.id, h.outlet_id, h.business_date)',
  'case when e.before_count is not null then e.before_count end', 'case when e.id is not null and (v_old_b <> 0 or v_old_a <> 0) then coalesce(e.before_count, false) end,
    ''can_pick'', public.can_manage_outlet(p_outlet)');

select pg_temp.patch('fn_topup_due', '''returns'', coalesce((', '''marks'', coalesce((select jsonb_agg(jsonb_build_object(''kind'', m.kind, ''seq'', m.seq, ''vnd'', m.amount, ''at'', m.marked_at, ''by'', public._person_label(m.marked_by)) order by m.marked_at)
                   from public._timing_marks(d.id) m), ''[]''::jsonb),
    ''returns'', coalesce((');

do $$ declare f text; begin
  foreach f in array array['_timing_root(text, uuid)', '_timing_before(text, uuid, uuid, date)', '_timing_order(uuid, uuid)', '_timing_marks(uuid)', '_timing_sum(uuid, text)',
    '_topup_take_back(uuid, uuid)', '_cash_timing(text, uuid, integer)', '_late_text(uuid)', '_before_pick(uuid, date, text, jsonb)', '_before_edit(jsonb, boolean, uuid, date, boolean, timestamptz, uuid, date)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['fn_cash_timing(text, uuid, integer)', 'fn_mark_cash_timing(jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

-- Chưa có dấu nào thì mọi ngày cũ phải ra đúng số như trước
do $$ declare n int; begin
  select count(*) into n from _0212_truoc t, lateral public._cash_after_count(t.outlet_id, t.business_date) as n1(x)
   where t.c is distinct from to_jsonb(public._cash_calc(t.id)) or t.a - 'items' is distinct from n1.x - 'items'
      or t.f is distinct from public._cash_fix(t.outlet_id, t.business_date) - 'marks' - 'expected_cash_vnd';
  if n > 0 then raise exception '0212: % ngày đổi số so với trước, dừng lại', n; end if;
end $$;
