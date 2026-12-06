-- 0068 · Túi tính theo đơn từ 17/11 và chi tiết giá vốn (Tùng 06/12/2026, thiết kế GV01–GV04)
-- Vì sao:
--   0061 cộng 350 đ tiền túi vào bao bì MỖI PHẦN chai (cốc có sẵn "Bịch 1 ly" 350 đ). Đơn nhiều phần dùng ít túi hơn,
--   nên giá vốn dư (17/11–06/12: 313 phần × 350 đ tính, chỉ 191 túi thật). Tùng chốt: từ 17/11 tiền túi tính theo số túi
--   thật mỗi đơn (đã trừ kho), không chia vào từng ly; báo cáo chung gộp vào "Giá vốn hàng đã bán", trang chi tiết tách riêng.
-- Thay đổi:
--   1) Bao bì chai, cốc từ 17/11 không còn túi (sửa phiên bản chai 17/11 của 0061, thêm phiên bản cốc 17/11).
--   2) Dòng đơn từ 17/11: tính lại giá vốn đã chụp theo bao bì mới (mỗi phần bớt 350 đ). Giá trị cũ ghi vào audit_log.
--      Dòng trước 17/11 giữ nguyên.
--   3) _order_bag_cost(order): tiền túi của một đơn = số túi đã trừ kho × đơn giá túi ngày bán.
--   4) fn_profit_report, fn_net_report: cogs gồm tiền túi đơn bán; gift_cost gồm tiền túi đơn tặng; thêm bag_cost.
--   5) fn_cogs_detail(outlet, from, to): chi tiết giá vốn theo món và theo nguyên liệu, vật tư; đối chiếu với số đã chốt.
-- Kiểm thử: tests/db/t_13_chi_tiet_gia_von.sql

-- 1) Bao bì từ 17/11 không gồm túi
update public.container_std_costs
   set cost_vnd = cost_vnd - 350,
       breakdown = (select coalesce(jsonb_agg(b), '[]'::jsonb) from jsonb_array_elements(breakdown) b where b->>'name' <> 'Túi (tính 1 túi mỗi phần)'),
       note = coalesce(note, '') || ' · Sửa 06/12 (0068): bỏ túi, túi tính theo đơn'
 where container = 'chai' and valid_from = date '2026-11-17'
   and breakdown @> '[{"name": "Túi (tính 1 túi mỗi phần)"}]'::jsonb;

insert into public.container_std_costs (org_id, container, cost_vnd, breakdown, valid_from, note)
select c.org_id, 'coc', c.cost_vnd - coalesce((select sum((b->>'cost')::int) from jsonb_array_elements(c.breakdown) b where b->>'name' = 'Bịch 1 ly'), 0),
       (select coalesce(jsonb_agg(b), '[]'::jsonb) from jsonb_array_elements(c.breakdown) b where b->>'name' <> 'Bịch 1 ly'),
       date '2026-11-17', '0068: bỏ bịch, túi tính theo đơn từ 17/11'
  from public.container_std_costs c
 where c.container = 'coc'
   and c.valid_from = (select max(x.valid_from) from public.container_std_costs x where x.org_id = c.org_id and x.container = 'coc' and x.valid_from < date '2026-11-17')
   and not exists (select 1 from public.container_std_costs x where x.org_id = c.org_id and x.container = 'coc' and x.valid_from = date '2026-11-17');

-- 2) Tính lại giá vốn đã chụp của dòng đơn từ 17/11 (chỉ dòng có giá vốn và đổi thật)
do $$
declare r record; v_new int;
begin
  for r in select l.id, l.order_id, l.unit_cost_vnd, o.business_date, l.product_id, coalesce(l.container, 'chai') c, l.sugar,
                  exists (select 1 from public.order_line_items i where i.order_line_id = l.id) cu
             from public.order_lines l join public.orders o on o.id = l.order_id
            where o.business_date >= date '2026-11-17' and l.unit_cost_vnd is not null loop
    v_new := case when r.cu then public._custom_unit_cost(r.id, r.business_date)
                  else public.fn_unit_cost_sugar(r.product_id, r.c, r.business_date, r.sugar) end;
    -- Chỉ sửa khi khác đúng phần túi đã cộng (350 đ); dòng lệch vì lý do khác giữ nguyên để không đổi số ngoài ý muốn
    if v_new is not null and r.unit_cost_vnd - v_new = 350 then
      update public.order_lines set unit_cost_vnd = v_new where id = r.id;
      insert into public.audit_log (actor_id, table_name, row_id, action, old_row, new_row)
      values (null, 'order_lines', r.id, 'cost_fix',
              jsonb_build_object('unit_cost_vnd', r.unit_cost_vnd, 'order_id', r.order_id),
              jsonb_build_object('unit_cost_vnd', v_new, 'reason', '0068: túi tính theo đơn từ 17/11'));
    end if;
  end loop;
end $$;

-- 3) Tiền túi của một đơn: số túi đã trừ kho × đơn giá túi ngày bán
create or replace function public._order_bag_cost(p_order uuid)
returns integer language sql stable security definer set search_path to 'public' as $fn$
  select coalesce(round(sum(-m.qty_delta * coalesce(c.cost_per_unit, 0))), 0)::int
    from stock_movements m
    join ingredients i on i.id = m.ingredient_id and i.code in ('tui', 'tui_2')
    left join lateral (select s.cost_per_unit from ingredient_std_costs s
                        where s.ingredient_id = i.id and s.valid_from <= m.business_date
                        order by s.valid_from desc limit 1) c on true
   where m.ref_table = 'orders' and m.ref_id = p_order and m.reason = 'sale_packaging'
$fn$;
revoke all on function public._order_bag_cost(uuid) from public, anon, authenticated;

-- 4) Báo cáo lãi gộp: giá vốn gồm tiền túi (đơn bán); đơn tặng thì vào tiền tặng
create or replace function public.fn_profit_report(p_outlet uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $fn$
declare r jsonb;
begin
  if not public.can_manage_outlet(p_outlet) then raise exception 'Bạn không có quyền xem báo cáo lãi của cơ sở này' using errcode = '42501'; end if;
  with o as (
    select id, business_date, total_vnd, is_gift, public._order_bag_cost(id) bag from orders
     where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to
  ), l as (
    select o.business_date, o.is_gift, x.product_id, coalesce(x.container, 'chai') as container, x.qty, x.line_total_vnd - x.discount_qty * x.discount_unit_vnd as line_total_vnd, x.unit_cost_vnd
      from order_lines x join o on o.id = x.order_id
  ), w as (
    select dc.business_date, dl.product_id, dl.waste_qty
      from day_closes dc join day_close_lines dl on dl.day_close_id = dc.id
     where dc.outlet_id = p_outlet and dc.is_current and dc.business_date between p_from and p_to and coalesce(dl.waste_qty, 0) > 0
    union all
    select de.business_date, el.product_id, el.waste_qty
      from day_ends de join day_end_lines el on el.day_end_id = de.id
     where de.outlet_id = p_outlet and de.status = 'active' and de.business_date between p_from and p_to and el.waste_qty > 0
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'revenue', (select coalesce(sum(total_vnd), 0) from o),
    'orders', (select count(*) from o),
    'parts', (select coalesce(sum(qty), 0) from l where not is_gift),
    'cogs', (select coalesce(sum(qty * unit_cost_vnd), 0) from l where not is_gift) + (select coalesce(sum(bag), 0) from o where not is_gift),
    'bag_cost', (select coalesce(sum(bag), 0) from o where not is_gift),
    'parts_no_cost', (select coalesce(sum(qty), 0) from l where not is_gift and unit_cost_vnd is null),
    'gift_qty', (select coalesce(sum(qty), 0) from l where is_gift),
    'gift_cost', (select coalesce(sum(qty * unit_cost_vnd), 0) from l where is_gift) + (select coalesce(sum(bag), 0) from o where is_gift),
    'waste_qty', (select coalesce(sum(waste_qty), 0) from w),
    'waste_cost', (select coalesce(sum(waste_qty * public.fn_unit_cost(product_id, 'chai', business_date)), 0) from w),
    'by_day', coalesce((select jsonb_agg(jsonb_build_object('d', d, 'revenue', rev, 'parts', parts, 'cogs', cogs) order by d) from (
        select o.business_date d, sum(o.total_vnd) rev,
               (select coalesce(sum(qty), 0) from l where l.business_date = o.business_date and not l.is_gift) parts,
               (select coalesce(sum(qty * unit_cost_vnd), 0) from l where l.business_date = o.business_date and not l.is_gift)
                 + coalesce(sum(o.bag) filter (where not o.is_gift), 0) cogs
          from o group by o.business_date) t), '[]'::jsonb),
    'by_product', coalesce((select jsonb_agg(jsonb_build_object('product_id', product_id, 'container', container, 'qty', qty, 'revenue', rev, 'cogs', cogs,
                                     'detail', public.fn_unit_cost_detail(product_id, container, p_to)) order by (rev - coalesce(cogs, 0)) desc) from (
        select product_id, container, sum(qty) qty, sum(line_total_vnd) rev, sum(qty * unit_cost_vnd) cogs
          from l where not is_gift group by product_id, container) t), '[]'::jsonb)
  ) into r;
  return r;
end $fn$;

-- 4b) Báo cáo lãi ròng theo tháng: như trên
create or replace function public.fn_net_report(p_outlet uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $fn$
declare
  v_org uuid; v_set jsonb; v_n int; v_start date; r jsonb;
begin
  if not public.can_manage_outlet(p_outlet) then raise exception 'Bạn không có quyền xem báo cáo lãi của cơ sở này' using errcode = '42501'; end if;
  select org_id, coalesce(settings, '{}'::jsonb) into v_org, v_set from outlets where id = p_outlet;
  v_n := greatest(1, coalesce((v_set->>'depr_months')::int, 12));
  v_start := nullif(v_set->>'depr_start', '')::date;
  with m as (
    select generate_series(date_trunc('month', p_from)::date, date_trunc('month', p_to)::date, interval '1 month')::date as mo
  ), o as (
    select id, date_trunc('month', business_date)::date mo, total_vnd, is_gift, public._order_bag_cost(id) bag from orders
     where outlet_id = p_outlet and status = 'active' and business_date >= date_trunc('month', p_from)::date
       and business_date < (date_trunc('month', p_to) + interval '1 month')::date
  ), l as (
    select o.mo, o.is_gift, x.qty, x.unit_cost_vnd from order_lines x join o on o.id = x.order_id
  ), w as (
    select date_trunc('month', dc.business_date)::date mo, dl.waste_qty, public.fn_unit_cost(dl.product_id, 'chai', dc.business_date) uc
      from day_closes dc join day_close_lines dl on dl.day_close_id = dc.id
     where dc.outlet_id = p_outlet and dc.is_current and coalesce(dl.waste_qty, 0) > 0
    union all
    select date_trunc('month', de.business_date)::date, el.waste_qty, public.fn_unit_cost(el.product_id, 'chai', de.business_date)
      from day_ends de join day_end_lines el on el.day_end_id = de.id
     where de.outlet_id = p_outlet and de.status = 'active' and el.waste_qty > 0
  ), e as (
    select x.id, x.amount_vnd, x.spent_on, c.group_code, c.code, c.name, c.sort_order,
           coalesce(x.period_from, date_trunc('month', x.spent_on)::date) pf,
           coalesce(x.period_to, x.period_from, date_trunc('month', x.spent_on)::date) pt
      from expenses x join expense_categories c on c.id = x.category_id
     where x.outlet_id = p_outlet and x.status = 'active'
  ), ox as (
    select m.mo, e.code, e.name, min(e.sort_order) so,
           sum(e.amount_vnd::numeric / ((extract(year from age(e.pt, e.pf)) * 12 + extract(month from age(e.pt, e.pf)) + 1))) amt
      from m join e on e.group_code = 'van_hanh' and m.mo between e.pf and e.pt
     group by m.mo, e.code, e.name
  ), dp as (
    select m.mo, sum(e.amount_vnd::numeric / v_n) amt
      from m join e on e.group_code = 'dau_tu'
       and m.mo >= greatest(date_trunc('month', e.spent_on)::date, coalesce(v_start, date_trunc('month', e.spent_on)::date))
       and m.mo < (greatest(date_trunc('month', e.spent_on)::date, coalesce(v_start, date_trunc('month', e.spent_on)::date)) + make_interval(months => v_n))::date
     group by m.mo
  )
  select jsonb_build_object(
    'depr_months', v_n, 'depr_start', v_start,
    'invest_total', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'dau_tu'),
    'invest_by_cat', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'amount', amt) order by amt desc) from (select name, sum(amount_vnd) amt from e where group_code = 'dau_tu' group by name) t), '[]'::jsonb),
    'opex_cats', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name) order by sort_order) from expense_categories
                            where org_id = v_org and group_code = 'van_hanh' and status = 'active' and parent_id is null), '[]'::jsonb),
    'months', coalesce((select jsonb_agg(jsonb_build_object(
        'month', m.mo,
        'revenue', (select coalesce(sum(total_vnd), 0) from o where o.mo = m.mo),
        'orders', (select count(*) from o where o.mo = m.mo),
        'parts', (select coalesce(sum(qty), 0) from l where l.mo = m.mo and not is_gift),
        'cogs', (select coalesce(sum(qty * unit_cost_vnd), 0) from l where l.mo = m.mo and not is_gift)
                + (select coalesce(sum(bag), 0) from o where o.mo = m.mo and not is_gift),
        'bag_cost', (select coalesce(sum(bag), 0) from o where o.mo = m.mo and not is_gift),
        'parts_no_cost', (select coalesce(sum(qty), 0) from l where l.mo = m.mo and not is_gift and unit_cost_vnd is null),
        'gift_qty', (select coalesce(sum(qty), 0) from l where l.mo = m.mo and is_gift),
        'gift_cost', (select coalesce(sum(qty * unit_cost_vnd), 0) from l where l.mo = m.mo and is_gift)
                     + (select coalesce(sum(bag), 0) from o where o.mo = m.mo and is_gift),
        'waste_qty', (select coalesce(sum(waste_qty), 0) from w where w.mo = m.mo),
        'waste_cost', (select coalesce(sum(waste_qty * uc), 0) from w where w.mo = m.mo),
        'opex', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'amount', round(amt)) order by so) from ox where ox.mo = m.mo), '[]'::jsonb),
        'opex_total', (select coalesce(round(sum(amt)), 0) from ox where ox.mo = m.mo),
        'depreciation', (select coalesce(round(sum(amt)), 0) from dp where dp.mo = m.mo),
        'cash', jsonb_build_object(
          'nguyen_lieu', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'nguyen_lieu' and date_trunc('month', spent_on)::date = m.mo),
          'vat_tu', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'vat_tu' and date_trunc('month', spent_on)::date = m.mo),
          'van_hanh', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'van_hanh' and date_trunc('month', spent_on)::date = m.mo),
          'dau_tu', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'dau_tu' and date_trunc('month', spent_on)::date = m.mo)),
        'historical_revenue', (select coalesce(sum(amount_vnd), 0) from historical_entries h where h.outlet_id = p_outlet and h.month = m.mo and h.kind = 'revenue')
      ) order by m.mo) from m), '[]'::jsonb)
  ) into r;
  return r;
end $fn$;

-- 5) Chi tiết giá vốn hàng đã bán (đơn không tặng) trong khoảng ngày [p_from, p_to]
--    total     = số đã chốt lúc bán (giá vốn món) + tiền túi = "Giá vốn hàng đã bán" của báo cáo cùng kỳ
--    by_product: theo món, chai/cốc; mỗi mức giá vốn một phần là một đoạn (kèm ngày đầu, ngày cuối, ít đường)
--    by_item:  nguyên liệu, syrup, bao bì tính lại từ công thức và đơn giá chuẩn tại ngày bán; mỗi mức giá một dòng
--    diff:     số đã chốt − số tính lại (công thức, đơn giá nhập sau ngày bán, làm tròn)
create or replace function public.fn_cogs_detail(p_outlet uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $fn$
declare r jsonb; v_org uuid;
begin
  if not public.can_manage_outlet(p_outlet) then raise exception 'Bạn không có quyền xem giá vốn của cơ sở này' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = p_outlet;
  with o as (
    select id, business_date d from orders
     where outlet_id = p_outlet and status = 'active' and not is_gift and business_date between p_from and p_to
  ), ln as (
    select l.id, o.d, l.product_id, coalesce(l.container, 'chai') c, l.sugar, l.qty, l.unit_cost_vnd st, l.buffet_combo_id,
           exists (select 1 from order_line_items i where i.order_line_id = l.id) cu,
           p.cost_syrup_ml ml
      from order_lines l join o on o.id = l.order_id join products p on p.id = l.product_id
  ), ok as (select * from ln where st is not null),
  -- thành phần tính lại của từng dòng: kind = nl (nguyên liệu, phụ liệu), syrup, pack
  comp as (
    select 'nl' kind, (it->>'ingredient_id')::uuid ing, null::text pname, ok.c, (it->>'qty')::numeric * ok.qty q,
           (it->>'cost_per_unit')::numeric p, ok.d
      from ok, lateral jsonb_array_elements(coalesce(public.fn_unit_cost_detail(ok.product_id, ok.c, ok.d)->'items', '[]'::jsonb)) it
     where not ok.cu
    union all
    select 'nl', li.ingredient_id, null, ok.c, li.qty * ok.qty,
           (select s.cost_per_unit from ingredient_std_costs s where s.org_id = v_org and s.ingredient_id = li.ingredient_id and s.valid_from <= ok.d order by s.valid_from desc limit 1), ok.d
      from ok join order_line_items li on li.order_line_id = ok.id where ok.cu
    union all
    select 'syrup', g.id, null, ok.c, (case when ok.sugar = 'less' then least(ok.ml, 20) else ok.ml end) * ok.qty,
           (select s.cost_per_unit from ingredient_std_costs s where s.org_id = v_org and s.ingredient_id = g.id and s.valid_from <= ok.d order by s.valid_from desc limit 1), ok.d
      from ok join ingredients g on g.org_id = v_org and g.code = 'syrup' where ok.ml > 0
    union all
    select 'pack', null, b->>'name', ok.c, ok.qty::numeric, (b->>'cost')::numeric, ok.d
      from ok, lateral (select k.breakdown from container_std_costs k where k.org_id = v_org and k.container = ok.c and k.valid_from <= ok.d
                          order by k.valid_from desc limit 1) kk, lateral jsonb_array_elements(kk.breakdown) b
  ), bag as (
    select i.code, i.name, -m.qty_delta n,
           (select s.cost_per_unit from ingredient_std_costs s where s.ingredient_id = i.id and s.valid_from <= m.business_date order by s.valid_from desc limit 1) p,
           m.business_date d
      from stock_movements m join o on o.id = m.ref_id
      join ingredients i on i.id = m.ingredient_id and i.code in ('tui', 'tui_2')
     where m.ref_table = 'orders' and m.reason = 'sale_packaging'
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'parts', (select coalesce(sum(qty), 0) from ln),
    'mon', (select coalesce(sum(qty * st), 0) from ok),
    'bag', (select coalesce(round(sum(n * coalesce(p, 0))), 0) from bag),
    'recomputed', (select coalesce(round(sum(q * coalesce(p, 0))), 0) from comp),
    'by_product', coalesce((select jsonb_agg(jsonb_build_object('product_id', product_id, 'container', c, 'custom', cu, 'qty', qty, 'amount', amt, 'segments', segs)
                                     order by amt desc) from (
        select product_id, c, cu, sum(qty) qty, sum(qty * st) amt,
               jsonb_agg(jsonb_build_object('unit', st, 'qty', qty, 'less', less, 'first', first, 'last', last) order by first, st) segs
          from (select product_id, c, cu, case when cu then null else st end st0, st, sugar = 'less' less,
                       sum(qty) qty, min(d) first, max(d) last
                  from ok group by product_id, c, cu, case when cu then null else st end, st, sugar = 'less') s
         group by product_id, c, cu) t), '[]'::jsonb),
    'by_item', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'ingredient_id', ing, 'name', nm, 'unit', un, 'price', p,
                                       'qty', q, 'amount', round(q * coalesce(p, 0)), 'first', first, 'last', last) order by kind, nm, first) from (
        select comp.kind, comp.ing, coalesce(i.name, comp.pname || case when comp.c = 'coc' then ' (cốc)' else ' (chai)' end) nm,
               coalesce(i.unit, 'cái') un, comp.p, sum(comp.q) q, min(comp.d) first, max(comp.d) last
          from comp left join ingredients i on i.id = comp.ing
         group by comp.kind, comp.ing, coalesce(i.name, comp.pname || case when comp.c = 'coc' then ' (cốc)' else ' (chai)' end), coalesce(i.unit, 'cái'), comp.p) t), '[]'::jsonb),
    'bags', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'price', p, 'qty', n, 'amount', round(n * coalesce(p, 0)), 'first', first, 'last', last) order by code, first) from (
        select code, name, p, sum(n) n, min(d) first, max(d) last from bag group by code, name, p) t), '[]'::jsonb),
    'no_cost', coalesce((select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty, 'first', first, 'last', last)) from (
        select product_id, sum(qty) qty, min(d) first, max(d) last from ln where st is null group by product_id) t), '[]'::jsonb),
    'gift_note', (select jsonb_build_object('orders', count(*)) from orders where outlet_id = p_outlet and status = 'active' and is_gift and business_date between p_from and p_to)
  ) into r;
  return r;
end $fn$;
revoke all on function public.fn_cogs_detail(uuid, date, date) from public, anon;
grant execute on function public.fn_cogs_detail(uuid, date, date) to authenticated;
