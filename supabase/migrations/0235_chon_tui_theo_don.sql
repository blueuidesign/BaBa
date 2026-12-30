-- 0235 · Chọn túi 1 ly, túi 2 ly, túi giữ nhiệt theo từng đơn
-- Vì sao: Tùng 30/12/2026 11:05 (túi giữ nhiệt, mặc định 0, 10.000 đ một túi, "tính vào chi phí của đơn, không phải chi phí của món"),
--   13:05 (chọn cả túi 1 ly, 2 ly), 14:01 duyệt thiết kế GN01–GN08 và quy tắc T1–T7 (docs/phan-tich/Thiet_ke_tui_giu_nhiet_v0.1.md).
-- Thay đổi:
--   1) Vật tư "Túi giữ nhiệt lớn" có mã cố định tui_giu_nhiet, giá chuẩn 10.000 đ. Giá có hiệu lực từ 23/12 để đơn ghi bù 7 ngày cũng có giá;
--      đơn đã ghi trước migration không có túi này nên không đổi.
--   2) orders.bag_1, bag_2, bag_cool: số túi của đơn. null = đơn trước 0235 hoặc đơn bổ sung cuối ngày, túi trừ theo cách tự tính cũ.
--   3) fn_post_order, fn_edit_order nhận bag_1, bag_2, bag_cool. App không gửi: đơn mới tự tính (số phần chia 2 ra túi 2 ly, lẻ thì 1 túi 1 ly, giữ nhiệt 0);
--      sửa đơn thì giữ số cũ, trừ khi số phần đã đổi (túi 1, 2 ly tính lại, giữ nhiệt giữ nguyên). Đơn 1 phần không có túi 2 ly.
--   4) Tiền túi giữ nhiệt nằm trong tiền túi (_order_bag_cost, fn_cogs_detail) nên vào Giá vốn; đơn Tặng thì vào Hao hụt như túi cũ.
--      Báo cáo có thêm cool_bag_qty, cool_bag_cost: phần túi giữ nhiệt nằm trong giá vốn của kỳ.
--   5) fn_order_bags(đơn): số túi đã trừ kho thật, dùng cho màn Chi tiết đơn, đúng cả với đơn cũ. Tiền chỉ trả cho chủ, admin.
-- Kiểm thử: tests/db/t_235_tui_theo_don.sql

update public.ingredients set code = 'tui_giu_nhiet' where code = 'u_071dfe75' and name = 'Túi giữ nhiệt lớn';
insert into public.ingredients (org_id, code, name, grp, purchase_unit, unit, purchase_factor, kind, default_min_qty, sort_order)
select o.id, 'tui_giu_nhiet', 'Túi giữ nhiệt lớn', 'packaging', 'cai', 'cai', 1, 'purchased', 0, 90 from public.orgs o
 where not exists (select 1 from public.ingredients c where c.org_id = o.id and c.code = 'tui_giu_nhiet');
insert into public.ingredient_std_costs (org_id, ingredient_id, cost_per_unit, valid_from, note)
select i.org_id, i.id, 10000, date '2026-12-23', 'Tùng 30/12/2026: 10.000 đ một túi' from public.ingredients i
 where i.code = 'tui_giu_nhiet' and not exists (select 1 from public.ingredient_std_costs s where s.ingredient_id = i.id);

alter table public.orders
  add column if not exists bag_1 smallint check (bag_1 between 0 and 99),
  add column if not exists bag_2 smallint check (bag_2 between 0 and 99),
  add column if not exists bag_cool smallint check (bag_cool between 0 and 99);
comment on column public.orders.bag_1 is 'Số túi 1 ly của đơn (0235); null = đơn cũ, trừ kho theo cách tự tính';
comment on column public.orders.bag_2 is 'Số túi 2 ly của đơn (0235); null = đơn cũ, trừ kho theo cách tự tính';
comment on column public.orders.bag_cool is 'Số túi giữ nhiệt của đơn (0235); null = đơn cũ, không có';

create or replace function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn);
begin
  if (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 then
    raise exception 'không vá được % (0235): %', p_fn, left(p_old, 60);
  end if;
  execute replace(v_def, p_old, p_new);
end $$;

/** Ghi số túi vào đơn vừa tạo, trước khi trừ kho. Chỉ hàm khác gọi. p: dữ liệu app gửi; card_ref là đơn đang được sửa. */
create or replace function public._set_order_bags(p_order uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v orders; v_ref orders; v_parts int; v_same boolean := false; v_1 int; v_2 int; v_c int;
begin
  select * into v from orders where id = p_order;
  if v.channel = 'aggregate' then return; end if;
  select coalesce(sum(qty), 0) into v_parts from order_lines where order_id = p_order;
  if nullif(p->>'card_ref', '') is not null then
    select * into v_ref from orders where id = (p->>'card_ref')::uuid and outlet_id = v.outlet_id;
    v_same := v_ref.id is not null and v_parts = (select coalesce(sum(qty), 0) from order_lines where order_id = v_ref.id);
  end if;
  v_1 := coalesce(nullif(p->>'bag_1', '')::int, case when v_same then v_ref.bag_1 end, v_parts % 2);
  v_2 := coalesce(nullif(p->>'bag_2', '')::int, case when v_same then v_ref.bag_2 end, v_parts / 2);
  v_c := coalesce(nullif(p->>'bag_cool', '')::int, v_ref.bag_cool, 0);
  if v_1 not between 0 and 99 or v_2 not between 0 and 99 or v_c not between 0 and 99 then
    raise exception 'Số túi mỗi loại của một đơn phải từ 0 tới 99. Sửa lại số rồi lưu.' using errcode = 'P0001';
  end if;
  if v_2 > 0 and v_parts < 2 then
    raise exception 'Đơn 1 ly không dùng túi 2 ly. Chọn túi 1 ly rồi lưu lại.' using errcode = 'P0001';
  end if;
  update orders set bag_1 = v_1, bag_2 = v_2, bag_cool = v_c where id = p_order;
end $$;
revoke all on function public._set_order_bags(uuid, jsonb) from public, anon, authenticated;

select pg_temp.patch('public.fn_post_order(jsonb)',
  $o$  if public.outlet_deduct_on_sale(v_outlet) then perform public._apply_sale_stock(v_id); end if;$o$,
  $n$  perform public._set_order_bags(v_id, p);  -- 0235
  if public.outlet_deduct_on_sale(v_outlet) then perform public._apply_sale_stock(v_id); end if;$n$);

select pg_temp.patch('public._apply_sale_stock(uuid)',
  $o$    select v.outlet_id, i.id, -(case i.code when 'tui_2' then v_parts / 2 else v_parts % 2 end), 'sale_packaging', 'orders', v.id, v.business_date
      from ingredients i
     where i.org_id = v_org and i.code in ('tui', 'tui_2')
       and (case i.code when 'tui_2' then v_parts / 2 else v_parts % 2 end) > 0;$o$,
  $n$    select v.outlet_id, i.id, -b.n, 'sale_packaging', 'orders', v.id, v.business_date
      from ingredients i
      join (values ('tui', coalesce(v.bag_1, v_parts % 2)), ('tui_2', coalesce(v.bag_2, v_parts / 2)), ('tui_giu_nhiet', coalesce(v.bag_cool, 0))) b(code, n) on b.code = i.code
     where i.org_id = v_org and b.n > 0;$n$);

select pg_temp.patch('public.fn_edit_order(uuid, jsonb, text)', $o$'gift_packs', p->>'gift_packs',$o$,
  $n$'gift_packs', p->>'gift_packs', 'bag_1', p->>'bag_1', 'bag_2', p->>'bag_2', 'bag_cool', p->>'bag_cool',$n$);
select pg_temp.patch('public.fn_move_orders(uuid[], date)', 'card_returned, gift_packs)', 'card_returned, gift_packs, bag_1, bag_2, bag_cool)');
select pg_temp.patch('public.fn_move_orders(uuid[], date)', 'v.card_returned, v.gift_packs)', 'v.card_returned, v.gift_packs, v.bag_1, v.bag_2, v.bag_cool)');
select pg_temp.patch('public._order_snapshot(uuid)', $o$'gift_packs', o.gift_packs,$o$,
  $n$'gift_packs', o.gift_packs, 'bag_1', o.bag_1, 'bag_2', o.bag_2, 'bag_cool', o.bag_cool,$n$);

-- Tiền túi
select pg_temp.patch(f, $o$i.code in ('tui', 'tui_2')$o$, $n$i.code in ('tui', 'tui_2', 'tui_giu_nhiet')$n$)
  from unnest(array['public._order_bag_cost(uuid)', 'public.fn_cogs_detail(uuid, date, date)']::regprocedure[]) f;

/** Tiền riêng túi giữ nhiệt của một đơn, đã nằm trong _order_bag_cost. */
create or replace function public._order_cool_cost(p_order uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(round(sum(-m.qty_delta * coalesce(public._std_unit_cost(m.ingredient_id, m.business_date), 0))), 0)::int
    from stock_movements m join ingredients i on i.id = m.ingredient_id and i.code = 'tui_giu_nhiet'
   where m.ref_table = 'orders' and m.ref_id = p_order and m.reason = 'sale_packaging'
$$;
revoke all on function public._order_cool_cost(uuid) from public, anon, authenticated;

select pg_temp.patch(f, 'public._order_bag_cost(id) bag,', 'public._order_bag_cost(id) bag, bag_cool, case when bag_cool > 0 then public._order_cool_cost(id) else 0 end cool_cost,')
  from unnest(array['public.fn_profit_report(uuid, date, date)', 'public.fn_net_report(uuid, date, date)']::regprocedure[]) f;
select pg_temp.patch('public.fn_profit_report(uuid, date, date)', $o$    'gift_pack_qty', (select$o$,
  $n$    'cool_bag_qty', (select coalesce(sum(bag_cool), 0) from o where not is_gift),
    'cool_bag_cost', (select coalesce(sum(cool_cost), 0) from o where not is_gift),
    'gift_pack_qty', (select$n$);
select pg_temp.patch('public.fn_net_report(uuid, date, date)', $o$        'gift_pack_qty', (select$o$,
  $n$        'cool_bag_qty', (select coalesce(sum(bag_cool), 0) from o where o.mo = m.mo and not is_gift),
        'cool_bag_cost', (select coalesce(sum(cool_cost), 0) from o where o.mo = m.mo and not is_gift),
        'gift_pack_qty', (select$n$);

/** Túi đã trừ kho của một đơn: [{code, qty, vnd}], đúng cả với đơn trước 0235. vnd chỉ có khi người xem là chủ hoặc admin. */
create or replace function public.fn_order_bags(p_order uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null or not public.can_access_outlet(o.outlet_id) then null else coalesce(
    (select jsonb_agg(jsonb_build_object('code', b.code, 'qty', b.n, 'vnd', case when public.can_manage_outlet(o.outlet_id) then b.vnd end) order by b.so)
       from (select i.code, -sum(m.qty_delta) n, round(sum(-m.qty_delta * coalesce(public._std_unit_cost(i.id, m.business_date), 0)))::int vnd,
                    min(case i.code when 'tui_2' then 1 when 'tui' then 2 else 3 end) so
               from stock_movements m join ingredients i on i.id = m.ingredient_id and i.code in ('tui', 'tui_2', 'tui_giu_nhiet')
              where m.ref_table = 'orders' and m.ref_id = o.id and m.reason = 'sale_packaging' group by i.code) b), '[]'::jsonb) end
    from orders o where o.id = p_order
$$;
revoke all on function public.fn_order_bags(uuid) from public, anon;
grant execute on function public.fn_order_bags(uuid) to authenticated;
