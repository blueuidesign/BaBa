-- 0208 · Tặng mỗi đơn một phần quà
-- Vì sao: Tùng 23/12/2026 22:24: "làm chương trình tặng quà cho mỗi đơn … Bắt đầu chạy chương trình từ mai, có thể thiết lập ngày kết thúc và ngày bắt đầu".
--   Tùng 22:36 duyệt thiết kế TQ01–TQ06 và quy tắc Q1–Q6 (docs/phan-tich/Thiet_ke_tang_qua_moi_don_v0.1.md).
-- Thay đổi:
--   1) org_cash_settings.gift_from, gift_to: khoảng ngày bán được tặng, tính cả hai đầu; gift_from trống = không có chương trình, gift_to trống = chạy tiếp.
--      Đặt một lần cả hai ngày qua fn_set_org_setting, khóa 'cash.gift_range', giá trị 'YYYY-MM-DD..YYYY-MM-DD' (bỏ trống vế sau được).
--   2) Vật tư "Phần quà" (mã phan_qua). Đơn có quà trừ 1, ghi lý do sale_packaging như túi đựng; hủy, sửa, đổi ngày đơn thì kho theo như mọi dòng kho của đơn.
--   3) orders.gift_packs: null = ngoài chương trình, 0 = không tặng, 1 = đã tặng. fn_post_order nhận gift_packs; app cũ không gửi thì tính 1 phần.
--      Đơn bổ sung cuối ngày (aggregate) không có quà. Đơn đánh dấu Tặng vẫn có quà.
--   4) Giá vốn quà nằm trong giá vốn đơn, cùng chỗ với túi (_order_bag_cost, fn_cogs_detail). Chưa có giá thì tính 0 đ.
--   5) fn_gift_program(cơ sở): màn Rà soát đơn đọc khoảng ngày.
-- Kiểm thử: tests/db/t_208_tang_qua_moi_don.sql

alter table public.org_cash_settings add column if not exists gift_from date, add column if not exists gift_to date;
do $$ begin
  alter table public.org_cash_settings add constraint org_cash_settings_gift_range_check check (gift_to is null or gift_to >= gift_from);
exception when duplicate_object then null; end $$;
comment on column public.org_cash_settings.gift_from is 'Tặng quà mỗi đơn từ ngày bán này (0208); trống = không có chương trình';
comment on column public.org_cash_settings.gift_to is 'Ngày bán cuối còn tặng quà (0208); trống = chạy tới khi đặt';

alter table public.orders add column if not exists gift_packs smallint check (gift_packs in (0, 1));
comment on column public.orders.gift_packs is 'Số phần quà tặng kèm đơn (0208): null = ngoài chương trình, 0 = không tặng, 1 = đã tặng. Khác is_gift (đơn cho không)';

insert into public.ingredients (org_id, code, name, grp, purchase_unit, unit, purchase_factor, kind, default_min_qty, sort_order, storage_note)
select o.id, 'phan_qua', 'Phần quà', 'packaging', 'cai', 'cai', 1, 'purchased', 0, 56, 'Mỗi đơn trong chương trình tặng quà dùng 1 phần.' from public.orgs o
 where not exists (select 1 from public.ingredients c where c.org_id = o.id and c.code = 'phan_qua');

/** Vá một đoạn của hàm đang chạy; đoạn cũ phải có đúng một chỗ. Chỉ dùng trong migration này. */
create or replace function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn);
begin
  if (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 then
    raise exception 'không vá được % (0208): %', p_fn, left(p_old, 60);
  end if;
  execute replace(v_def, p_old, p_new);
end $$;

/**
 * Ghi số phần quà của một đơn vừa tạo và trừ kho. Chỉ hàm khác gọi.
 * p_sent: số app gửi (trống = app không gửi). p_ref: đơn đang được sửa; sửa đơn thì giữ như đơn cũ khi app không gửi,
 * và đơn cũ từng thuộc chương trình vẫn sửa được số quà dù chương trình đã hết hay đổi ngày.
 */
create or replace function public._post_gift_pack(p_order uuid, p_sent text, p_ref uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v orders; v_in boolean; v_old smallint; v_n int;
begin
  select * into v from orders where id = p_order;
  if v.channel = 'aggregate' then return; end if;
  select coalesce(v.business_date >= c.gift_from and (c.gift_to is null or v.business_date <= c.gift_to), false) into v_in
    from outlets t join org_cash_settings c on c.org_id = t.org_id where t.id = v.outlet_id;
  if p_ref is not null then select o.gift_packs into v_old from orders o where o.id = p_ref and o.outlet_id = v.outlet_id; end if;
  if not coalesce(v_in, false) and v_old is null then return; end if;
  v_n := coalesce(nullif(p_sent, '')::int, v_old, case when p_ref is null then 1 end);
  if v_n is null then return; end if;
  if v_n not in (0, 1) then raise exception 'Mỗi đơn chỉ tặng 0 hoặc 1 phần quà. Tải lại app rồi lưu lại.' using errcode = 'P0001'; end if;
  update orders set gift_packs = v_n where id = p_order;
  if v_n = 0 then return; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select v.outlet_id, i.id, -v_n, 'sale_packaging', 'orders', v.id, v.business_date
    from outlets t join ingredients i on i.org_id = t.org_id and i.code = 'phan_qua' where t.id = v.outlet_id;
  if not found then raise exception 'Chưa có mặt hàng Phần quà trong kho nên không trừ được. Báo admin.' using errcode = 'P0001'; end if;
end $$;
revoke all on function public._post_gift_pack(uuid, text, uuid) from public, anon, authenticated;

select pg_temp.patch('public.fn_post_order(jsonb)', $o$  perform public._card_stock(v_id, v_ret);$o$,
$n$  perform public._card_stock(v_id, v_ret);
  perform public._post_gift_pack(v_id, p->>'gift_packs', nullif(p->>'card_ref', '')::uuid);  -- 0208$n$);
select pg_temp.patch('public.fn_edit_order(uuid, jsonb, text)', $o$'card_ref', v.id,$o$, $n$'card_ref', v.id, 'gift_packs', p->>'gift_packs',$n$);
select pg_temp.patch('public.fn_move_orders(uuid[], date)', $o$card_unit_vnd, card_returned)$o$, $n$card_unit_vnd, card_returned, gift_packs)$n$);
select pg_temp.patch('public.fn_move_orders(uuid[], date)', $o$v.card_unit_vnd, v.card_returned)$o$, $n$v.card_unit_vnd, v.card_returned, v.gift_packs)$n$);
select pg_temp.patch('public._order_snapshot(uuid)', $o$'card_returned', o.card_returned,$o$, $n$'card_returned', o.card_returned, 'gift_packs', o.gift_packs,$n$);

-- Giá vốn: quà đi cùng chỗ với túi
select pg_temp.patch('public._order_bag_cost(uuid)', $o$i.code in ('tui', 'tui_2')$o$, $n$i.code in ('tui', 'tui_2', 'phan_qua')$n$);
select pg_temp.patch('public.fn_cogs_detail(uuid, date, date)', $o$i.code in ('tui', 'tui_2')$o$, $n$i.code in ('tui', 'tui_2', 'phan_qua')$n$);

-- Thiết lập
select pg_temp.patch('public.fn_org_settings(uuid)', $o$'card_off_enabled', c.card_off_enabled)$o$,
$n$'card_off_enabled', c.card_off_enabled, 'gift_from', c.gift_from, 'gift_to', c.gift_to)$n$);
select pg_temp.patch('public.fn_set_org_setting(jsonb)', $o$  if v_key like 'kitchen_of:%' then$o$,
$n$  -- Khoảng ngày tặng quà mỗi đơn (0208): chủ cơ sở và admin (quyền đã kiểm ở trên). Đơn đã ghi không đổi.
  if v_key = 'cash.gift_range' then
    if v_val !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[.][.]([0-9]{4}-[0-9]{2}-[0-9]{2})?$' then raise exception 'Chọn ngày bắt đầu tặng quà'; end if;
    if nullif(split_part(v_val, '..', 2), '')::date < split_part(v_val, '..', 1)::date then raise exception 'Ngày kết thúc phải từ ngày bắt đầu trở đi'; end if;
    insert into org_cash_settings (org_id) values (v_org) on conflict do nothing;
    select gift_from || '..' || coalesce(gift_to::text, '') into v_old from org_cash_settings where org_id = v_org;
    if v_old is not distinct from v_val then return jsonb_build_object('key', v_key, 'value', v_val, 'unchanged', true); end if;
    update org_cash_settings set gift_from = split_part(v_val, '..', 1)::date, gift_to = nullif(split_part(v_val, '..', 2), '')::date,
                                 updated_by = auth.uid(), updated_at = now() where org_id = v_org;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, v_key, v_old, v_val, auth.uid());
    return jsonb_build_object('key', v_key, 'value', v_val);
  end if;

  if v_key like 'kitchen_of:%' then$n$);

/** Khoảng ngày tặng quà, cho màn Rà soát đơn (nhân viên không đọc được Thiết lập). */
create or replace function public.fn_gift_program(p_outlet uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null or not public.can_access_outlet(p_outlet) then null else
    (select jsonb_build_object('from', c.gift_from, 'to', c.gift_to)
       from outlets o join org_cash_settings c on c.org_id = o.org_id where o.id = p_outlet) end
$$;
revoke all on function public.fn_gift_program(uuid) from public, anon;
grant execute on function public.fn_gift_program(uuid) to authenticated;

-- Bật chương trình từ 24/12/2026, chưa có ngày kết thúc (Q5); đơn từ ngày đó đã lỡ ghi trước migration thì tính mỗi đơn một phần (Q6)
insert into public.org_cash_settings (org_id) select id from public.orgs on conflict do nothing;
update public.org_cash_settings set gift_from = date '2026-12-24' where gift_from is null;
do $$ declare r record; begin
  for r in select id from orders where status = 'active' and channel <> 'aggregate' and gift_packs is null and business_date >= date '2026-12-24' loop
    perform public._post_gift_pack(r.id, null, null);
  end loop;
end $$;
