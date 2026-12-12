-- 0171 · Kiểm tiền tính theo lúc đếm; thay đổi tiền mặt sau khi đếm tách riêng (Tùng 12/12/2026 19:37–20:38; thiết kế BL05–BL09)
-- Sự cố: Phan Văn Hớn 12/12 đếm lúc 11:23 thừa 400; 16:31 có đơn tiền mặt 20.000 ghi thêm, báo cáo (0162) so số đếm cũ với
-- doanh thu mới nên báo THIẾU 19.600 oan.
-- Từ bản này (thay cách tính của 0162):
--   · Kết quả két (khớp, thiếu, thừa) luôn là phép so lúc đếm: số chụp ở day_ends (két đầu ca, chủ giao, chi trong ca,
--     giao chủ trong ca, bán tiền mặt) so với số đếm được. Cần xử lý, Tổng quan chuỗi, Hao hụt, báo cáo nhân viên dùng số này.
--   · Mọi thay đổi tiền mặt sau giờ đếm liệt kê riêng (_cash_after_count): đơn bán mới, đơn đánh dấu tiền mặt sau khi đếm
--     (Tùng 20:35: đơn chưa đánh dấu coi như chưa có trong két, đánh dấu lúc nào thì tiền vào két lúc đó), hủy hoặc sửa đơn,
--     đổi cách nhận tiền, các khoản khác đổi sau lúc đếm. Khoản này vẫn tính vào tiền két (Tùng 20:25) tới lần bàn giao sau nó
--     hoặc sang két đầu ngày hôm sau.
--   · Bàn giao sau khi ghi cuối ngày: tiền lẽ ra còn trong két = số đếm + thay đổi sau khi đếm (tới lúc bàn giao) − các lần giao trước.
--   · Cần xử lý: két lệch chỉ theo lúc đếm; thêm việc "tiền mặt sau khi đếm chưa đếm" khi chưa có bàn giao nào sau các khoản đó.

-- Tiền mặt của từng đơn trong ngày: lúc đếm và bây giờ, kèm giờ đổi.
create or replace function public._cash_after_count(p_outlet uuid, p_date date) returns jsonb
language sql stable security definer set search_path = public as $$
  with de as (
    select d.created_at as t, d.cash_counted_vnd as counted,
           coalesce(d.cash_open_vnd, 0) + coalesce(d.cash_given_vnd, 0) + coalesce(d.expected_cash_vnd, 0)
             - coalesce(d.shift_expense_vnd, 0) - coalesce(d.cash_taken_vnd, 0) as box_at,
           d.cash_open_vnd, d.cash_given_vnd, d.shift_expense_vnd, d.cash_taken_vnd, d.expected_cash_vnd
      from day_ends d where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active'
     order by d.created_at desc limit 1),
  o as (
    select o.id, o.seq_in_day, o.status, o.is_gift, o.total_vnd, o.payment_method, o.created_at, o.placed_at,
           r.created_at as cancel_at, r.reversal_reason as cancel_reason,
           -- đơn này sinh ra từ Sửa đơn (cùng lúc với dòng đảo của đơn cũ)
           (select x.seq_in_day from orders rv join orders x on x.id = rv.reversal_of
             where rv.outlet_id = o.outlet_id and rv.status = 'reversal' and rv.created_at = o.created_at and rv.reversal_reason = 'Sửa đơn' limit 1) as edit_from,
           -- cách nhận tiền lúc đếm: lần đánh dấu cuối trước giờ đếm; chưa có thì lấy số cũ của lần đánh dấu đầu tiên sau giờ đếm
           (select case when b.id is not null then b.new_row->>'payment_method' when a.id is not null then a.old_row->>'payment_method' else o.payment_method end
              from de
              left join lateral (select l.id, l.new_row from audit_log l where l.table_name = 'orders' and l.row_id = o.id and l.action = 'set_info'
                                   and l.at <= de.t and l.new_row ? 'payment_method' order by l.at desc, l.id desc limit 1) b on true
              left join lateral (select l.id, l.old_row from audit_log l where l.table_name = 'orders' and l.row_id = o.id and l.action = 'set_info'
                                   and l.at > de.t and l.old_row ? 'payment_method' order by l.at, l.id limit 1) a on true) as pm_at,
           (select max(l.at) from audit_log l, de where l.table_name = 'orders' and l.row_id = o.id and l.action = 'set_info' and l.at > de.t
               and (l.old_row->>'payment_method') is distinct from (l.new_row->>'payment_method')) as pm_changed_at
      from orders o
      left join lateral (select r.created_at, r.reversal_reason from orders r where r.reversal_of = o.id and r.status = 'reversal' order by r.created_at limit 1) r on true
     where o.outlet_id = p_outlet and o.business_date = p_date and o.status <> 'reversal'),
  s as (
    select o.*, de.t,
           case when o.created_at <= de.t and (o.cancel_at is null or o.cancel_at > de.t) and o.pm_at = 'cash' and not o.is_gift then o.total_vnd else 0 end as at_count,
           case when o.status = 'active' and o.payment_method = 'cash' and not o.is_gift then o.total_vnd else 0 end as now_vnd,
           o.created_at <= de.t and (o.cancel_at is null or o.cancel_at > de.t) and o.pm_at is null and not o.is_gift and o.total_vnd > 0 as unpaid_at
      from o, de),
  items0 as (
    select case when s.created_at > s.t then case when s.edit_from is not null then 'edit_new' else 'new' end
                when s.at_count > 0 and s.now_vnd = 0 and s.cancel_at > s.t then case when s.cancel_reason = 'Sửa đơn' then 'edit_old' else 'cancel' end
                when s.at_count > 0 and s.now_vnd = 0 then 'unmark'
                else 'marked' end as kind,
           case when s.created_at > s.t then s.created_at
                when s.at_count > 0 and s.now_vnd = 0 and s.cancel_at > s.t then s.cancel_at
                else coalesce(s.pm_changed_at, s.t) end as at,
           s.id as order_id, s.seq_in_day as seq, s.edit_from, s.placed_at, s.payment_method, s.now_vnd - s.at_count as amount
      from s where s.now_vnd <> s.at_count or (s.created_at > s.t and s.edit_from is not null)),
  -- Sửa đơn sau khi đếm: gộp đơn cũ vào dòng đơn mới, chỉ hiện phần tiền mặt thay đổi
  items as (
    select i.kind, i.at, i.order_id, i.seq, i.edit_from, i.placed_at, i.payment_method,
           i.amount + case when i.kind = 'edit_new' then coalesce((select sum(x.amount) from items0 x where x.kind = 'edit_old' and x.seq = i.edit_from and x.at = i.at), 0) else 0 end as amount
      from items0 i
     where not (i.kind = 'edit_old' and exists (select 1 from items0 n where n.kind = 'edit_new' and n.edit_from = i.seq and n.at = i.at))),
  live as (select public._cash_live(p_outlet, p_date) as l),
  others as (
    -- Các khoản khác đổi sau lúc đếm (két đầu ca, chủ giao, chi trong ca, giao chủ trong ca); phần bán tiền mặt còn lệch
    -- so với số chụp (vd bản ghi cũ) gộp vào dòng 'sales'
    select k, amt from de, live, lateral (values
      ('cash_open_vnd', coalesce((live.l->>'cash_open_vnd')::int, 0) - coalesce(de.cash_open_vnd, 0)),
      ('cash_given_vnd', (live.l->>'cash_given_vnd')::int - coalesce(de.cash_given_vnd, 0)),
      ('shift_expense_vnd', -((live.l->>'shift_expense_vnd')::int - coalesce(de.shift_expense_vnd, 0))),
      ('cash_taken_vnd', -((live.l->>'cash_taken_vnd')::int - coalesce(de.cash_taken_vnd, 0))),
      ('sales', (live.l->>'expected_cash_vnd')::int - coalesce(de.expected_cash_vnd, 0) - coalesce((select sum(amount) from items), 0))
    ) v(k, amt) where amt <> 0),
  hand as (
    select max(h.created_at) as at from cash_handovers h, de
     where h.outlet_id = p_outlet and h.business_date = p_date and not h.in_shift and h.created_at > de.t
       and public._cash_handover_state(h.id) <> 'cancelled'),
  all_items as (
    select kind, at, order_id, seq, edit_from, placed_at, amount from items where amount <> 0
    union all select 'other:' || k, null::timestamptz, null::uuid, null::int, null::int, null::timestamptz, amt from others)
  select case when not exists (select 1 from de) then null else jsonb_build_object(
    'counted_at', (select t from de), 'counted_vnd', (select counted from de), 'box_at_count_vnd', (select box_at from de),
    'diff_at_count_vnd', (select case when counted is null then null else counted - box_at end from de),
    'items', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'at', at, 'order_id', order_id, 'seq', seq, 'edit_from', edit_from,
                         'placed_at', placed_at, 'amount_vnd', amount) order by at nulls last, seq) from all_items), '[]'::jsonb),
    'delta_vnd', coalesce((select sum(amount) from all_items), 0)::int,
    'handover_at', (select at from hand),
    -- chưa bàn giao sau khoản đó: khoản có giờ sau lần bàn giao cuối, hoặc mọi khoản khi chưa bàn giao
    'pending_vnd', coalesce((select sum(amount) from all_items, hand where hand.at is null or (all_items.at is not null and all_items.at > hand.at)), 0)::int,
    'unpaid_at_count', (select jsonb_build_object('n', count(*), 'vnd', coalesce(sum(total_vnd), 0)) from s where unpaid_at),
    'unpaid_now', (select jsonb_build_object('n', count(*), 'vnd', coalesce(sum(total_vnd), 0)) from orders
                    where outlet_id = p_outlet and business_date = p_date and status = 'active' and payment_method is null and not is_gift and total_vnd > 0)
  ) end
$$;
revoke all on function public._cash_after_count(uuid, date) from public, anon, authenticated;

-- Cho app
create or replace function public.fn_cash_after_count(p_outlet uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return public._cash_after_count(p_outlet, p_date);
end $$;
revoke all on function public.fn_cash_after_count(uuid, date) from public, anon;
grant execute on function public.fn_cash_after_count(uuid, date) to authenticated;

-- Tổng thay đổi tiền mặt sau khi đếm, chỉ tính các khoản có giờ tới p_until (dùng cho bàn giao)
create or replace function public._cash_after_until(p_outlet uuid, p_date date, p_until timestamptz) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum((x->>'amount_vnd')::int), 0)::int
    from jsonb_array_elements(coalesce(public._cash_after_count(p_outlet, p_date)->'items', '[]'::jsonb)) x
   where x->>'at' is null or (x->>'at')::timestamptz <= p_until
$$;
revoke all on function public._cash_after_until(uuid, date, timestamptz) from public, anon, authenticated;

-- Lệch lúc đếm: đếm được − lẽ ra trong hộp theo số chụp lúc ghi cuối ngày. null khi chưa đếm.
create or replace function public._cash_diff_count(p_outlet uuid, p_date date, p_counted int) returns int
language sql stable security definer set search_path = public as $$
  select case when p_counted is null then null else p_counted - (
    select coalesce(d.cash_open_vnd, 0) + coalesce(d.cash_given_vnd, 0) + coalesce(d.expected_cash_vnd, 0) - coalesce(d.shift_expense_vnd, 0) - coalesce(d.cash_taken_vnd, 0)
      from day_ends d where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active' order by d.created_at desc limit 1) end
$$;
revoke all on function public._cash_diff_count(uuid, date, int) from public, anon, authenticated;

-- Tiền lẽ ra còn trong két lúc một lần bàn giao (sau khi ghi cuối ngày): số đếm + thay đổi sau khi đếm tới lúc đó − các lần giao trước
create or replace function public._handover_avail(p_id uuid) returns int
language sql stable security definer set search_path = public as $$
  select greatest(coalesce(d.cash_counted_vnd, 0) + public._cash_after_until(h.outlet_id, h.business_date, h.created_at)
           - coalesce((select sum(x.declared_vnd) from cash_handovers x
                        where x.outlet_id = h.outlet_id and x.business_date = h.business_date and not x.in_shift and x.id <> h.id
                          and x.created_at < h.created_at and public._cash_handover_state(x.id) <> 'cancelled'), 0), 0)::int
    from cash_handovers h join day_ends d on d.outlet_id = h.outlet_id and d.business_date = h.business_date and d.status = 'active'
   where h.id = p_id
$$;
revoke all on function public._handover_avail(uuid) from public, anon, authenticated;

do $$
declare v_def text; v_new text; f text;
begin
  -- 1. Cần xử lý: két lệch chỉ theo lúc đếm; thêm việc tiền mặt sau khi đếm chưa đếm; bàn giao nhiều hơn két tính cả thay đổi sau khi đếm
  select pg_get_functiondef('public.fn_attention(date)'::regprocedure) into v_def;
  v_new := replace(v_def, 'public._cash_diff_live(d.outlet_id, d.business_date, d.cash_counted_vnd) as diff',
    'coalesce(d.cash_counted_vnd, 0) - coalesce(d.cash_open_vnd, 0) - coalesce(d.cash_given_vnd, 0) + coalesce(d.cash_taken_vnd, 0) + coalesce(d.shift_expense_vnd, 0) - coalesce(d.expected_cash_vnd, 0) as diff');
  if v_new = v_def then raise exception 'không vá được fn_attention (lệch lúc đếm)'; end if;
  v_def := v_new;
  v_new := regexp_replace(v_def, '(    -- 0155: bàn giao nhiều hơn tiền lẽ ra trong két \(Tùng 11/12 10:44\))',
    $n$    -- 0171: tiền mặt đổi sau lúc đếm, chưa có lần bàn giao nào sau đó (Tùng 12/12 20:25)
    select 'tien', 2, m.id, m.name,
           m.name || ': tiền mặt sau khi đếm chưa đếm · ' || case when (y.ac->>'pending_vnd')::int > 0 then '+' else '−' end || public._vnd(abs((y.ac->>'pending_vnd')::int)),
           'Đếm lúc ' || to_char(d.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || ' · kiểm ở lần bàn giao tới hoặc Đếm lại',
           '/bao-cao-ngay?o=' || m.id || '&d=' || d.business_date, d.created_at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      cross join lateral (select public._cash_after_count(m.id, d.business_date) as ac) y
     where d.cash_counted_vnd is not null and abs((y.ac->>'pending_vnd')::int) > public._cash_ignore(m.id)
    union all
\1$n$);
  if v_new = v_def then raise exception 'không vá được fn_attention (thêm việc sau khi đếm)'; end if;
  v_def := v_new;
  v_new := replace(v_def, 'h.box_vnd - h.box_avail_vnd', 'h.box_vnd - public._handover_avail(h.id)');
  v_new := replace(v_new, 'két lẽ ra còn '' || public._vnd(h.box_avail_vnd)', 'két lẽ ra còn '' || public._vnd(public._handover_avail(h.id))');
  v_new := replace(v_new, 'h.box_vnd > h.box_avail_vnd', 'h.box_vnd > public._handover_avail(h.id)');
  if v_new = v_def then raise exception 'không vá được fn_attention (bàn giao)'; end if;
  execute v_new;

  -- 2. Tổng quan chuỗi, Hao hụt, báo cáo nhân viên trong tháng: lệch lúc đếm
  foreach f in array array['fn_chain_overview', 'fn_shrinkage', 'fn_staff_month'] loop
    select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.proname = f and p.pronamespace = 'public'::regnamespace;
    v_new := replace(v_def, 'public._cash_diff_live(', 'public._cash_diff_count(');
    if v_new = v_def then raise exception 'không vá được %', f; end if;
    execute v_new;
  end loop;

  -- 3. Bàn giao sau khi ghi cuối ngày: tiền lẽ ra còn trong két cộng thay đổi sau khi đếm (Tùng 20:25)
  select pg_get_functiondef('public.fn_declare_cash_handover(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, 'v_avail := greatest(coalesce(v_counted, 0) - coalesce(',
    'v_avail := greatest(coalesce(v_counted, 0) + public._cash_after_until(v_outlet, v_date, now()) - coalesce(');
  if v_new = v_def then raise exception 'không vá được fn_declare_cash_handover'; end if;
  execute v_new;
end $$;
