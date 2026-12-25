-- 0219: chọn ngày bán khi ghi đơn, tiền mặt vào két lúc khách trả (việc 19; Tùng 24/12 14:14, duyệt 17:09, 17:11; thiết kế NB01–NB08, gồm TT01–TT04 ngày 22/12).
-- 1) Chỉ chủ cơ sở và admin ghi đơn cho ngày cũ, trong 7 ngày gần nhất. Nhân viên chỉ ghi hôm nay (trừ đơn gửi dở lúc rớt mạng qua nửa đêm).
-- 2) orders.paid_on: ngày tiền mặt vào két khi khách trả sau ngày bán. Doanh thu vẫn ở ngày bán, tiền vào két ngày trả.
-- 3) Đơn chuyển khoản ghi bù cộng vào quỹ ở ngày bán.
-- 4) Đơn ghi bù, đơn đổi ngày coi là bán trước lần cân, kiểm kho đầu tiên sau đó, nên không trừ kho lần hai. App không hỏi giờ bán.
-- Cờ org_cash_settings.backdate_on mặc định tắt: tắt thì mọi thứ như trước.

alter table public.orders add column if not exists paid_on date, add column if not exists backdated boolean not null default false;
alter table public.day_ends add column if not exists cash_old_vnd integer not null default 0;
alter table public.org_cash_settings add column if not exists backdate_on boolean not null default false;
comment on column public.orders.paid_on is '0219: ngày tiền mặt vào két khi khác ngày bán (khách trả sau). null = vào két ngày bán. Chỉ có nghĩa khi payment_method = cash; đọc qua _till_date';
comment on column public.orders.backdated is '0219: đơn ghi bù hoặc đã đổi ngày, không biết giờ bán; placed_at là đầu ngày bán để đứng trước mọi lần cân, kiểm kho';
comment on column public.day_ends.cash_old_vnd is '0219: phần tiền mặt thu của đơn bán ngày trước, đã nằm trong expected_cash_vnd, chụp lúc ghi cuối ngày';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_paid_on_ck') then
    alter table public.orders add constraint orders_paid_on_ck check (paid_on is null or paid_on > business_date);
  end if;
end $$;
create index if not exists orders_paid_on on public.orders (outlet_id, paid_on) where paid_on is not null;

create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0219), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

-- Số của mọi ngày trước khi đổi; cuối file so lại, lệch một đồng thì dừng cả migration
create temp table _0219_truoc on commit drop as
  select d.id, d.outlet_id, d.business_date, to_jsonb(public._cash_calc(d.id)) as c, public._cash_after_count(d.outlet_id, d.business_date) as a,
         public._cash_live(d.outlet_id, d.business_date) as l, public._cash_expected(d.outlet_id, d.business_date) as e
    from public.day_ends d where d.status = 'active';

-- ===== Tiền mặt của đơn vào két ngày nào =====
create or replace function public._till_date(o public.orders) returns date
language sql immutable set search_path = public as $$
  select case when o.payment_method = 'cash' then coalesce(o.paid_on, o.business_date) else o.business_date end
$$;
create or replace function public._backdate_on(p_outlet uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.backdate_on from outlets o join org_cash_settings s on s.org_id = o.org_id where o.id = p_outlet), false)
$$;
/* Tiền mặt thu trong ngày của đơn bán các ngày trước */
create or replace function public._cash_old(p_outlet uuid, p_date date) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(sum(total_vnd), 0)::int from orders
   where outlet_id = p_outlet and paid_on = p_date and status = 'active' and payment_method = 'cash' and not is_gift
$$;
/* Tiền mặt từ đơn vào két trong ngày: đơn bán hôm đó và trả hôm đó, cộng đơn ngày trước trả hôm đó */
create or replace function public._cash_sales(p_outlet uuid, p_date date) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(total_vnd) from orders where outlet_id = p_outlet and business_date = p_date and paid_on is null
                      and status = 'active' and payment_method = 'cash' and not is_gift), 0)::int + public._cash_old(p_outlet, p_date)
$$;
/* Cách nhận tiền tại một lúc, nhìn từ két ngày p_day: tiền mặt vào két ngày khác thì không tính cho ngày này */
create or replace function public._pm_seen(p_pm text, p_paid text, p_sold date, p_day date) returns text
language sql immutable set search_path = public as $$
  select case when p_pm = 'cash' and coalesce(nullif(p_paid, '')::date, p_sold) <> p_day then 'cash_other_day' else p_pm end
$$;

select pg_temp.patch('_cash_live',
  $q$(select coalesce(sum(total_vnd) filter (where payment_method = 'cash'), 0) from orders
             where outlet_id = p_outlet and business_date = p_date and status = 'active' and not is_gift)::int as cash,$q$, 'public._cash_sales(p_outlet, p_date) as cash,',
  $q$'expected_transfer_vnd', s.transfer,$q$, $q$'expected_transfer_vnd', s.transfer, 'cash_old_vnd', public._cash_old(p_outlet, p_date),$q$);
select pg_temp.patch('_cash_expected',
  $q$coalesce((select sum(total_vnd) from orders where outlet_id = p_outlet and business_date = p_date and status = 'active' and not is_gift and payment_method = 'cash'), 0)::int$q$,
  $q$public._cash_sales(p_outlet, p_date)$q$);
select pg_temp.patch('fn_post_day_end',
  'select amount_vnd into v_open from cash_opens', 'v_ecash := public._cash_sales(v_outlet, v_date); -- 0219
  select amount_vnd into v_open from cash_opens',
  'update day_ends set left_total = v_left, waste_total = v_waste where id = v_id;',
  'update day_ends set left_total = v_left, waste_total = v_waste, cash_old_vnd = public._cash_old(v_outlet, v_date) where id = v_id;');

select pg_temp.patch('_cash_after_count',
  'o.payment_method, o.created_at, o.placed_at,', 'o.payment_method, o.created_at, o.placed_at, o.paid_on, o.business_date,',
  $q$(select case when b.id is not null then b.new_row->>'payment_method' when a.id is not null then a.old_row->>'payment_method' else o.payment_method end$q$,
  $q$(select public._pm_seen(case when b.id is not null then b.new_row->>'payment_method' when a.id is not null then a.old_row->>'payment_method' else o.payment_method end,
                     case when b.id is not null then b.new_row->>'paid_on' when a.id is not null then a.old_row->>'paid_on' else o.paid_on::text end, o.business_date, p_date)$q$,
  $q$where o.outlet_id = p_outlet and o.business_date = p_date and o.status <> 'reversal'),$q$,
  $q$where o.outlet_id = p_outlet and (o.business_date = p_date or o.paid_on = p_date) and o.status <> 'reversal'),$q$,
  $q$case when o.status = 'active' and o.payment_method = 'cash' and not o.is_gift$q$,
  $q$case when o.status = 'active' and o.payment_method = 'cash' and coalesce(o.paid_on, o.business_date) = p_date and not o.is_gift$q$,
  'and o.pm_at is null and not o.is_gift', 'and o.pm_at is null and o.business_date = p_date and not o.is_gift',
  $q$'ref_kind', rk, 'ref_id', rid)$q$,
  $q$'ref_kind', rk, 'ref_id', rid, 'sale_date', (select x.business_date from orders x where x.id = order_id and x.business_date <> p_date))$q$);

-- Đổi trước, sau khi kiểm: khóa theo ngày tiền vào két
select pg_temp.patch('_cash_timing',
  $q$select outlet_id, business_date into v_outlet, v_date from orders where id = p_id and status <> 'reversal';$q$,
  $q$select x.outlet_id, public._till_date(x) into v_outlet, v_date from orders x where x.id = p_id and x.status <> 'reversal';$q$);
select pg_temp.patch('_timing_order', 'and o.outlet_id = d.outlet_id and o.business_date = d.business_date and o.status', 'and o.outlet_id = d.outlet_id and public._till_date(o) = d.business_date and o.status');
select pg_temp.patch('_order_snapshot', $q$'payment_method', o.payment_method,$q$, $q$'payment_method', o.payment_method, 'paid_on', o.paid_on, 'backdated', o.backdated,$q$);

-- ===== Ghi đơn =====
select pg_temp.patch('fn_post_order',
  'v_custom boolean; v_org uuid;', 'v_custom boolean; v_src orders; v_back boolean := false; v_placed timestamptz; v_paid date; v_org uuid;',
  $q$if coalesce(p->>'channel', 'counter') <> 'aggregate'$q$,
  $q$-- 0219: v_src = đơn vừa bị đảo trong cùng giao dịch (Sửa đơn, Chuyển thành đơn tặng): bản mới giữ ngày, giờ, ngày trả tiền của nó
  select goc.* into v_src from orders dao join orders goc on goc.id = dao.reversal_of
   where dao.outlet_id = v_outlet and dao.business_date = v_date and dao.status = 'reversal' and dao.created_at = now() order by dao.server_seq desc limit 1;
  v_placed := coalesce(nullif(p->>'placed_at', '')::timestamptz, v_src.placed_at, now());
  if v_src.id is not null then v_back := v_src.backdated;
  elsif public._backdate_on(v_outlet) and v_date <> public.vn_today() then
    if v_date > public.vn_today() then raise exception 'Không ghi đơn cho ngày chưa tới' using errcode = 'P0001'; end if;
    -- Đơn bấm lưu hôm qua, rớt mạng, qua nửa đêm mới gửi được: vẫn nhận như đơn thường
    if not (v_client is not null and v_date = public.vn_today() - 1 and (v_placed at time zone 'Asia/Ho_Chi_Minh')::date = v_date) then
      if not public.can_manage_outlet(v_outlet) then
        raise exception 'Nhân viên chỉ ghi đơn cho hôm nay. Đơn của ngày % thì nhờ chủ cơ sở ghi bù.', to_char(v_date, 'DD/MM') using errcode = '42501';
      end if;
      if v_date < public.vn_today() - 6 then
        raise exception 'Chỉ ghi bù được trong 7 ngày gần nhất (từ % đến %)', to_char(public.vn_today() - 6, 'DD/MM'), to_char(public.vn_today(), 'DD/MM') using errcode = 'P0001';
      end if;
      v_back := true;
    end if;
  end if;
  if coalesce(p->>'channel', 'counter') <> 'aggregate'$q$,
  'insert into orders (outlet_id, client_id, seq_in_day, business_date, channel, is_gift, note, placed_at, payment_method, customer_name',
  $q$if v_back and v_src.id is null then v_placed := v_date::timestamp at time zone 'Asia/Ho_Chi_Minh' + make_interval(secs => v_seq); end if;
  if v_pay = 'cash' and not v_gift then
    v_paid := coalesce(nullif(p->>'paid_on', '')::date, case when v_src.payment_method = 'cash' then v_src.paid_on end);
    if v_paid is not null and v_paid is distinct from v_src.paid_on then perform public._check_paid_on(v_outlet, v_date, v_paid); end if;
  end if;
  insert into orders (paid_on, backdated, transfer_at, outlet_id, client_id, seq_in_day, business_date, channel, is_gift, note, placed_at, payment_method, customer_name$q$,
  $q$values (v_outlet, v_client, v_seq, v_date, coalesce(p->>'channel', 'counter')$q$,
  $q$values (v_paid, v_back, case when v_back and v_src.id is null then v_placed end, v_outlet, v_client, v_seq, v_date, coalesce(p->>'channel', 'counter')$q$,
  $q$coalesce(nullif(p->>'placed_at', '')::timestamptz, now()),$q$, 'v_placed,',
  $q$return jsonb_build_object('id', v_id, 'seq_in_day', v_seq, 'total_vnd', v_total - v_disc, 'gross_vnd', v_total,$q$,
  $q$if v_src.id is null and p->>'before_count' = 'true' and public._cash_timing('order', v_id) is not null then
    perform public.fn_mark_cash_timing(jsonb_build_object('kind', 'order', 'id', v_id, 'before_count', true));
  end if;
  return jsonb_build_object('id', v_id, 'seq_in_day', v_seq, 'total_vnd', v_total - v_disc, 'gross_vnd', v_total, 'backdated', v_back,$q$);
/* Ngày khách trả tiền mặt chỉ chọn được là hôm nay, cho đơn bán ngày trước */
create or replace function public._check_paid_on(p_outlet uuid, p_sold date, p_paid date) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._backdate_on(p_outlet) then raise exception 'Chưa bật ghi tiền thu của đơn ngày trước. Tải lại app rồi thử lại.' using errcode = 'P0001'; end if;
  if p_paid <> public.vn_today() or p_sold >= p_paid then
    raise exception 'Ngày khách trả tiền chỉ chọn được là hôm nay, cho đơn bán ngày trước. Tải lại màn này rồi chọn lại.' using errcode = 'P0001';
  end if;
end $$;

select pg_temp.patch('fn_edit_order',
  $q$'payment_method', v_pay, 'customer_name', v_cust$q$, $q$'payment_method', v_pay, 'paid_on', p->>'paid_on', 'customer_name', v_cust$q$);

select pg_temp.patch('fn_move_orders',
  $q$v_placed := (p_date + (v.placed_at at time zone 'Asia/Ho_Chi_Minh')::time) at time zone 'Asia/Ho_Chi_Minh';$q$,
  $q$v_placed := case when public._backdate_on(v.outlet_id) then p_date::timestamp at time zone 'Asia/Ho_Chi_Minh' + make_interval(secs => v_seq) -- 0219: không biết giờ bán ở ngày mới
                     else (p_date + (v.placed_at at time zone 'Asia/Ho_Chi_Minh')::time) at time zone 'Asia/Ho_Chi_Minh' end;$q$,
  'insert into orders (outlet_id, seq_in_day, business_date, placed_at,', 'insert into orders (paid_on, backdated, outlet_id, seq_in_day, business_date, placed_at,',
  'values (v.outlet_id, v_seq, p_date, v_placed,', $q$values (case when v.payment_method = 'cash' and v.paid_on > p_date then v.paid_on end, v.backdated or public._backdate_on(v.outlet_id), v.outlet_id, v_seq, p_date, v_placed,$q$);

-- Đánh dấu cách nhận tiền: đơn cũ thì kèm ngày khách trả (p_paid_on) hoặc trước khi kiểm (p_before, chỉ chủ và admin)
do $$ declare d text; begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'fn_set_order_info';
  drop function public.fn_set_order_info(uuid, text, text);
  execute replace(d, 'p_customer text DEFAULT NULL::text)', 'p_customer text DEFAULT NULL::text, p_paid_on date DEFAULT NULL::date, p_before boolean DEFAULT NULL::boolean)');
end $$;
select pg_temp.patch('fn_set_order_info',
  'v_pay text; v_cust text;', 'v_pay text; v_cust text; v_paid date;',
  'if v_pay is distinct from o.payment_method then', 'v_paid := o.paid_on;
  if v_pay is distinct from o.payment_method then',
  $q$raise exception 'Đơn đã đánh dấu nhận tiền. Chỉ chủ cơ sở đổi được, ở Sửa đơn.' using errcode = '42501';
    end if;$q$,
  $q$raise exception 'Đơn đã đánh dấu nhận tiền. Chỉ chủ cơ sở đổi được, ở Sửa đơn.' using errcode = '42501';
    end if;
    if v_pay = 'cash' then
      if p_paid_on is not null then perform public._check_paid_on(o.outlet_id, o.business_date, p_paid_on); end if;
      v_paid := p_paid_on;
    end if;$q$,
  'update orders set payment_method = v_pay,', 'update orders set paid_on = v_paid, payment_method = v_pay,',
  $q$jsonb_build_object('payment_method', o.payment_method,$q$, $q$jsonb_build_object('paid_on', o.paid_on, 'payment_method', o.payment_method,$q$,
  $q$            jsonb_build_object('payment_method', v_pay,$q$, $q$            jsonb_build_object('paid_on', v_paid, 'payment_method', v_pay,$q$,
  $q$return jsonb_build_object('id', p_order,$q$, $q$if p_before and v_pay = 'cash' and public._cash_timing('order', p_order) is not null then
    perform public.fn_mark_cash_timing(jsonb_build_object('kind', 'order', 'id', p_order, 'before_count', true));
  end if;
  return jsonb_build_object('paid_on', case when v_pay = 'cash' then v_paid end, 'id', p_order,$q$);

-- ===== Kho: đơn ghi bù không trừ lần hai =====
/* Lần cân p_de đã thấy hao vì đơn này rồi: trả lại sổ và sửa lẽ ra còn của lần cân (0196, 0207, 0214). false = lần cân không có mặt hàng này */
create or replace function public._sale_absorb(s public.stock_movements, p_de uuid, p_date date) returns boolean
language plpgsql security definer set search_path = public as $$
declare m record; q numeric; v_p uuid; c day_end_cups; v_e int;
begin
  -- 0207: đơn ghi, sửa, hủy sau khi đã đếm ly: sổ ly giữ đúng số đếm, chỉ sửa số thiếu, dư
  select cup_of into v_p from ingredients where id = s.ingredient_id;
  if v_p is not null then
    select * into c from day_end_cups dc where dc.day_end_id = p_de and dc.product_id = v_p;
    if c.id is null then -- 0214
      if s.qty_delta <= 0 or p_date <> s.business_date then return false; end if;
      insert into day_end_cups (day_end_id, product_id, fresh, frozen, left_qty, expected_qty) values (p_de, v_p, 0, 0, 0, 0) returning * into c;
    end if;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    values (s.outlet_id, s.ingredient_id, -s.qty_delta, 'count_adjust', 'day_ends', p_de, p_date);
    v_e := c.expected_qty + s.qty_delta::int;
    update day_end_cups dc set expected_qty = v_e, short_qty = greatest(v_e - (c.fresh + c.frozen + c.left_qty), 0),
           extra_qty = greatest(c.fresh + c.frozen + c.left_qty - greatest(v_e, 0), 0) where dc.id = c.id;
    return true;
  end if;
  select mp.raw_id, mp.factor into m from outlets o cross join lateral public._weigh_map(o.org_id) mp where o.id = s.outlet_id and mp.item_id = s.ingredient_id;
  if m.raw_id is null or not exists (select 1 from day_end_weighs w where w.day_end_id = p_de and w.ingredient_id = m.raw_id) then return false; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  values (s.outlet_id, s.ingredient_id, -s.qty_delta, 'count_adjust', 'day_ends', p_de, p_date);
  q := round(s.qty_delta * m.factor, 1);
  update day_end_weighs w set expected_qty = w.expected_qty + q, diff_qty = w.diff_qty - q, used_qty = greatest(w.used_qty - q, 0), over = not w.baseline and abs(w.diff_qty - q) > w.limit_qty
   where w.day_end_id = p_de and w.ingredient_id = m.raw_id;
  return true;
end $$;

create or replace function public.trg_sale_before_weigh() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_de uuid; v_at timestamptz; v_sale timestamptz := coalesce(public._sale_at(new.ref_id), new.created_at); v_cup uuid; v_raw uuid; q numeric; ev record;
begin
  select d.id, d.weighed_at into v_de, v_at from day_ends d
   where d.outlet_id = new.outlet_id and d.business_date = new.business_date and d.status = 'active' and d.weighed_at is not null;
  if v_de is not null and v_sale <= v_at and public._sale_absorb(new, v_de, new.business_date) then return null; end if;

  -- 0219: đơn ghi bù, đổi ngày (và dòng đảo của chúng) mà ngày bán không cân loại này: lần cân, kiểm kho, kiểm lúc nấu nước đường
  -- đầu tiên sau đó đã đưa sổ về số thật, nên số bán đã nằm trong lần đó rồi.
  if not public._backdate_on(new.outlet_id) or not exists (select 1 from orders o left join orders r on r.id = o.reversal_of where o.id = new.ref_id
       and (o.backdated or r.backdated or (o.status = 'reversal' and o.reversal_reason like 'Chuyển sang %'))) then return null; end if;
  select i.cup_of into v_cup from ingredients i where i.id = new.ingredient_id;
  select mp.raw_id into v_raw from outlets o cross join lateral public._weigh_map(o.org_id) mp where o.id = new.outlet_id and mp.item_id = new.ingredient_id;
  select x.* into ev from (
    select 'weigh'::text as kind, d.id, coalesce(d.weighed_at, d.created_at) as at, d.business_date as day from day_ends d
     where d.outlet_id = new.outlet_id and d.status = 'active' and d.business_date > new.business_date
       and case when v_cup is not null then exists (select 1 from day_end_cups c where c.day_end_id = d.id and c.product_id = v_cup)
                else exists (select 1 from day_end_weighs w where w.day_end_id = d.id and w.ingredient_id = v_raw and not w.estimated) end
    union all
    select 'count', c.id, c.counted_at, c.business_date from stock_counts c
     where c.outlet_id = new.outlet_id and c.counted_at > v_sale
       and exists (select 1 from stock_count_lines l where l.stock_count_id = c.id and (l.ingredient_id = new.ingredient_id or (c.guided and l.ingredient_id = v_raw)))
    union all
    select 'syrup', s.batch_id, s.finished_at, s.business_date from syrup_cooks s
     where s.outlet_id = new.outlet_id and s.status = 'done' and s.finished_at > v_sale
       and exists (select 1 from syrup_cook_checks k where k.cook_id = s.id and k.ingredient_id = new.ingredient_id)) x
   order by x.at limit 1;
  if ev.id is null then return null; end if;
  if ev.kind = 'weigh' then perform public._sale_absorb(new, ev.id, ev.day); return null; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  values (new.outlet_id, new.ingredient_id, -new.qty_delta, 'count_adjust', case ev.kind when 'count' then 'stock_counts' else 'production_batches' end, ev.id, ev.day);
  if ev.kind = 'count' then
    update stock_count_lines set qty_book = qty_book + new.qty_delta where stock_count_id = ev.id and ingredient_id = new.ingredient_id;
  else
    q := round(new.qty_delta, 1);
    update syrup_cook_checks k set expected_qty = k.expected_qty + q, diff_qty = k.diff_qty - q, used_qty = greatest(k.used_qty - q, 0),
           over = not k.baseline and not k.no_stock and abs(k.diff_qty - q) > k.limit_qty
      from syrup_cooks s where s.id = k.cook_id and s.batch_id = ev.id and k.ingredient_id = new.ingredient_id;
  end if;
  return null;
end $$;

-- ===== Cho màn chọn ngày =====
/* 7 ngày chọn được và tình trạng két từng ngày. can_pick = false: chỉ ghi hôm nay */
create or replace function public.fn_sale_days(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return jsonb_build_object('on', public._backdate_on(p_outlet), 'can_pick', public._backdate_on(p_outlet) and public.can_manage_outlet(p_outlet),
    'days', (select jsonb_agg(jsonb_build_object('date', x.d, 'ended', de.id is not null, 'counted_at', case when de.cash_counted_vnd is not null then de.created_at end,
        'handed', exists (select 1 from cash_handovers h where h.outlet_id = p_outlet and h.business_date = x.d and not h.in_shift and h.cancel_topup is null and public._cash_handover_state(h.id) <> 'cancelled'),
        'sold', exists (select 1 from orders o where o.outlet_id = p_outlet and o.business_date = x.d and o.status = 'active')) order by x.d desc)
      from (select public.vn_today() - n as d from generate_series(0, 6) n) x
      left join lateral (select d.id, d.cash_counted_vnd, d.created_at from day_ends d where d.outlet_id = p_outlet and d.business_date = x.d and d.status = 'active' order by d.created_at desc limit 1) de on true));
end $$;
/* Ghi bù một đơn tiền mặt p_vnd cho ngày đã kiểm két thì kết quả két thành bao nhiêu (cùng dạng fn_cash_timing). null: ngày đó chưa kiểm két */
create or replace function public.fn_backdate_timing(p_outlet uuid, p_date date, p_vnd integer) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d day_ends; ca record; cb record;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if not public._late_ask_on(p_outlet) then return null; end if;
  d := public._count_of(p_outlet, p_date);
  if d.id is null then return null; end if;
  select * into ca from public._cash_calc(d.id);
  select * into cb from public._cash_calc(d.id, -coalesce(p_vnd, 0));
  return jsonb_build_object('kind', 'order', 'id', null, 'outlet_id', p_outlet, 'business_date', p_date, 'seq', null, 'amount_vnd', coalesce(p_vnd, 0), 'at', null, 'what', 'new', 'counted_at', d.created_at,
    'before', false, 'by', null, 'marked_at', null, 'can_change', public.can_manage_outlet(p_outlet) and p_date >= public.vn_today() - 7, 'too_old', false, 'ignore_vnd', public._cash_ignore(p_outlet),
    'after_diff_vnd', ca.diff, 'after_net_vnd', ca.net, 'before_diff_vnd', cb.diff, 'before_net_vnd', cb.net,
    'excess_vnd', greatest(cb.due - ca.due, 0), 'from_owner', cb.handed_at is not null or d.cash_topup_vnd - cb.returned < cb.due, 'topup_vnd', d.cash_topup_vnd + public._handover_topup(p_outlet, p_date));
end $$;

do $$ declare f text; begin
  foreach f in array array['_till_date(orders)', '_backdate_on(uuid)', '_cash_old(uuid, date)', '_cash_sales(uuid, date)', '_pm_seen(text, text, date, date)', '_check_paid_on(uuid, date, date)',
    '_sale_absorb(stock_movements, uuid, date)', 'trg_sale_before_weigh()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['fn_set_order_info(uuid, text, text, date, boolean)', 'fn_sale_days(uuid)', 'fn_backdate_timing(uuid, date, integer)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

-- Chưa đơn nào có paid_on thì mọi ngày cũ phải ra đúng số như trước
do $$ declare n int; begin
  select count(*) into n from _0219_truoc t
   where t.c is distinct from to_jsonb(public._cash_calc(t.id)) or t.e is distinct from public._cash_expected(t.outlet_id, t.business_date)
      or t.l is distinct from public._cash_live(t.outlet_id, t.business_date) - 'cash_old_vnd'
      or t.a - 'items' is distinct from public._cash_after_count(t.outlet_id, t.business_date) - 'items'
      or (select jsonb_agg(x - 'sale_date' order by i) from jsonb_array_elements(t.a->'items') with ordinality z(x, i))
         is distinct from (select jsonb_agg(x - 'sale_date' order by i) from jsonb_array_elements(public._cash_after_count(t.outlet_id, t.business_date)->'items') with ordinality z(x, i));
  if n > 0 then raise exception '0219: % ngày đổi số so với trước, dừng lại', n; end if;
end $$;
