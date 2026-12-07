-- 0078 · Cọc mặt bằng tách khỏi Đầu tư thiết bị, sang nhóm mới "Khác" (Tùng 07/12/2026, ghi ở docs/Thong_tin_cung_cap.md)
--   Tùng chọn: thêm nhóm thứ 5 "Khác" ngang 4 nhóm; trong đó có loại riêng "Cọc mặt bằng".
--   Cọc vẫn không trừ vào lãi tháng nào, vẫn cộng vào vốn bỏ ra ban đầu (khi tính hoàn vốn).
-- Thay đổi (chỉ thêm, không xóa dữ liệu):
--   1) expense_categories.group_code nhận thêm 'khac'.
--   2) Loại mới khac_coc_mat_bang "Cọc mặt bằng" (nhóm khac, counts_in_period_pnl = false, depreciable = false).
--      Loại cũ dt_coc_mat_bang (0076) chuyển retired, đóng valid_to; không xóa vì khoản chi cũ còn trỏ tới.
--   3) Mọi khoản chi đang hiệu lực ở loại cũ chuyển sang loại mới: đảo khoản cũ + ghi khoản mới (giữ ngày, tiền, tên, ghi chú).
--   4) fn_net_report: vốn bỏ ra ban đầu (invest_total) = đầu tư thiết bị + nhóm Khác không tính vào lãi; deposit_total gồm cọc ở nhóm Khác;
--      khấu hao vẫn chỉ tính đầu tư có khấu hao; cash thêm 'khac'.
--   5) v_daily_pnl_groups thêm cột khac (cuối view) = nhóm Khác không tính vào lãi; cột cũ giữ nguyên nghĩa.
-- Kiểm thử: tests/db/t_20_coc_mat_bang.sql (sửa theo 0078)

alter table public.expense_categories drop constraint if exists expense_categories_group_code_check;
alter table public.expense_categories add constraint expense_categories_group_code_check
  check (group_code in ('nguyen_lieu', 'vat_tu', 'dau_tu', 'van_hanh', 'khac'));

insert into public.expense_categories (org_id, code, name, group_code, example_text, counts_in_period_pnl, legacy_category, sort_order, valid_from, depreciable)
select o.org_id, 'khac_coc_mat_bang', 'Cọc mặt bằng', 'khac', 'vd: cọc thuê, cọc giữ chỗ (nhận lại khi hết thuê)', false, 'khac', 120, date '2026-10-01', false
  from (select distinct org_id from public.expense_categories) o
 where not exists (select 1 from public.expense_categories c where c.org_id = o.org_id and c.code = 'khac_coc_mat_bang' and c.valid_to is null);

do $$
declare r record; v_to uuid;
begin
  for r in select e.*, c.org_id from public.expenses e join public.expense_categories c on c.id = e.category_id
            where e.status = 'active' and c.code = 'dt_coc_mat_bang' loop
    select id into v_to from public.expense_categories where org_id = r.org_id and code = 'khac_coc_mat_bang' and valid_to is null;
    perform public.fn_reverse_expense_inner(r.id, 'Đổi loại chi: Cọc mặt bằng sang nhóm Khác');
    insert into public.expenses (outlet_id, spent_on, category, amount_vnd, note, source, category_id, item_name, period_from, period_to, replaces_id, created_by)
    values (r.outlet_id, r.spent_on, 'khac', r.amount_vnd, r.note, r.source, v_to, r.item_name, null, null, r.id, r.created_by);
  end loop;
end $$;

update public.expense_categories set status = 'retired', valid_to = public.vn_today()
 where code = 'dt_coc_mat_bang' and valid_to is null;

create or replace view public.v_daily_pnl_groups with (security_invoker = true) as
with s as (select outlet_id, business_date, revenue_vnd from public.v_daily_sales),
e as (
  select outlet_id, business_date,
         sum(amount_vnd) filter (where group_code = 'nguyen_lieu')::int as nguyen_lieu,
         sum(amount_vnd) filter (where group_code = 'vat_tu')::int as vat_tu,
         sum(amount_vnd) filter (where group_code = 'van_hanh')::int as van_hanh,
         sum(amount_vnd) filter (where group_code = 'dau_tu')::int as dau_tu,
         sum(amount_vnd) filter (where group_code = 'khac' and not counts_in_period_pnl)::int as khac
    from public.v_daily_expenses_by_group group by 1, 2),
h as (
  select outlet_id, month as business_date,
         sum(amount_vnd) filter (where kind = 'revenue')::int as revenue_vnd,
         sum(amount_vnd) filter (where kind <> 'revenue' and category = 'nhap_hang')::int as nguyen_lieu,
         sum(amount_vnd) filter (where kind <> 'revenue' and category <> 'nhap_hang')::int as van_hanh
    from public.historical_entries group by 1, 2)
select coalesce(s.outlet_id, e.outlet_id, h.outlet_id) as outlet_id,
       coalesce(s.business_date, e.business_date, h.business_date) as business_date,
       coalesce(s.revenue_vnd, 0) + coalesce(h.revenue_vnd, 0) as revenue_vnd,
       coalesce(e.nguyen_lieu, 0) + coalesce(h.nguyen_lieu, 0) as nguyen_lieu,
       coalesce(e.vat_tu, 0) as vat_tu,
       coalesce(e.van_hanh, 0) + coalesce(h.van_hanh, 0) as van_hanh,
       coalesce(e.dau_tu, 0) as dau_tu,
       (h.outlet_id is not null) as has_historical,
       coalesce(e.khac, 0) as khac
from s
full join e on e.outlet_id = s.outlet_id and e.business_date = s.business_date
full join h on h.outlet_id = coalesce(s.outlet_id, e.outlet_id) and h.business_date = coalesce(s.business_date, e.business_date);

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
    select x.id, x.amount_vnd, x.spent_on, c.group_code, c.code, c.name, c.sort_order, c.depreciable, c.counts_in_period_pnl,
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
      from m join e on e.group_code = 'dau_tu' and e.depreciable
       and m.mo >= greatest(date_trunc('month', e.spent_on)::date, coalesce(v_start, date_trunc('month', e.spent_on)::date))
       and m.mo < (greatest(date_trunc('month', e.spent_on)::date, coalesce(v_start, date_trunc('month', e.spent_on)::date)) + make_interval(months => v_n))::date
     group by m.mo
  )
  select jsonb_build_object(
    'depr_months', v_n, 'depr_start', v_start,
    -- Vốn bỏ ra ban đầu = đầu tư thiết bị + khoản nhóm Khác không tính vào lãi (cọc mặt bằng) (0078)
    'invest_total', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'dau_tu' or (group_code = 'khac' and not counts_in_period_pnl)),
    'invest_depr_total', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'dau_tu' and depreciable),
    'deposit_total', (select coalesce(sum(amount_vnd), 0) from e where (group_code = 'dau_tu' and not depreciable) or (group_code = 'khac' and not counts_in_period_pnl)),
    'invest_by_cat', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'amount', amt) order by amt desc) from (select name, sum(amount_vnd) amt from e
        where group_code = 'dau_tu' or (group_code = 'khac' and not counts_in_period_pnl) group by name) t), '[]'::jsonb),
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
          'dau_tu', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'dau_tu' and date_trunc('month', spent_on)::date = m.mo),
          'khac', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'khac' and date_trunc('month', spent_on)::date = m.mo)),
        'historical_revenue', (select coalesce(sum(amount_vnd), 0) from historical_entries h where h.outlet_id = p_outlet and h.month = m.mo and h.kind = 'revenue')
      ) order by m.mo) from m), '[]'::jsonb)
  ) into r;
  return r;
end $fn$;
