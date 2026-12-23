-- 0206: khoản chi từ két ghi sau khi đếm (việc 24; Tùng 23/12 16:52 duyệt quy tắc, 17:00 cho code; thiết kế SD01–SD14).
-- App lấy giờ GHI làm giờ LẤY TIỀN, nên khoản lấy trước lúc đếm mà ghi sau bị tính hai lần: két vẫn báo thiếu, tiền trong két lại trừ thêm.
-- 1) before_count: true = tiền đã lấy ra trước khi đếm (vào kết quả lúc đếm, không trừ két nữa); false = sau khi đếm; null = như cũ (T6).
-- 2) Khoản chi, chủ giao ghi sau khi đếm có giờ và tên từng khoản, để ghi sau bàn giao không bị tính là trước bàn giao.
-- 3) Đã bù tiền rồi mới nhớ khoản chi: phần bù dư lấy lại từ két (chưa bàn giao) hoặc chủ trả lại bằng tiền mặt của quỹ (đã bàn giao).
-- Cờ org_cash_settings.late_ask_on mặc định tắt: chưa bật thì không hỏi, mọi thứ như cũ.

alter table public.org_cash_settings add column if not exists late_ask_on boolean not null default false;
comment on column public.org_cash_settings.late_ask_on is '0206: hỏi khoản chi từ két ghi sau khi đếm lấy tiền ra trước hay sau khi đếm.';
alter table public.expenses add column if not exists before_count boolean, add column if not exists before_reason text;
alter table public.purchases add column if not exists before_count boolean;
comment on column public.expenses.before_count is '0206: khoản từ két ghi sau khi đếm: true = lấy tiền trước khi đếm, false = sau khi đếm, null = không hỏi (cách cũ).';
comment on column public.expenses.before_reason is '0206: lý do két thừa khi chọn trước khi đếm mà két thành thừa quá mức bỏ qua.';

create table if not exists public.cash_topup_returns (
  id uuid primary key default gen_random_uuid(),
  client_id uuid unique,
  outlet_id uuid not null references public.outlets(id),
  business_date date not null,
  day_end_id uuid not null references public.day_ends(id),
  expense_id uuid references public.expenses(id),
  source text not null check (source in ('till', 'owner')),
  amount_vnd int not null check (amount_vnd > 0),
  created_by uuid default auth.uid() references public.profiles(id),
  created_at timestamptz not null default now()
);
comment on table public.cash_topup_returns is '0206: trả lại phần tiền nhân viên bù dư. till = nhân viên lấy lại từ két; owner = chủ trả bằng tiền mặt của quỹ, két không đổi. Chỉ thêm.';
create index if not exists cash_topup_returns_day on public.cash_topup_returns (outlet_id, business_date);
alter table public.cash_topup_returns enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'cash_topup_returns') then
    create policy cash_topup_returns_read on public.cash_topup_returns for select to authenticated using (public.can_access_outlet(outlet_id));
  end if;
end $$;
revoke insert, update, delete on public.cash_topup_returns from anon, authenticated;

create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0206), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

-- Số của mọi ngày đã ghi, chụp trước khi đổi cách tính; cuối file so lại, lệch một đồng thì dừng cả migration (T6)
create temp table _0206_truoc on commit drop as
  select d.id, d.outlet_id, d.business_date, public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd) as diff, public._cash_bu(d.id) as bu,
         (a.x->>'delta_vnd')::int as delta, (a.x->>'pending_vnd')::int as pending, (a.x->>'diff_at_count_vnd')::int as diff_ac
    from public.day_ends d cross join lateral (select public._cash_after_count(d.outlet_id, d.business_date) as x) a where d.status = 'active';

-- ===== Kết quả lúc đếm =====
/* Khoản chi ghi sau khi đếm mà tiền đã lấy ra trước khi đếm. Theo két đã trả (till_outlet_id). */
create or replace function public._late_expenses(p_day_end uuid) returns setof public.expenses
language sql stable security definer set search_path = public as $$
  select e.* from day_ends d join expenses e on e.spent_on = d.business_date
     and ((e.outlet_id = d.outlet_id and e.till_outlet_id is null) or e.till_outlet_id = d.outlet_id)
   where d.id = p_day_end and e.status = 'active' and e.before_count and e.created_at > d.created_at and public.in_till(e)
$$;
create or replace function public._late_exp(p_day_end uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount_vnd), 0)::int from public._late_expenses(p_day_end)
$$;

create or replace function public._cash_diff_count(p_outlet uuid, p_date date, p_counted int) returns int
language sql stable security definer set search_path = public as $$
  select case when p_counted is null then null else p_counted - (
    select coalesce(d.cash_open_vnd, 0) + coalesce(d.cash_given_vnd, 0) + coalesce(d.expected_cash_vnd, 0) - coalesce(d.shift_expense_vnd, 0) - coalesce(d.cash_taken_vnd, 0)
           + fx.fo + fx.fg - fx.ft - public._late_exp(d.id)
      from day_ends d cross join lateral public._cash_fix_d(d.id) fx
     where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active' order by d.created_at desc limit 1) end
$$;

/* Tính kết quả két của một lần đếm. p_extra: thử thêm một khoản chi trước khi đếm (để xem trước, chưa ghi).
   diff: lệch lúc đếm. excess: phần nhân viên bù dư. returned: đã trả lại. bu: tiền bù thật tính cho lần đếm. net = diff + bu. due: còn phải trả lại.
   hand_bu: phần bù lúc bàn giao tính cho thiếu thêm sau lần đếm (dùng ở báo cáo nhân viên). */
create or replace function public._cash_calc(p_day_end uuid, p_extra int default 0,
  out diff int, out late int, out excess int, out returned int, out bu int, out net int, out due int, out handed_at timestamptz, out hand_bu int)
language plpgsql stable security definer set search_path = public as $$
declare d day_ends; v_t int; v_h int; v_e int; v_r0 int; v_bu0 int;
begin
  select * into d from day_ends where id = p_day_end;
  late := public._late_exp(p_day_end) + p_extra;
  diff := public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd) + p_extra;
  v_t := public._handover_topup(d.outlet_id, d.business_date, true);
  v_h := public._handover_topup(d.outlet_id, d.business_date, false);
  select max(h.created_at), coalesce(sum(greatest(h.expected_vnd - h.counted_vnd - coalesce(h.known_short_vnd, 0), 0)) filter (where h.created_at > d.created_at), 0)::int into handed_at, v_e
    from cash_handovers h where h.outlet_id = d.outlet_id and h.business_date = d.business_date and not h.in_shift
     and public._cash_handover_state(h.id) <> 'cancelled';
  select coalesce(sum(r.amount_vnd), 0)::int into returned from cash_topup_returns r
   where r.outlet_id = d.outlet_id and r.business_date = d.business_date and r.created_at > d.created_at;
  v_bu0 := d.cash_topup_vnd + least(v_h, greatest(-(coalesce(diff, 0) + d.cash_topup_vnd), 0));
  v_r0 := greatest(coalesce(diff, 0) + v_bu0, 0);
  excess := greatest(least(late, v_t + d.cash_topup_vnd + v_h, coalesce(diff, 0) + d.cash_topup_vnd + v_h - v_e), 0);
  bu := v_bu0 - least(v_r0, excess) - greatest(returned - excess, 0);
  net := diff + bu;
  due := greatest(excess - returned, 0);
  hand_bu := greatest(v_h - (v_bu0 - d.cash_topup_vnd) - (excess - least(v_r0, excess)), 0);
end $$;

create or replace function public._cash_bu(p_day_end uuid) returns int
language sql stable security definer set search_path = public as $$ select (public._cash_calc(p_day_end)).bu $$;

/* "Trước khi ghi bù thiếu 60.300 · Loan ghi bù Dây gai buộc card 60.000 đ" */
create or replace function public._late_text(p_day_end uuid) returns text
language sql stable security definer set search_path = public as $$
  select 'Trước khi ghi bù ' || case when x.v < 0 then 'thiếu ' || public._vnd(-x.v) when x.v > 0 then 'thừa ' || public._vnd(x.v) else 'khớp' end
         || ' · ' || (select string_agg(public._person_label(e.created_by) || ' ghi bù ' || coalesce(e.item_name, 'khoản chi') || ' ' || public._vnd(e.amount_vnd)
                         || coalesce(' (lý do két thừa: ' || e.before_reason || ')', ''), ', ' order by e.created_at) from public._late_expenses(p_day_end) e)
    from (select (c.diff - c.late)::int as v, c.late from public._cash_calc(p_day_end) c) x where x.late > 0
$$;

-- Số lúc đếm trả về app: thêm phần khoản chi ghi bù
select pg_temp.patch('_cash_fix',
  '''cash_open_vnd'', (select fo from f),', '''shift_expense_vnd'', (select public._late_exp(d.id) from d),
    ''late'', coalesce((select jsonb_agg(jsonb_build_object(''id'', x.id, ''name'', coalesce(x.item_name, ''Khoản chi''), ''vnd'', x.amount_vnd, ''at'', x.created_at,
                ''by'', public._person_label(x.created_by), ''reason'', x.before_reason) order by x.created_at) from d, lateral public._late_expenses(d.id) x), ''[]''::jsonb),
    ''bu_vnd'', (select c.bu from d, lateral public._cash_calc(d.id) c), ''excess_vnd'', (select c.excess from d, lateral public._cash_calc(d.id) c), ''due_vnd'', (select c.due from d, lateral public._cash_calc(d.id) c),
    ''returns'', coalesce((select jsonb_agg(jsonb_build_object(''source'', r.source, ''vnd'', r.amount_vnd, ''at'', r.created_at, ''by'', public._person_label(r.created_by)) order by r.created_at)
                from cash_topup_returns r, d where r.outlet_id = d.outlet_id and r.business_date = d.business_date and r.created_at > d.created_at), ''[]''::jsonb),
    ''cash_open_vnd'', (select fo from f),');

-- ===== Sau khi đếm: từng khoản chi, từng lần chủ giao có giờ =====
select pg_temp.patch('_cash_after_count',
  'select d.created_at as t,', 'select d.id, d.created_at as t, d.created_at >= timestamptz ''2026-12-23 13:00+07'' as fresh,',
  '- coalesce(d.shift_expense_vnd, 0) - coalesce(d.cash_taken_vnd, 0) + fx.fo + fx.fg - fx.ft as box_at,',
  '- coalesce(d.shift_expense_vnd, 0) - coalesce(d.cash_taken_vnd, 0) + fx.fo + fx.fg - fx.ft - public._late_exp(d.id) as box_at,',
  'as cash_given_vnd, d.shift_expense_vnd,', 'as cash_given_vnd, coalesce(d.shift_expense_vnd, 0) + public._late_exp(d.id) as shift_expense_vnd,',
  '  live as (select public._cash_live(p_outlet, p_date) as l),',
  E'  -- Khoản chi từ két ghi sau khi đếm, và khoản có lúc đếm mà sau đó sửa, hủy (0206).
  -- fresh: lần đếm trước 23/12 13:00 giữ cách cũ (T6), vì số chụp ngày cũ từng được tính bù nên có thể đã gồm khoản ghi sau khi đếm
  ex as (
    select e.*, r.created_at as gone_at from de join expenses e on e.spent_on = p_date
      and ((e.outlet_id = p_outlet and e.till_outlet_id is null) or e.till_outlet_id = p_outlet) and e.status <> ''reversal'' and public.in_till(e)
      left join lateral (select r.created_at from expenses r where r.reversal_of = e.id and r.status = ''reversal'' order by r.created_at limit 1) r on true),
  timed as (
    select ''expense'' as kind, ex.created_at as at, coalesce(ex.item_name, ''Khoản chi'') as name, -ex.amount_vnd as amount, ''shift_expense_vnd'' as k
      from ex, de where ex.status = ''active'' and ex.created_at > de.t and (ex.before_count = false or (ex.before_count is null and de.fresh))
    union all
    select ''expense_off'', ex.gone_at, coalesce(ex.item_name, ''Khoản chi''), ex.amount_vnd, ''shift_expense_vnd''
      from ex, de where de.fresh and ex.status = ''reversed'' and ex.created_at <= de.t and ex.gone_at > de.t
       and not exists (select 1 from ex m where m.moved_from_id = ex.id)
    union all
    select ''other:cash_given_vnd'', g.created_at, null, s.effective_vnd, ''cash_given_vnd''
      from cash_gives g, de, lateral public._cash_give_state(g.id) s
     where de.fresh and g.outlet_id = p_outlet and g.business_date = p_date and g.created_at > de.t and s.effective_vnd <> 0
    union all
    select ''topup_back'', r.created_at, public._person_label(r.created_by), -r.amount_vnd, null
      from cash_topup_returns r, de where r.outlet_id = p_outlet and r.business_date = p_date and r.source = ''till'' and r.created_at > de.t),
  live as (select public._cash_live(p_outlet, p_date) as l),',
  '    select k, amt from de, live, lateral (values', '    select v.k, amt from de, live, lateral (values',
  '(live.l->>''cash_given_vnd'')::int - coalesce(de.cash_given_vnd, 0))', '(live.l->>''cash_given_vnd'')::int - coalesce(de.cash_given_vnd, 0) - coalesce((select sum(amount) from timed where timed.k = ''cash_given_vnd''), 0))',
  '-((live.l->>''shift_expense_vnd'')::int - coalesce(de.shift_expense_vnd, 0)))', '-((live.l->>''shift_expense_vnd'')::int - coalesce(de.shift_expense_vnd, 0)) - coalesce((select sum(amount) from timed where timed.k = ''shift_expense_vnd''), 0))',
  'select kind, at, order_id, seq, edit_from, placed_at, amount from items where amount <> 0', 'select kind, at, order_id, seq, edit_from, placed_at, amount, null::text as name from items where amount <> 0
    union all select kind, at, null, null, null, null, amount, name from timed',
  'null::timestamptz, amt from others)', 'null::timestamptz, amt, null from others)',
  '''placed_at'', placed_at, ''amount_vnd'', amount)', '''placed_at'', placed_at, ''amount_vnd'', amount, ''name'', name)',
  '''delta_vnd'',', '''bu_vnd'', (select c.bu from de, lateral public._cash_calc(de.id) c), ''due_vnd'', (select c.due from de, lateral public._cash_calc(de.id) c),
    ''delta_vnd'',');

-- Phần thiếu đã biết lúc bàn giao: theo tiền bù thật (đã trừ phần trả lại)
select pg_temp.patch('fn_declare_cash_handover',
  'v_known := greatest(-(v_diff + (select cash_topup_vnd from day_ends where id = v_end) + public._handover_topup(v_outlet, v_date, false)), 0);',
  'v_known := greatest(-(v_diff + public._cash_bu(v_end)), 0);');

-- ===== Câu trả lời khi ghi =====
/* Lần đếm két đang có của một két trong một ngày; không có thì không hỏi */
create or replace function public._count_of(p_till uuid, p_date date) returns public.day_ends
language sql stable security definer set search_path = public as $$
  select d.* from day_ends d where d.outlet_id = p_till and d.business_date = p_date and d.status = 'active' and d.cash_counted_vnd is not null
   order by d.created_at desc limit 1
$$;
create or replace function public._late_ask_on(p_outlet uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.late_ask_on from outlets o join org_cash_settings s on s.org_id = o.org_id where o.id = p_outlet), false)
$$;
/* before_keep: giữ đúng câu trả lời đang có (sửa khoản cũ, phiếu nhập đi kèm khoản chi), không hỏi */
create or replace function public._before_pick(p_till uuid, p_date date, p_src text, p jsonb) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare d day_ends;
begin
  if coalesce(p_src, '') <> 'till' then return null; end if;
  if coalesce((p->>'before_keep')::boolean, false) then return nullif(p->>'before_count', '')::boolean; end if;
  if not public._late_ask_on(p_till) then return null; end if;
  d := public._count_of(p_till, p_date);
  if d.id is null then return null; end if;
  if nullif(p->>'before_count', '') is null then
    raise exception 'Két % đã đếm lúc %. Chọn lấy tiền ra trước hay sau khi đếm két rồi lưu lại. Nếu app chưa hiện câu hỏi này thì đóng app rồi mở lại.',
      to_char(p_date, 'DD/MM'), to_char(d.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') using errcode = 'P0001';
  end if;
  return (p->>'before_count')::boolean;
end $$;

/* Sau khi ghi khoản "trước khi đếm": két thành thừa thì phải có lý do, bù dư thì lấy lại từ két hoặc báo chủ trả, báo chủ */
create or replace function public._before_done(p_till uuid, p_date date, p_expenses uuid[], p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d day_ends; c record; v_amt int; v_names text; v_reason text := nullif(btrim(coalesce(p_reason, '')), ''); v_name text; v_who text; v_back int := 0; v_ign int;
begin
  d := public._count_of(p_till, p_date);
  if d.id is null then return null; end if;
  select coalesce(sum(e.amount_vnd), 0)::int, string_agg(coalesce(e.item_name, 'Khoản chi') || ' ' || public._vnd(e.amount_vnd), ', ' order by e.created_at, e.id)
    into v_amt, v_names from expenses e where e.id = any(p_expenses) and e.before_count and e.status = 'active';
  if v_amt = 0 then return null; end if;
  v_ign := public._cash_ignore(p_till);
  select * into c from public._cash_calc(d.id);
  if c.net > v_ign then
    if v_reason is null then
      raise exception 'Két % thành thừa %. Chọn Sau khi đếm, hoặc chọn lý do két thừa rồi lưu lại.', to_char(p_date, 'DD/MM'), public._vnd(c.net) using errcode = 'P0001';
    end if;
    update expenses set before_reason = left(v_reason, 200) where id = any(p_expenses) and before_count;
  end if;
  if c.due > 0 and c.handed_at is null and d.cash_topup_vnd - c.returned >= c.due then
    -- Chưa bàn giao: tiền bù còn trong két, nhân viên lấy lại ngay. Tiền bù đã đưa chủ (bàn giao, giao giữa ca) thì chủ trả
    v_back := c.due;
    insert into cash_topup_returns (outlet_id, business_date, day_end_id, expense_id, source, amount_vnd, created_at)
    values (p_till, p_date, d.id, p_expenses[1], 'till', v_back, now()); -- cùng giờ với khoản chi
    select * into c from public._cash_calc(d.id);
  end if;
  if not public.can_manage_outlet(p_till) then
    select name into v_name from outlets where id = p_till;
    v_who := public._person_label(auth.uid());
    if c.due > 0 then
      perform public._notify(p_till, 'cash_handover', 'warn', v_name || ': cần trả lại ' || v_who || ' ' || public._vnd(c.due),
        v_who || ' đã bù tiền thiếu, sau đó mới nhớ khoản chi (' || v_names || '). Tiền bù đã giao cho chủ.',
        '/tien-mat/tra-bu?o=' || p_till || '&d=' || p_date, 'topup_due:' || p_expenses[1], 'managers');
    else
      perform public._notify(p_till, 'cash_handover', case when abs(c.net) > v_ign then 'warn' else 'ok' end,
        v_name || ': két ' || to_char(p_date, 'DD/MM') || case when c.net > 0 then ' thành thừa ' || public._vnd(c.net) when c.net < 0 then ' còn thiếu ' || public._vnd(-c.net) else ' đã khớp' end,
        v_who || ' ghi bù khoản chi trước khi đếm két: ' || v_names || '. ' || split_part(public._late_text(d.id), ' · ', 1) || '.'
          || case when v_back > 0 then ' Đã lấy lại ' || public._vnd(v_back) || ' bù dư từ két.' else '' end
          || case when c.net > v_ign then ' Lý do: ' || v_reason || '.' else '' end,
        '/bao-cao-ngay?o=' || p_till || '&d=' || p_date, 'late_expense:' || p_expenses[1], 'managers');
    end if;
  end if;
  return jsonb_build_object('diff_vnd', c.diff, 'net_vnd', c.net, 'due_vnd', c.due, 'back_vnd', v_back);
end $$;

select pg_temp.patch('fn_post_expense_v2',
  'v_src text; v_f record;', 'v_src text; v_f record; v_before boolean; v_late jsonb;',
  'v_f := public._fund_fields(v_outlet, v_src, p, v_date);', 'v_f := public._fund_fields(v_outlet, v_src, p, v_date);
  v_before := public._before_pick(coalesce(v_f.till, v_outlet), v_date, v_src, p);',
  '''fund_keep'', true,', '''fund_keep'', true, ''before_keep'', true, ''before_count'', v_before,',
  'fund_place, fund_skip, till_outlet_id)', 'fund_place, fund_skip, till_outlet_id, before_count)',
  'v_src, v_f.place, v_f.skip, v_f.till)', 'v_src, v_f.place, v_f.skip, v_f.till, v_before)',
  'returning id into v_id;', 'returning id into v_id;
  if v_before then v_late := public._before_done(coalesce(v_f.till, v_outlet), v_date, array[v_id], p->>''before_reason''); end if;',
  '''cash_source'', v_src);', '''cash_source'', v_src, ''late'', v_late);');

select pg_temp.patch('fn_post_purchase',
  'v_src text; v_f record;', 'v_src text; v_f record; v_before boolean; v_late jsonb; v_exps uuid[];',
  'insert into purchases (', 'v_before := public._before_pick(coalesce(v_f.till, v_outlet), v_date, case when coalesce(v_total, 0) > 0 then v_src end, p);
  insert into purchases (',
  'receipt_url, cash_source, fund_place, fund_skip, till_outlet_id)', 'receipt_url, cash_source, fund_place, fund_skip, till_outlet_id, before_count)',
  'p->>''receipt_url'', v_src, v_f.place, v_f.skip, v_f.till)', 'p->>''receipt_url'', v_src, v_f.place, v_f.skip, v_f.till, v_before)',
  'qty, created_by, cash_source, fund_place, fund_skip, till_outlet_id)', 'qty, created_by, cash_source, fund_place, fund_skip, till_outlet_id, before_count)',
  'auth.uid(), v_src, v_f.place, v_f.skip, v_f.till', 'auth.uid(), v_src, v_f.place, v_f.skip, v_f.till, v_before',
  'return jsonb_build_object(''id'', v_id, ''lines'', v_n, ''cash_source'', v_src);', 'if v_before and not v_skip then
    select array_agg(id order by created_at, id) into v_exps from expenses where purchase_id = v_id and status = ''active'';
    v_late := public._before_done(coalesce(v_f.till, v_outlet), v_date, v_exps, p->>''before_reason'');
  end if;
  return jsonb_build_object(''id'', v_id, ''lines'', v_n, ''cash_source'', v_src, ''late'', v_late);');

/* Sửa khoản đang trừ cùng két, cùng ngày: đã hỏi rồi thì giữ (hoặc đổi) câu trả lời; khoản có từ trước lúc đếm thì giữ quy tắc 13/12 (S8), không hỏi.
   Đổi ngày, đổi két, đổi nguồn sang két: tính như khoản ghi mới, bỏ câu trả lời cũ. */
create or replace function public._before_edit(p jsonb, p_was_till boolean, p_till uuid, p_date date, p_before boolean, p_at timestamptz, p_new_till uuid, p_new_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d day_ends;
begin
  if not p_was_till or p_till is distinct from p_new_till or p_date is distinct from p_new_date then return p - 'before_keep'; end if;
  d := public._count_of(p_till, p_date);
  if p_before is null or d.id is null or p_at <= d.created_at then return (p - 'before_count') || '{"before_keep": true}'; end if;
  return p || jsonb_build_object('before_keep', true, 'before_count', coalesce(nullif(p->>'before_count', '')::boolean, p_before));
end $$;

select pg_temp.patch('fn_edit_expense',
  'v_r := public.fn_reverse_expense(p_id,', 'p := public._before_edit(p, public.in_till(v), coalesce(v.till_outlet_id, v.outlet_id), v.spent_on, v.before_count, v.created_at,
         coalesce(nullif(p->>''till_outlet_id'', '''')::uuid, v.outlet_id), coalesce(nullif(p->>''spent_on'', '''')::date, public.vn_today()));
  if v.before_reason is not null and nullif(p->>''before_reason'', '''') is null then p := p || jsonb_build_object(''before_reason'', v.before_reason); end if;
  v_r := public.fn_reverse_expense(p_id,');

select pg_temp.patch('fn_edit_purchase',
  'v_rev := public.fn_reverse_purchase(p_id,', 'select * into v_any from expenses where purchase_id = p_id and status = ''active'' order by created_at limit 1;
  p := public._before_edit(p, v_any.id is not null and public.in_till(v_any), coalesce(v_any.till_outlet_id, v.outlet_id), v.business_date, v_any.before_count, v_any.created_at,
         coalesce(nullif(p->>''till_outlet_id'', '''')::uuid, v.outlet_id), coalesce(nullif(p->>''business_date'', '''')::date, public.vn_today()));
  if v_any.before_reason is not null and nullif(p->>''before_reason'', '''') is null then p := p || jsonb_build_object(''before_reason'', v_any.before_reason); end if;
  v_rev := public.fn_reverse_purchase(p_id,',
  'moved_at, till_outlet_id, fund_place, fund_skip)', 'moved_at, till_outlet_id, fund_place, fund_skip, before_count)',
  '(select fund_skip from purchases where id = v_new_id);', '(select fund_skip from purchases where id = v_new_id), (select before_count from purchases where id = v_new_id);
    if (select before_count from purchases where id = v_new_id) then
      perform public._before_done(coalesce(e.till_outlet_id, e.outlet_id), e.spent_on, array[e.id], p->>''before_reason'') from expenses e where e.purchase_id = v_new_id and e.status = ''active'';
    end if;');

-- Chuyển khoản chi sang cơ sở khác: giữ câu trả lời
select pg_temp.patch('fn_move_expense',
  '''fund_keep'', true,', '''fund_keep'', true, ''before_keep'', true, ''before_count'', case when v_till = v_cur then v.before_count end,',
  'fund_place, fund_skip, fund_at)', 'fund_place, fund_skip, fund_at, before_count, before_reason)',
  'v.fund_skip, v.fund_at)', 'v.fund_skip, v.fund_at, case when v_till = v_cur then v.before_count end, case when v_till = v_cur then v.before_reason end)');

/* Màn ghi chi hỏi máy chủ: có phải hỏi không, chọn Trước hay Sau thì két ra sao. p_replaces: khoản chi hoặc phiếu nhập đang sửa. */
create or replace function public.fn_before_count_info(p_outlet uuid, p_date date, p_amount int, p_replaces uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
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
  select coalesce(sum(h.declared_vnd - h.topup_vnd), 0)::int into v_give from cash_handovers h where h.outlet_id = p_outlet and h.business_date = p_date and not h.in_shift
     and h.created_at > d.created_at and public._cash_handover_state(h.id) <> 'cancelled';
  v_box := d.cash_counted_vnd + d.cash_topup_vnd + (v_ac->>'delta_vnd')::int - v_give + v_old_a;
  return jsonb_build_object('counted_at', d.created_at, 'outlet', (select name from outlets where id = p_outlet), 'ignore_vnd', public._cash_ignore(p_outlet),
    'diff_vnd', c0.diff, 'topup_vnd', d.cash_topup_vnd + public._handover_topup(p_outlet, p_date), 'net_vnd', c0.net,
    'after_diff_vnd', c1.diff, 'after_net_vnd', c1.net, 'excess_vnd', greatest(c1.due - c0.due, 0),
    'from_owner', c1.handed_at is not null or d.cash_topup_vnd - c1.returned < c1.due, 'handover_at', c1.handed_at, 'box_vnd', v_box,
    'answer', case when e.before_count is not null then e.before_count end, 'reason', e.before_reason);
end $$;

-- ===== Chủ trả lại tiền bù dư =====
create or replace function public.fn_topup_due(p_outlet uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d day_ends; c record;
begin
  if auth.uid() is null or not public.can_manage_outlet(p_outlet) then raise exception 'Chỉ chủ cơ sở xem được tiền phải trả lại' using errcode = '42501'; end if;
  d := public._count_of(p_outlet, p_date);
  if d.id is null then return null; end if;
  select * into c from public._cash_calc(d.id);
  return jsonb_build_object('outlet', (select name from outlets where id = p_outlet), 'counted_at', d.created_at, 'due_vnd', c.due, 'excess_vnd', c.excess,
    'diff_vnd', c.diff, 'was_diff_vnd', c.diff - c.late, 'fund_on', public._fund_kitchen(p_outlet) is not null,
    'topups', coalesce((select jsonb_agg(t.x order by t.at) from (
        select d.created_at as at, jsonb_build_object('at', d.created_at, 'by', public._person_label(d.created_by), 'vnd', d.cash_topup_vnd, 'where', 'count') as x where d.cash_topup_vnd > 0
        union all select h.created_at, jsonb_build_object('at', h.created_at, 'by', public._person_label(h.created_by), 'vnd', h.topup_vnd, 'where', 'handover') from cash_handovers h
          where h.outlet_id = p_outlet and h.business_date = p_date and h.topup_vnd > 0 and public._cash_handover_state(h.id) <> 'cancelled') t), '[]'::jsonb),
    'handover_at', c.handed_at,
    'expenses', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', coalesce(e.item_name, 'Khoản chi'), 'vnd', e.amount_vnd, 'at', e.created_at, 'by', public._person_label(e.created_by)) order by e.created_at)
                   from public._late_expenses(d.id) e), '[]'::jsonb),
    'returns', coalesce((select jsonb_agg(jsonb_build_object('at', r.created_at, 'by', public._person_label(r.created_by), 'vnd', r.amount_vnd, 'source', r.source) order by r.created_at)
                   from cash_topup_returns r where r.outlet_id = p_outlet and r.business_date = p_date and r.created_at > d.created_at), '[]'::jsonb));
end $$;

create or replace function public.fn_return_topup(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_date date := (p->>'business_date')::date; v_client uuid := nullif(p->>'client_id', '')::uuid;
        v_vnd int := (p->>'amount_vnd')::int; d day_ends; c record; v_id uuid;
begin
  if auth.uid() is null or not public.can_manage_outlet(v_outlet) then raise exception 'Chỉ chủ cơ sở ghi được việc trả lại tiền bù dư' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from cash_topup_returns where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  d := public._count_of(v_outlet, v_date);
  if d.id is null then raise exception 'Ngày này không còn lần đếm két nào nên không có tiền phải trả lại.' using errcode = 'P0001'; end if;
  perform 1 from day_ends where id = d.id for update;
  select * into c from public._cash_calc(d.id);
  if c.due <= 0 then raise exception 'Không còn tiền phải trả lại. Có thể đã trả rồi, hoặc khoản chi đã sửa, hủy.' using errcode = 'P0001'; end if;
  if v_vnd is distinct from c.due then raise exception 'Số phải trả lại vừa đổi thành %. Tải lại màn này rồi bấm lại.', public._vnd(c.due) using errcode = 'P0001'; end if;
  insert into cash_topup_returns (client_id, outlet_id, business_date, day_end_id, expense_id, source, amount_vnd)
  values (v_client, v_outlet, v_date, d.id, (select e.id from public._late_expenses(d.id) e order by e.created_at desc limit 1), 'owner', c.due) returning id into v_id;
  return jsonb_build_object('id', v_id, 'amount_vnd', c.due);
end $$;

-- Quỹ chủ cơ sở: chủ trả lại thì tiền mặt của quỹ giảm (Tùng duyệt 23/12 17:00)
select pg_temp.patch('_fund_items',
  '    select m.created_at, m.kind, m.id, null,', '    select r.created_at, ''topup_back'', r.id, r.outlet_id, -r.amount_vnd, 0, null, r.business_date, false, r.created_by, r.amount_vnd, null
      from cash_topup_returns r join o on o.id = r.outlet_id where r.source = ''owner''
    union all
    select m.created_at, m.kind, m.id, null,');

select pg_temp.patch('fn_fund', 'in (''handover'', ''transfer'', ''give'') then i.outlet_id', 'in (''handover'', ''transfer'', ''give'', ''topup_back'') then i.outlet_id');

-- ===== Cần xử lý, báo cáo nhân viên =====
select pg_temp.patch('fn_attention',
  'end || case when public._cash_bu(d.id) > 0 then ''Nhân viên đã bù ''', 'end || coalesce(public._late_text(d.id) || '' · '', '''') || case when public._cash_bu(d.id) > 0 then ''Nhân viên đã bù ''',
  '- coalesce(d.expected_cash_vnd, 0) as d0,', '- coalesce(d.expected_cash_vnd, 0) + public._late_exp(d.id) as d0,',
  '    -- 0205: lúc bàn giao thiếu thêm so với lúc kiểm tiền, chưa bù (Tùng 23/12 14:11)',
  '    -- 0206: nhân viên bù dư, tiền đã giao cho chủ
    select ''tien'', 3, m.id, m.name, m.name || '': cần trả lại nhân viên '' || public._vnd(c.due) || '' tiền bù dư'', public._late_text(d.id),
           case when public.can_manage_outlet(m.id) then ''/tien-mat/tra-bu?o='' else ''/bao-cao-ngay?o='' end || m.id || ''&d='' || d.business_date, d.created_at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date between v_date - 7 and v_date and d.status = ''active'' cross join lateral public._cash_calc(d.id) c
     where c.due > 0 and d.cash_counted_vnd is not null
    union all
    -- 0205: lúc bàn giao thiếu thêm so với lúc kiểm tiền, chưa bù (Tùng 23/12 14:11)');

select pg_temp.patch('fn_staff_month',
  '- (public._handover_topup(de.outlet_id, de.business_date) - (public._cash_bu(de.id) - de.cash_topup_vnd)) as diff', '- public._handover_topup(de.outlet_id, de.business_date, true) - (public._cash_calc(de.id)).hand_bu as diff',
  'sum(cash_topup_vnd + public._handover_topup(outlet_id, business_date)) from de)', 'sum(cash_topup_vnd + public._handover_topup(outlet_id, business_date) - (select greatest(c.excess, c.returned) from public._cash_calc(de.id) c)) from de)');

do $$ declare f text; begin
  foreach f in array array['_late_expenses(uuid)', '_late_exp(uuid)', '_cash_calc(uuid, int)', '_late_text(uuid)', '_count_of(uuid, date)', '_late_ask_on(uuid)', '_before_pick(uuid, date, text, jsonb)',
      '_before_done(uuid, date, uuid[], text)', '_before_edit(jsonb, boolean, uuid, date, boolean, timestamptz, uuid, date)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['fn_before_count_info(uuid, date, int, uuid)', 'fn_topup_due(uuid, date)', 'fn_return_topup(jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

do $$ declare r record; begin
  for r in select t.* from _0206_truoc t cross join lateral (select public._cash_after_count(t.outlet_id, t.business_date) as x) a
            where (t.diff, t.bu, t.delta, t.pending, t.diff_ac) is distinct from
                  (public._cash_diff_count(t.outlet_id, t.business_date, (select cash_counted_vnd from public.day_ends where id = t.id)), public._cash_bu(t.id),
                   (a.x->>'delta_vnd')::int, (a.x->>'pending_vnd')::int, (a.x->>'diff_at_count_vnd')::int) loop
    raise exception '0206: số két ngày cũ bị đổi: %', to_jsonb(r);
  end loop;
end $$;
