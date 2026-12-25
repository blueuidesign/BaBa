-- 0222 · Sửa báo cáo cuối ngày thì giữ giờ đếm cũ (Tùng 25/12/2026 10:12, 10:14, duyệt SB01–SB06 lúc 10:25).
-- Trước đây sửa = hủy bản cũ rồi ghi bản mới với giờ hiện tại, nên số đếm cũ bị đem so với sổ lúc sửa: ra lệch giả.
-- Từ nay:
--  · Tiền: "Sửa số đã ghi" so với lẽ ra trong hộp của lúc đếm cũ. "Đếm lại tiền" (p.recount) mới tính theo lúc này.
--  · Lần bàn giao đầu tiên sau lúc đếm: phần thừa, thiếu tính lại theo số đếm đã sửa.
--  · Kho: số cân so với sổ của lúc ghi cũ (day_ends.stock_at); việc xảy ra sau đó tính riêng.
--  · Phiếu nhập, phiếu hủy, số cân lại của phiếu giao có TRƯỚC một lần kiểm mà sửa, hoàn tác, chốt sau lần kiểm:
--    sổ giữ số đã kiểm, chỉ sửa phần lệch của lần kiểm đó (giống đơn bán từ 0196, 0219).
--  · Người ghi, giờ ghi giữ nguyên; ai sửa, lúc nào nằm ở edited_by, edited_at.
alter table public.day_ends add column if not exists stock_at timestamptz, add column if not exists edited_by uuid, add column if not exists edited_at timestamptz;
comment on column public.day_ends.stock_at is '0222: lúc sổ kho được chỉnh theo số cân của báo cáo này; null = created_at. Giữ nguyên qua các lần sửa.';
comment on column public.day_ends.edited_by is '0222: người sửa gần nhất; created_by là người ghi báo cáo.';
alter table public.purchases add column if not exists doc_at timestamptz;
comment on column public.purchases.doc_at is '0222: lúc hàng thật sự vào kho, khi phiếu là bản sửa hoặc bản chuyển của phiếu cũ; null = created_at.';

-- Phiếu nhập ghi lại từ phiếu cũ (sửa, chuyển cơ sở) giữ giờ của phiếu cũ
create or replace function public.trg_purchase_doc_at() returns trigger
language plpgsql security definer set search_path = public as $f$
declare v timestamptz := nullif(current_setting('baba.doc_at', true), '')::timestamptz;
begin
  -- đổi sang ngày muộn hơn thì hàng vào từ đầu ngày đó
  if v is not null and new.status = 'posted' then new.doc_at := greatest(v, new.business_date::timestamp at time zone 'Asia/Ho_Chi_Minh'); end if;
  return new;
end $f$;
drop trigger if exists purchase_doc_at on public.purchases;
create trigger purchase_doc_at before insert on public.purchases for each row execute function public.trg_purchase_doc_at();
create or replace function public._purchase_doc_at(p_id uuid) returns timestamptz
language sql stable security definer set search_path = public as $f$
  select coalesce(o.doc_at, o.created_at) from purchases p join purchases o on o.id = coalesce(p.reversal_of, p.id) where p.id = p_id
$f$;

-- Lúc việc xảy ra của một dòng sổ kho (khác lúc ghi dòng đó)
create or replace function public._doc_at(sm stock_movements) returns timestamptz
language sql stable security definer set search_path = public as $f$
  select coalesce(case
    when sm.ref_table = 'purchases' then public._purchase_doc_at(sm.ref_id)
    when sm.ref_table = 'waste_records' then (select w.created_at from waste_records w where w.id = sm.ref_id)
    when sm.ref_table = 'stock_transfers' and sm.reason = 'transfer_adjust' then
      (select min(e.created_at) from stock_transfer_events e where e.transfer_id = sm.ref_id and e.kind in ('reweighed', 'received')) end, sm.created_at)
$f$;

-- Đang sửa báo cáo: dòng sổ nào không thuộc về lúc cân cũ thì bỏ ra khỏi "lẽ ra còn"
create or replace function public._keep_skip(sm stock_movements) returns boolean
language plpgsql stable security definer set search_path = public as $f$
declare v_old uuid := nullif(current_setting('baba.edit_keep', true), '')::uuid; v_new uuid := nullif(current_setting('baba.edit_new', true), '')::uuid; o day_ends;
begin
  if v_old is null or sm.ref_table = 'orders' then return false; end if; -- đơn bán đã xét theo giờ bán (0196)
  select * into o from day_ends where id = v_old;
  if sm.ref_table = 'day_ends' and sm.ref_id = v_old then return true; end if;
  if v_new is not null and sm.ref_table = 'day_ends' and sm.ref_id = v_new then return false; end if;
  -- bản đã sửa hoặc hoàn tác từ trước: dòng của nó và dòng đảo bù nhau nhưng ghi khác giờ, nên bỏ cả hai
  if exists (select 1 from day_ends d where d.status <> 'active' and d.id <> v_old
              and d.id = case sm.ref_table when 'day_ends' then sm.ref_id when 'waste_records' then (select w.day_end_id from waste_records w where w.id = sm.ref_id) end) then return true; end if;
  if sm.ref_table = 'waste_records' then
    -- hàng hỏng của chính báo cáo: bản cũ và dòng đảo bỏ ra; lúc mới xem đối chiếu thì _weigh_pending_damage đã tính
    if exists (select 1 from waste_records w where w.id = sm.ref_id and w.day_end_id = v_old) then return v_new is not null; end if;
    if v_new is not null and exists (select 1 from waste_records w where w.id = sm.ref_id and w.day_end_id = v_new) then return false; end if;
  end if;
  return public._doc_at(sm) > coalesce(o.stock_at, o.created_at);
end $f$;

-- Lần kiểm đầu tiên sau lúc p_at của một mặt hàng: ghi cuối ngày có cân, kiểm kho, hoặc kiểm lúc nấu nước đường
create or replace function public._next_check(p_outlet uuid, p_item uuid, p_at timestamptz, p_skip uuid default null, out kind text, out id uuid, out at timestamptz, out day date, out raw_id uuid, out factor numeric)
language plpgsql stable security definer set search_path = public as $f$
declare v_cup uuid;
begin
  select i.cup_of into v_cup from ingredients i where i.id = p_item;
  select mp.raw_id, mp.factor into raw_id, factor from outlets o cross join lateral public._weigh_map(o.org_id) mp where o.id = p_outlet and mp.item_id = p_item;
  select x.kind, x.id, x.at, x.day into kind, id, at, day from (
    select 'weigh'::text as kind, d.id, coalesce(d.stock_at, d.created_at) as at, d.business_date as day from day_ends d
     where d.outlet_id = p_outlet and d.status = 'active' and d.id is distinct from p_skip and coalesce(d.stock_at, d.created_at) >= p_at
       and case when v_cup is not null then exists (select 1 from day_end_cups c where c.day_end_id = d.id and c.product_id = v_cup)
                else exists (select 1 from day_end_weighs w where w.day_end_id = d.id and w.ingredient_id = _next_check.raw_id and not w.estimated) end
    union all
    select 'count', c.id, c.counted_at, c.business_date from stock_counts c
     where c.outlet_id = p_outlet and c.counted_at > p_at
       and exists (select 1 from stock_count_lines l where l.stock_count_id = c.id and (l.ingredient_id = p_item or (c.guided and l.ingredient_id = _next_check.raw_id)))
    union all
    select 'syrup', y.batch_id, y.finished_at, y.business_date from syrup_cooks y
     where y.outlet_id = p_outlet and y.status = 'done' and y.finished_at > p_at
       and exists (select 1 from syrup_cook_checks k where k.cook_id = y.id and k.ingredient_id = p_item)) x
   order by x.at limit 1;
end $f$;

-- Một thay đổi thuộc về lúc p_at, ghi sau lần kiểm: lần kiểm đầu tiên sau p_at đã đưa sổ về số thật, nên sổ giữ nguyên, chỉ sửa phần lệch
create or replace function public._absorb_next(s stock_movements, p_at timestamptz, p_skip uuid default null) returns boolean
language plpgsql security definer set search_path = public as $f$
declare ev record; q numeric;
begin
  if s.qty_delta = 0 or p_at is null then return false; end if;
  select * into ev from public._next_check(s.outlet_id, s.ingredient_id, p_at, p_skip);
  if ev.id is null then return false; end if;
  if ev.kind = 'weigh' then return public._sale_absorb(s, ev.id, ev.day); end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  values (s.outlet_id, s.ingredient_id, -s.qty_delta, 'count_adjust', case ev.kind when 'count' then 'stock_counts' else 'production_batches' end, ev.id, ev.day);
  if ev.kind = 'count' then
    update stock_count_lines set qty_book = qty_book + s.qty_delta where stock_count_id = ev.id and ingredient_id = s.ingredient_id;
  else
    q := round(s.qty_delta, 1);
    update syrup_cook_checks k set expected_qty = k.expected_qty + q, diff_qty = k.diff_qty - q, used_qty = greatest(k.used_qty - q, 0),
           over = not k.baseline and not k.no_stock and abs(k.diff_qty - q) > k.limit_qty
      from syrup_cooks y where y.id = k.cook_id and y.batch_id = ev.id and k.ingredient_id = s.ingredient_id;
  end if;
  return true;
end $f$;

create or replace function public.trg_doc_before_weigh() returns trigger
language plpgsql security definer set search_path = public as $f$
declare v_at timestamptz;
begin
  if coalesce(current_setting('baba.no_absorb', true), '') <> '' then return null; end if;
  if new.ref_table = 'purchases' and new.reason = 'purchase' and not exists (select 1 from purchases p where p.id = new.ref_id and p.doc_at is not null) then return null; end if;
  v_at := public._doc_at(new);
  if v_at < new.created_at then perform public._absorb_next(new, v_at); end if;
  return null;
end $f$;
drop trigger if exists doc_before_weigh on public.stock_movements;
create trigger doc_before_weigh after insert on public.stock_movements for each row
  when ((new.ref_table = 'purchases' and new.reason in ('purchase', 'reversal')) or (new.ref_table = 'waste_records' and new.reason = 'reversal') or new.reason = 'transfer_adjust')
  execute function public.trg_doc_before_weigh();

-- Sửa, hoàn tác cả báo cáo: phần sổ đổi thêm mà sau đó đã có lần kiểm khác thì cũng giữ số của lần kiểm đó
create or replace function public._absorb_edit(p_outlet uuid, p_seq bigint, p_at timestamptz, p_new uuid) returns void
language plpgsql security definer set search_path = public as $f$
declare r record; s stock_movements;
begin
  for r in select ingredient_id, round(sum(qty_delta), 3) q from stock_movements
            where outlet_id = p_outlet and server_seq > p_seq and ref_table in ('day_ends', 'waste_records', 'stock_transfers')
            group by ingredient_id having round(sum(qty_delta), 3) <> 0 loop
    s := null; s.outlet_id := p_outlet; s.ingredient_id := r.ingredient_id; s.qty_delta := r.q;
    perform public._absorb_next(s, p_at, p_new);
  end loop;
end $f$;

-- Lần bàn giao đầu tiên có đếm sau lúc kiểm tiền: lẽ ra trong két lúc đó đổi theo số đếm vừa sửa. Số người bàn giao gõ giữ nguyên.
create or replace function public._handover_after_edit(p_new uuid, p_old uuid) returns void
language plpgsql security definer set search_path = public as $f$
declare n day_ends; o day_ends; h cash_handovers; v_d int; v_known int; v_exp int;
begin
  select * into n from day_ends where id = p_new;
  select * into o from day_ends where id = p_old;
  v_d := (n.cash_counted_vnd + n.cash_topup_vnd) - (o.cash_counted_vnd + o.cash_topup_vnd);
  if coalesce(v_d, 0) = 0 then return; end if;
  v_known := greatest(-(public._cash_diff_count(n.outlet_id, n.business_date, n.cash_counted_vnd) + n.cash_topup_vnd), 0);
  for h in select * from cash_handovers x where x.outlet_id = n.outlet_id and x.business_date = n.business_date and not x.in_shift and x.created_at > n.created_at
             and public._cash_handover_state(x.id) <> 'cancelled' and not public._timing_before('handover', x.id, x.outlet_id, x.business_date) order by x.created_at, x.id loop
    v_exp := case when h.expected_vnd is not null then greatest(h.expected_vnd - coalesce(h.known_short_vnd, 0) + v_d, 0) + v_known end;
    update cash_handovers set expected_vnd = v_exp, known_short_vnd = case when v_exp is null then known_short_vnd else v_known end,
           box_avail_vnd = case when box_avail_vnd is null then null when v_exp is not null then v_exp else greatest(box_avail_vnd + v_d, 0) end where id = h.id;
    insert into audit_log (actor_id, table_name, row_id, action, old_row, new_row)
    select auth.uid(), 'cash_handovers', h.id, 'day_end_edit', to_jsonb(h), to_jsonb(x) from cash_handovers x where x.id = h.id;
    exit when h.counted_vnd is not null;
  end loop;
end $f$;

-- Màn Sửa phiếu nhập (SB06): món nào trong phiếu đã được kiểm sau khi nhập, kiểm lúc nào, lệch bao nhiêu
create or replace function public.fn_purchase_checked(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $f$
declare v purchases;
begin
  select * into v from purchases where id = p_id;
  if v.id is null or not public.can_access_outlet(v.outlet_id) then raise exception 'Không tìm thấy phiếu nhập' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', l.ingredient_id, 'qty', l.qty, 'kind', c.kind, 'at', c.at, 'day', c.day,
             'factor', case when c.kind = 'weigh' then c.factor else 1 end,
             'diff', case c.kind when 'weigh' then w.diff_qty when 'count' then cl.qty_actual - cl.qty_book else sc.diff_qty end))
    from (select ingredient_id, sum(qty) qty from purchase_lines where purchase_id = p_id group by ingredient_id) l
    cross join lateral public._next_check(v.outlet_id, l.ingredient_id, coalesce(v.doc_at, v.created_at)) c
    left join day_end_weighs w on c.kind = 'weigh' and w.day_end_id = c.id and w.ingredient_id = c.raw_id
    left join stock_count_lines cl on c.kind = 'count' and cl.stock_count_id = c.id and cl.ingredient_id = l.ingredient_id
    left join lateral (select k.diff_qty from syrup_cook_checks k join syrup_cooks y on y.id = k.cook_id where c.kind = 'syrup' and y.batch_id = c.id and k.ingredient_id = l.ingredient_id limit 1) sc on true
   where c.id is not null), '[]'::jsonb);
end $f$;
revoke all on function public.fn_purchase_checked(uuid) from public, anon;
grant execute on function public.fn_purchase_checked(uuid) to authenticated;

create or replace function public.fn_edit_day_end(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $f$
declare v day_ends; v_new uuid; r jsonb; v_seq bigint; v_money boolean; v_hand timestamptz;
begin
  select * into v from day_ends where id = p_id for update;
  if not found then raise exception 'Không tìm thấy bản ghi cuối ngày' using errcode = '42501'; end if;
  -- gửi lại lúc mất mạng: bản mới đã có thì trả về luôn
  select id into v_new from day_ends where client_id = nullif(p->>'client_id', '')::uuid;
  if found then return jsonb_build_object('id', v_new, 'duplicate', true); end if;
  if v.status <> 'active' then
    raise exception 'Báo cáo này vừa được sửa hoặc hoàn tác ở máy khác nên bản sửa của bạn chưa lưu. Đóng màn này rồi mở lại để xem số mới.' using errcode = 'P0001';
  end if;
  if coalesce((p->>'recount')::boolean, false) and v.business_date <> public.vn_today() then
    raise exception 'Ngày % đã qua nên không đếm lại két được. Bấm Sửa số đã ghi.', to_char(v.business_date, 'DD/MM') using errcode = 'P0001';
  end if;
  -- Đã bàn giao sau lúc đếm thì tiền ca này không còn trong két, đếm lại sẽ ra thiếu giả
  if coalesce((p->>'recount')::boolean, false) then
    select min(h.created_at) into v_hand from cash_handovers h where h.outlet_id = v.outlet_id and h.business_date = v.business_date and not h.in_shift and h.created_at > v.created_at
       and h.cancel_topup is null and public._cash_handover_state(h.id) <> 'cancelled' and not public._timing_before('handover', h.id, h.outlet_id, h.business_date);
    if v_hand is not null then
      raise exception 'Đã bàn giao tiền lúc % sau khi đếm, nên không đếm lại két ở báo cáo này được. Bấm Sửa số đã ghi nếu lúc đếm gõ nhầm; số lúc bàn giao sai thì sửa ở Tiền mặt, Lịch sử.', to_char(v_hand at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') using errcode = 'P0001';
    end if;
  end if;
  -- Giữ giờ đếm cũ, trừ khi bấm Đếm lại tiền, hoặc bản cũ chưa đếm mà nay mới đếm
  v_money := not coalesce((p->>'recount')::boolean, false) and (v.cash_counted_vnd is not null or nullif(p->>'cash_counted_vnd', '') is null);
  select coalesce(max(server_seq), 0) into v_seq from stock_movements;
  perform set_config('baba.edit_exp', case when v_money then coalesce((v.cash_counted_vnd - public._cash_diff_count(v.outlet_id, v.business_date, v.cash_counted_vnd))::text, '') else '' end, true);
  perform set_config('baba.edit_money', case when v_money then '1' else '' end, true);
  perform set_config('baba.edit_keep', p_id::text, true);
  perform set_config('baba.no_absorb', '1', true);
  if nullif(p->>'weighed_at', '') is null and coalesce(jsonb_array_length(p->'weighs'), 0) > 0 then
    p := p || jsonb_build_object('weighed_at', coalesce(v.weighed_at, v.stock_at, v.created_at));
  end if;
  perform public.fn_reverse_day_end(p_id);
  r := public.fn_post_day_end(p || jsonb_build_object('outlet_id', v.outlet_id, 'business_date', v.business_date));
  v_new := (r->>'id')::uuid;
  update day_ends set created_by = v.created_by, edited_by = auth.uid(), edited_at = now() where id = v_new;
  if v_money then perform public._handover_after_edit(v_new, p_id); end if;
  perform public._absorb_edit(v.outlet_id, v_seq, coalesce(v.stock_at, v.created_at), v_new);
  perform set_config('baba.edit_keep', '', true), set_config('baba.edit_new', '', true), set_config('baba.edit_exp', '', true), set_config('baba.edit_money', '', true), set_config('baba.no_absorb', '', true);
  return r;
end $f$;

-- Vá các hàm có sẵn bằng thay chuỗi: neo vào code, thấy sai số chỗ thì dừng
create or replace function pg_temp.va(p_fn text, p_from text, p_to text, p_want int default 1) returns void language plpgsql as $f$
declare d text; n int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.proname = p_fn and p.pronamespace = 'public'::regnamespace;
  n := (length(d) - length(replace(d, p_from, ''))) / length(p_from);
  if n <> p_want then raise exception '%: thấy % chỗ, cần %: %', p_fn, n, p_want, left(p_from, 120); end if;
  execute replace(d, p_from, p_to);
end $f$;
do $do$
declare
  k_exp text := 'coalesce(v_open, 0) + public._cash_given(v_outlet, v_date, true) - public._cash_taken(v_outlet, v_date) - public._shift_expense(v_outlet, v_date) + v_ecash';
  k_diff text := 'v_cash + v_topup + v_bg - coalesce(v_open, 0) - public._cash_given(v_outlet, v_date, true) + public._cash_taken(v_outlet, v_date) + public._shift_expense(v_outlet, v_date) - v_ecash';
begin
  perform pg_temp.va('fn_post_day_end', 'v_cut jsonb := ''[]''::jsonb;', 'v_cut jsonb := ''[]''::jsonb; v_old day_ends; v_exp0 int; v_keep boolean := false;');
  perform pg_temp.va('fn_post_day_end', '  v_ecash := public._cash_sales(v_outlet, v_date);', $x$  select * into v_old from day_ends where id = nullif(current_setting('baba.edit_keep', true), '')::uuid;
  v_keep := v_old.id is not null and coalesce(current_setting('baba.edit_money', true), '') <> '';
  if v_keep then v_exp0 := nullif(current_setting('baba.edit_exp', true), '')::int; end if;
  v_ecash := public._cash_sales(v_outlet, v_date);$x$);
  perform pg_temp.va('fn_post_day_end', '(p->>''cash_expected_seen'')::int <> public', 'not v_keep and (p->>''cash_expected_seen'')::int <> public');
  perform pg_temp.va('fn_post_day_end', k_diff, 'v_cash + v_topup + v_bg - coalesce(v_exp0, ' || k_exp || ')', 2);
  perform pg_temp.va('fn_post_day_end', 'greatest(' || k_exp, 'greatest(coalesce(v_exp0, ' || k_exp || ')');
  -- số bù lúc đếm so với số thiếu lúc đếm, không trừ tiền bù của lần bàn giao sau đó
  perform pg_temp.va('fn_post_day_end', 'v_lack := ' || k_exp || ' - coalesce(v_cash, 0) - v_bg;', 'v_lack := coalesce(v_exp0, ' || k_exp || ') - coalesce(v_cash, 0) - case when v_keep then 0 else v_bg end;');
  perform pg_temp.va('fn_post_day_end', '  returning id into v_id;', $x$  returning id into v_id;
  if v_old.id is not null then
    perform set_config('baba.edit_new', v_id::text, true);
    update day_ends set stock_at = coalesce(v_old.stock_at, v_old.created_at) where id = v_id;
    if v_keep then
      update day_ends set created_at = v_old.created_at, cash_open_vnd = v_old.cash_open_vnd, expected_cash_vnd = v_old.expected_cash_vnd, expected_transfer_vnd = v_old.expected_transfer_vnd,
             shift_expense_vnd = v_old.shift_expense_vnd, cash_given_open_vnd = v_old.cash_given_open_vnd, cash_given_vnd = v_old.cash_given_vnd, cash_taken_vnd = v_old.cash_taken_vnd where id = v_id;
    end if;
  end if;$x$);
  perform pg_temp.va('fn_post_day_end', 'cash_old_vnd = public._cash_old(v_outlet, v_date)', 'cash_old_vnd = case when v_keep then v_old.cash_old_vnd else public._cash_old(v_outlet, v_date) end');

  perform pg_temp.va('_weigh_calc', 'not (p_at is not null and sm.ref_table = ''orders''', 'not public._keep_skip(sm) and not (p_at is not null and sm.ref_table = ''orders''');
  perform pg_temp.va('_cup_calc', 'not (p_at is not null and sm.ref_table = ''orders''', 'not public._keep_skip(sm) and not (p_at is not null and sm.ref_table = ''orders''');
  -- món mới về sau lúc cân cũ thì không bắt cân
  perform pg_temp.va('_weigh_calc', 'with it as (select * from public._weigh_items(p_outlet, p_date)),', $x$with it as (select wi.ingredient_id, wi.name, wi.unit, wi.sort_order,
       wi.required and (v_keep is null or exists (select 1 from day_end_weighs ow where ow.day_end_id = v_keep and ow.ingredient_id = wi.ingredient_id)) as required from public._weigh_items(p_outlet, p_date) wi),$x$);
  perform pg_temp.va('_weigh_calc', 'declare v_pct numeric; v_min numeric; v_org uuid;', 'declare v_pct numeric; v_min numeric; v_org uuid; v_keep uuid := (select d.id from day_ends d where d.id = nullif(current_setting(''baba.edit_keep'', true), '''')::uuid and exists (select 1 from day_end_weighs ow where ow.day_end_id = d.id));');
  -- xem trước đối chiếu khi đang sửa: app gửi edit_id
  perform pg_temp.va('fn_day_end_weigh_check', '  v_lines := coalesce', $x$  perform set_config('baba.edit_keep', coalesce((select d.id::text from day_ends d where d.id = nullif(p->>'edit_id', '')::uuid and d.outlet_id = v_outlet and d.status = 'active'), ''), true), set_config('baba.edit_new', '', true);
  v_lines := coalesce$x$);
  perform pg_temp.va('fn_day_end_cup_check', 'if not exists (select 1 from public._weigh_items(v_outlet, v_date))', $x$  perform set_config('baba.edit_keep', coalesce((select d.id::text from day_ends d where d.id = nullif(p->>'edit_id', '')::uuid and d.outlet_id = v_outlet and d.status = 'active'), ''), true), set_config('baba.edit_new', '', true);
  if not exists (select 1 from public._weigh_items(v_outlet, v_date))$x$);

  -- hoàn tác hẳn báo cáo: sau đó đã kiểm lần khác thì sổ giữ số của lần đó
  perform pg_temp.va('fn_reverse_day_end', 'g uuid; tr stock_transfers;', 'g uuid; tr stock_transfers; v_seq bigint; v_whole boolean := coalesce(current_setting(''baba.edit_keep'', true), '''') = '''';');
  perform pg_temp.va('fn_reverse_day_end', '  update day_ends set status = ''reversed''', $x$  select coalesce(max(server_seq), 0) into v_seq from stock_movements;
  perform set_config('baba.no_absorb', '1', true);
  update day_ends set status = 'reversed'$x$);
  perform pg_temp.va('fn_reverse_day_end', '  return jsonb_build_object(''id'', p_id, ''reversed'', true);', $x$  if v_whole then
    perform public._absorb_edit(v.outlet_id, v_seq, coalesce(v.stock_at, v.created_at), p_id);
    perform set_config('baba.no_absorb', '', true);
  end if;
  return jsonb_build_object('id', p_id, 'reversed', true);$x$);

  -- phiếu nhập ghi lại giữ giờ của phiếu cũ
  perform pg_temp.va('fn_edit_purchase', '  v_new := public.fn_post_purchase(', $x$  perform set_config('baba.doc_at', public._purchase_doc_at(p_id)::text, true);
  v_new := public.fn_post_purchase($x$);
  perform pg_temp.va('fn_edit_purchase', '  v_new_id := (v_new->>''id'')::uuid;', $x$  perform set_config('baba.doc_at', '', true);
  v_new_id := (v_new->>'id')::uuid;$x$);
  perform pg_temp.va('fn_edit_expense', '  v_new := public.fn_post_expense_v2(', $x$  perform set_config('baba.doc_at', coalesce(public._purchase_doc_at(v.purchase_id)::text, ''), true);
  v_new := public.fn_post_expense_v2($x$);
  perform pg_temp.va('fn_edit_expense', '  update expenses set fund_at = coalesce(v.fund_at, v.created_at)', $x$  perform set_config('baba.doc_at', '', true);
  update expenses set fund_at = coalesce(v.fund_at, v.created_at)$x$);
  perform pg_temp.va('fn_move_expense', '    v_pur := (public.fn_post_purchase(', $x$    perform set_config('baba.doc_at', public._purchase_doc_at(pu.id)::text, true);
    v_pur := (public.fn_post_purchase($x$);
  perform pg_temp.va('fn_move_expense', '    update purchases set created_by = pu.created_by', $x$    perform set_config('baba.doc_at', '', true);
    update purchases set created_by = pu.created_by$x$);

  -- sửa mẻ cũ hơn 7 ngày: giữ đúng ngày của mẻ
  perform pg_temp.va('fn_prep_redo', 'greatest(s.soaked_on, public.vn_today() - 6);', 's.soaked_on;
    perform set_config(''baba.redo'', ''1'', true);');
  perform pg_temp.va('fn_prep_redo', 'greatest(c.cooked_on, public.vn_today() - 6);', 'c.cooked_on;
    perform set_config(''baba.redo'', ''1'', true);');
  perform pg_temp.va('fn_prep_redo', '  return r;', '  perform set_config(''baba.redo'', '''', true);
  return r;');
  perform pg_temp.va('fn_post_cook_batch', 'if v_on < public.vn_today() - 6 then', 'if v_on < public.vn_today() - 6 and coalesce(current_setting(''baba.redo'', true), '''') = '''' then');
  perform pg_temp.va('fn_post_soak_batch', 'if v_on < public.vn_today() - 6 then', 'if v_on < public.vn_today() - 6 and coalesce(current_setting(''baba.redo'', true), '''') = '''' then');
end $do$;

revoke all on function public.trg_purchase_doc_at(), public._purchase_doc_at(uuid), public._doc_at(stock_movements), public._keep_skip(stock_movements), public._absorb_next(stock_movements, timestamptz, uuid), public._next_check(uuid, uuid, timestamptz, uuid),
  public.trg_doc_before_weigh(), public._absorb_edit(uuid, bigint, timestamptz, uuid), public._handover_after_edit(uuid, uuid) from public, anon, authenticated;
