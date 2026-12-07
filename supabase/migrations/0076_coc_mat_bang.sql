-- 0076 · Cọc mặt bằng là tiền đầu tư ban đầu, không tính vào lãi tháng nào, không chia cho các tháng, sau này được nhận lại
--        (Tùng 07/12/2026, ghi ở docs/Thong_tin_cung_cap.md)
--   1) expense_categories.depreciable (mặc định true). Loại đầu tư có depreciable = false không bị khấu hao (chia tháng).
--   2) Loại mới "Cọc mặt bằng" (dt_coc_mat_bang) trong nhóm đầu tư, depreciable = false.
--   3) fn_net_report: khấu hao chỉ tính loại depreciable; thêm invest_depr_total (phần khấu hao) và deposit_total (cọc).
--      invest_total vẫn là toàn bộ tiền đầu tư ban đầu, gồm cọc.
--   4) Chuyển các khoản cọc mặt bằng đang ở loại vận hành "Mặt bằng" sang loại mới (đảo khoản cũ + ghi khoản mới, giữ ngày, tiền, tên):
--      Phan Văn Hớn 29/10 "Cọc mặt bằng" 5.000.000 đ; Tân Phú 01/12 "Cọc mặt bằng" 2.500.000 đ và "Cọc giữ chỗ mặt bằng" 500.000 đ.
-- Không xóa dữ liệu.

alter table public.expense_categories add column if not exists depreciable boolean not null default true;
comment on column public.expense_categories.depreciable is 'Loại đầu tư có khấu hao (chia đều cho các tháng) hay không. false = cọc, nhận lại sau (0076)';

insert into public.expense_categories (org_id, code, name, group_code, example_text, counts_in_period_pnl, legacy_category, sort_order, valid_from, parent_id, depreciable)
select p.org_id, 'dt_coc_mat_bang', 'Cọc mặt bằng', 'dau_tu', 'vd: cọc thuê, cọc giữ chỗ (nhận lại khi hết thuê)', false, 'khac', 56, date '2026-10-01', p.id, false
  from public.expense_categories p
 where p.code = 'dau_tu' and p.valid_to is null
   and not exists (select 1 from public.expense_categories c where c.org_id = p.org_id and c.code = 'dt_coc_mat_bang' and c.valid_to is null);

do $$
declare r record; v_to uuid;
begin
  for r in select e.*, c.org_id from public.expenses e
             join public.expense_categories c on c.id = e.category_id
             join public.outlets o on o.id = e.outlet_id
            where e.status = 'active' and c.code = 'mat_bang'
              and ((o.name = 'Phan Văn Hớn' and e.spent_on = date '2026-10-29' and e.item_name = 'Cọc mặt bằng' and e.amount_vnd = 5000000)
                or (o.name = 'Tân Phú' and e.spent_on = date '2026-12-01' and e.item_name = 'Cọc mặt bằng' and e.amount_vnd = 2500000)
                or (o.name = 'Tân Phú' and e.spent_on = date '2026-12-01' and e.item_name = 'Cọc giữ chỗ mặt bằng' and e.amount_vnd = 500000)) loop
    select id into v_to from public.expense_categories where org_id = r.org_id and code = 'dt_coc_mat_bang' and valid_to is null;
    perform public.fn_reverse_expense_inner(r.id, 'Đổi loại chi: Cọc mặt bằng (đầu tư ban đầu, không khấu hao)');
    insert into public.expenses (outlet_id, spent_on, category, amount_vnd, note, source, category_id, item_name, period_from, period_to, replaces_id, created_by)
    values (r.outlet_id, r.spent_on, 'khac', r.amount_vnd, r.note, r.source, v_to, r.item_name, null, null, r.id, r.created_by);
  end loop;
end $$;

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
    select x.id, x.amount_vnd, x.spent_on, c.group_code, c.code, c.name, c.sort_order, c.depreciable,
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
    'invest_total', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'dau_tu'),
    'invest_depr_total', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'dau_tu' and depreciable),
    'deposit_total', (select coalesce(sum(amount_vnd), 0) from e where group_code = 'dau_tu' and not depreciable),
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
