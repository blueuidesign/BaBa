-- 0200 · Card khách đưa cộng lại vào kho
-- Vì sao: Tùng 23/12/2026 10:06: "sẽ cộng card vào kho nhé, nhưng có tuỳ chọn cho phép sửa lại số cộng nếu card bị rách hỏng".
--   Tùng 10:11 duyệt thiết kế TC09–TC15 và các quy tắc K1–K6. Thay quy tắc C10 của 0189 (app chỉ đếm card, không cộng kho).
-- Thay đổi:
--   1) orders.card_returned: số card của đơn được cộng vào kho (0..card_count). card_count − card_returned = card rách, hỏng.
--   2) Sổ kho có lý do mới 'card_return', mặt hàng Card mới (card_moi, một loại từ 0194), cùng đơn, cùng ngày bán.
--   3) fn_post_order nhận card_returned (không gửi = cộng đủ card_count); fn_edit_order giữ số cũ khi app không gửi và số card không đổi;
--      fn_move_orders chép theo; fn_set_order_gift trừ lại số card đã cộng; hủy đơn đảo dòng này như mọi dòng kho của đơn (hàm sẵn có).
--   4) fn_set_card_returned(đơn, số): sửa sau khi lưu, không đổi tiền. Nhân viên: đơn hôm nay; chủ cơ sở, admin: 7 ngày.
--      Sổ ghi thêm một dòng chênh lệch, dòng cũ giữ nguyên; ghi audit_log 'card' (Lịch sử sửa, hủy đơn).
--   5) _order_snapshot, v_order_changes, fn_stock_card đọc thêm số card cộng kho.
-- Tiền: không đổi gì. Card hỏng khách vẫn được giảm đủ, không tính hao hụt. Giá vốn mỗi phần vẫn tính 1 card.
-- Tương thích ngược: app cũ ghi đơn có card thì cộng đủ số card.
-- Kiểm thử: tests/db/t_200_card_cong_kho.sql

alter table public.orders add column if not exists card_returned int not null default 0;
comment on column public.orders.card_returned is 'Số card khách đưa được cộng lại vào kho (0200); card_count − card_returned là card rách, hỏng';

alter table public.stock_movements drop constraint if exists stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check check (reason in
  ('purchase','cook','cook_packaging','batch_in','batch_use','sale_packaging','count_adjust','waste','reversal',
   'transfer_out','transfer_in','transfer_adjust','thaw_out','thaw_in','card_return'));

/** Ghi một dòng cộng (hoặc trừ lại) card của đơn vào sổ kho. Chỉ hàm khác gọi. */
create or replace function public._card_stock(p_order uuid, p_delta int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_delta, 0) = 0 then return; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select o.outlet_id, i.id, p_delta, 'card_return', 'orders', o.id, o.business_date
    from orders o join outlets t on t.id = o.outlet_id join ingredients i on i.org_id = t.org_id and i.code = 'card_moi'
   where o.id = p_order;
  if not found then
    raise exception 'Chưa có mặt hàng Card mới trong kho nên không cộng được card. Báo admin.' using errcode = 'P0001';
  end if;
end $$;
revoke all on function public._card_stock(uuid, int) from public, anon, authenticated;

-- Đơn có card ghi trước 0200 (từ 22/12): cộng đủ số card cho khớp với đơn ghi từ nay
do $$ declare r record; begin
  for r in select id, card_count from orders where status = 'active' and card_count > 0 and card_returned = 0 loop
    perform public._card_stock(r.id, r.card_count);
    update orders set card_returned = r.card_count where id = r.id;
  end loop;
end $$;

do $$ begin
  alter table public.orders add constraint orders_card_returned_check check (card_returned between 0 and card_count);
exception when duplicate_object then null; end $$;

/** Vá một đoạn của hàm đang chạy; đoạn cũ phải có đúng một chỗ. Chỉ dùng trong migration này. */
create or replace function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn);
begin
  if (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 then
    raise exception 'không vá được % (0200): %', p_fn, left(p_old, 60);
  end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- fn_post_order
select pg_temp.patch('public.fn_post_order(jsonb)', $o$v_card int := 0;  -- 0189$o$,
$n$v_card int := 0;  -- 0189
  v_ret int := nullif(p->>'card_returned', '')::int;       -- card cộng lại vào kho (0200); null = cộng đủ$n$);
select pg_temp.patch('public.fn_post_order(jsonb)', $o$v_kind := null; v_cards := 0; end if;$o$,
$n$v_kind := null; v_cards := 0; v_ret := 0; end if;
  v_ret := coalesce(v_ret, v_cards);
  if v_ret < 0 or v_ret > v_cards then
    raise exception 'Số card cộng vào kho phải từ 0 đến %, bằng số card khách đưa. Sửa lại rồi lưu.', v_cards using errcode = 'P0001';
  end if;$n$);
select pg_temp.patch('public.fn_post_order(jsonb)', $o$card_count = v_cards, card_unit_vnd = v_card_unit,$o$,
$n$card_count = v_cards, card_unit_vnd = v_card_unit, card_returned = v_ret,$n$);
select pg_temp.patch('public.fn_post_order(jsonb)', $o$  return jsonb_build_object('id', v_id, 'seq_in_day', v_seq, 'total_vnd', v_total - v_disc, 'gross_vnd', v_total,$o$,
$n$  perform public._card_stock(v_id, v_ret);
  return jsonb_build_object('id', v_id, 'seq_in_day', v_seq, 'total_vnd', v_total - v_disc, 'gross_vnd', v_total,$n$);

-- fn_edit_order: app không gửi số cộng kho mà số card không đổi thì giữ số cũ; số card đổi thì cộng đủ
select pg_temp.patch('public.fn_edit_order(uuid, jsonb, text)', $o$else v.card_count::text end, 'card_ref', v.id,$o$,
$n$else v.card_count::text end, 'card_ref', v.id,
    'card_returned', case when p ? 'card_returned' then p->>'card_returned'
                          when not v_gift and coalesce(nullif(p->>'card_count', '')::int, v.card_count) = v.card_count then v.card_returned::text end,$n$);

-- fn_move_orders: dòng kho của đơn đã được chép nguyên, chỉ thêm cột
select pg_temp.patch('public.fn_move_orders(uuid[], date)', $o$source, card_count, card_unit_vnd)$o$, $n$source, card_count, card_unit_vnd, card_returned)$n$);
select pg_temp.patch('public.fn_move_orders(uuid[], date)', $o$v.source, v.card_count, v.card_unit_vnd)$o$, $n$v.source, v.card_count, v.card_unit_vnd, v.card_returned)$n$);

-- fn_set_order_gift: đơn tặng không nhận card, trừ lại số card đã cộng
select pg_temp.patch('public.fn_set_order_gift(uuid, boolean)', $o$card_count = 0, card_unit_vnd = 0,$o$, $n$card_count = 0, card_unit_vnd = 0, card_returned = 0,$n$);
select pg_temp.patch('public.fn_set_order_gift(uuid, boolean)', $o$  if p_gift then
    update order_lines$o$, $n$  if p_gift then
    perform public._card_stock(p_order, -v.card_returned);
    update order_lines$n$);

-- _order_snapshot
select pg_temp.patch('public._order_snapshot(uuid)', $o$'card_unit_vnd', o.card_unit_vnd,$o$, $n$'card_unit_vnd', o.card_unit_vnd, 'card_returned', o.card_returned,$n$);

-- Sửa số card cộng kho sau khi lưu đơn. Gửi số cuối cùng (không phải số chênh) nên gửi lại không bị cộng hai lần.
create or replace function public.fn_set_card_returned(p_order uuid, p_returned int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v orders; v_old jsonb; v_mgr boolean;
begin
  select * into v from orders where id = p_order for update;
  if not found or auth.uid() is null or not public.can_access_outlet(v.outlet_id) then
    raise exception 'Không tìm thấy đơn' using errcode = '42501';
  end if;
  if v.status <> 'active' then raise exception 'Đơn này đã hủy hoặc đã sửa. Tải lại rồi mở đơn mới nhất.' using errcode = 'P0001'; end if;
  if v.card_count = 0 then raise exception 'Đơn này không có card khách đưa' using errcode = 'P0001'; end if;
  if p_returned is null or p_returned < 0 or p_returned > v.card_count then
    raise exception 'Số card cộng vào kho phải từ 0 đến %, bằng số card khách đưa. Sửa lại rồi lưu.', v.card_count using errcode = 'P0001';
  end if;
  v_mgr := public.can_manage_outlet(v.outlet_id);
  if not v_mgr and v.business_date <> public.vn_today() then
    raise exception 'Nhân viên chỉ sửa được số card của đơn hôm nay. Nhờ chủ cơ sở sửa giúp.' using errcode = '42501';
  end if;
  if v.business_date < public.vn_today() - 6 then
    raise exception 'Đơn ngày % đã quá 7 ngày, không sửa số card cộng kho được nữa.', to_char(v.business_date, 'DD/MM') using errcode = 'P0001';
  end if;
  if exists (select 1 from day_closes where outlet_id = v.outlet_id and business_date = v.business_date and is_current) then
    raise exception 'Ngày % đã chốt; muốn sửa thì chốt lại ngày đó', to_char(v.business_date, 'DD/MM') using errcode = 'P0001';
  end if;
  if p_returned = v.card_returned then return jsonb_build_object('id', v.id, 'card_returned', v.card_returned, 'unchanged', true); end if;
  v_old := public._order_snapshot(p_order);
  perform public._card_stock(p_order, p_returned - v.card_returned);
  update orders set card_returned = p_returned where id = p_order;
  insert into audit_log (actor_id, table_name, row_id, action, old_row, new_row)
  values (auth.uid(), 'orders', p_order, 'card', v_old, public._order_snapshot(p_order));
  return jsonb_build_object('id', p_order, 'card_returned', p_returned);
end $$;
revoke all on function public.fn_set_card_returned(uuid, int) from public, anon;
grant execute on function public.fn_set_card_returned(uuid, int) to authenticated;

create or replace view public.v_order_changes with (security_invoker = true) as
  select a.id, a.at, a.actor_id, a.action, a.old_row, a.new_row, o.id as order_id, o.outlet_id, o.business_date, o.seq_in_day
    from public.audit_log a join public.orders o on o.id = a.row_id
   where a.table_name = 'orders' and a.action in ('cancel', 'edit', 'set_info', 'card');

-- Thẻ kho của Card mới: khách đưa bao nhiêu, cộng bao nhiêu trong ngày
select pg_temp.patch('public.fn_stock_card(uuid, uuid, date)', $o$    'unit', i.unit, 'date', p_date,$o$,
$n$    'cards', case when i.code = 'card_moi' then (select jsonb_build_object('given', coalesce(sum(o.card_count), 0), 'returned', coalesce(sum(o.card_returned), 0))
        from orders o where o.outlet_id = p_outlet and o.business_date = p_date and o.status = 'active' and o.card_count > 0) end,
    'unit', i.unit, 'date', p_date,$n$);
