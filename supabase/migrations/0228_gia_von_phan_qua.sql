-- 0228 · Giá vốn một phần quà: 5.000 đ, từ 24/12/2026
-- Vì sao: Tùng 28/12/2026 08:25: "giá mỗi phần quà tặng dịp này là 5000 đ / phần. Tôi muốn tính phần này vào việc tính lãi của ngày, tuần, tháng".
-- Cách tính đã có từ 0208: _order_bag_cost cộng túi và quà của từng đơn vào giá vốn (fn_profit_report, fn_net_report, fn_cogs_detail),
--   lấy giá hiệu lực ở ngày bán. Trước 0228 chưa có giá nên quà đang tính 0 đ; có giá thì mọi đơn có quà từ 24/12 tự tính lại.
-- Dịp sau giá khác: thêm dòng mới có valid_from là ngày bắt đầu, không sửa dòng này.
-- Kiểm thử: tests/db/t_208_tang_qua_moi_don.sql
insert into public.ingredient_std_costs (org_id, ingredient_id, cost_per_unit, valid_from, note)
select i.org_id, i.id, 5000, date '2026-12-24', 'Tùng 28/12/2026: 5.000 đ một phần quà' from public.ingredients i
 where i.code = 'phan_qua'
   and not exists (select 1 from public.ingredient_std_costs s where s.ingredient_id = i.id and s.valid_from = date '2026-12-24');

-- Tùng 28/12/2026 08:42 duyệt thiết kế TQ07–TQ10: dưới Giá vốn hàng đã bán có dòng "Gồm quà tặng · N phần".
-- fn_profit_report và từng tháng của fn_net_report trả thêm gift_pack_qty, gift_pack_cost (đã nằm trong cogs và bag_cost, không trừ thêm).
-- Đơn đánh dấu Tặng không tính ở đây: quà của đơn đó nằm trong gift_cost (Hao hụt) như túi đựng.
create or replace function public._order_gift_cost(p_order uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(round(sum(-m.qty_delta * coalesce(c.cost_per_unit, 0))), 0)::int
    from stock_movements m
    join ingredients i on i.id = m.ingredient_id and i.code = 'phan_qua'
    left join lateral (select s.cost_per_unit from ingredient_std_costs s
                        where s.ingredient_id = i.id and s.valid_from <= m.business_date
                        order by s.valid_from desc limit 1) c on true
   where m.ref_table = 'orders' and m.ref_id = p_order and m.reason = 'sale_packaging'
$$;
revoke all on function public._order_gift_cost(uuid) from public, anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn);
begin
  if (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 then
    raise exception 'không vá được % (0228): %', p_fn, left(p_old, 60);
  end if;
  execute replace(v_def, p_old, p_new);
end $$;

select pg_temp.patch(f, 'public._order_bag_cost(id) bag from orders',
  'public._order_bag_cost(id) bag, gift_packs, case when gift_packs = 1 then public._order_gift_cost(id) else 0 end pack_cost from orders')
  from unnest(array['public.fn_profit_report(uuid, date, date)', 'public.fn_net_report(uuid, date, date)']::regprocedure[]) f;
select pg_temp.patch('public.fn_profit_report(uuid, date, date)', $o$    'bag_cost', (select coalesce(sum(bag), 0) from o where not is_gift),$o$,
$n$    'bag_cost', (select coalesce(sum(bag), 0) from o where not is_gift),
    'gift_pack_qty', (select coalesce(sum(gift_packs), 0) from o where not is_gift),
    'gift_pack_cost', (select coalesce(sum(pack_cost), 0) from o where not is_gift),$n$);
select pg_temp.patch('public.fn_net_report(uuid, date, date)', $o$        'bag_cost', (select coalesce(sum(bag), 0) from o where o.mo = m.mo and not is_gift),$o$,
$n$        'bag_cost', (select coalesce(sum(bag), 0) from o where o.mo = m.mo and not is_gift),
        'gift_pack_qty', (select coalesce(sum(gift_packs), 0) from o where o.mo = m.mo and not is_gift),
        'gift_pack_cost', (select coalesce(sum(pack_cost), 0) from o where o.mo = m.mo and not is_gift),$n$);
