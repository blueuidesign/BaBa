-- 0189 · Trừ tiền khi khách đưa card
-- Vì sao: Hà (qua Tùng 22/12/2026): khách quay lại cầm card thì trừ 2.000 đ. Tùng 22/12 10:32–10:38: trừ vào tổng đơn, không ghi giảm
--   từng phần; ghi số card; dùng được cùng lúc với giảm giá khác. Tùng 10:44 duyệt thiết kế TC01–TC08 (C1–C10).
-- Thay đổi:
--   1) orders.card_count, orders.card_unit_vnd: số card khách đưa và số tiền trừ mỗi card lúc bán. orders.discount_vnd vẫn là TỔNG tiền giảm
--      của đơn (gồm cả tiền card), nên doanh thu, két, báo cáo ngày không đổi cách tính. discount_kind, discount_value chỉ nói về giảm giá khác.
--   2) order_lines.card_vnd: phần tiền card chia vào từng dòng theo giá trị sau giảm (cộng lại đúng bằng tiền card), chỉ để lãi gộp theo món đúng.
--   3) org_cash_settings.card_off_vnd (2.000), card_off_enabled (bật): sửa ở Thiết lập (chủ cơ sở, admin). fn_card_off(outlet) cho màn Bán đọc.
--   4) fn_post_order nhận card_count, tự lấy số tiền mỗi card; fn_edit_order giữ số tiền mỗi card của đơn đang sửa; fn_move_orders chép theo;
--      fn_set_order_gift xóa số card; _order_snapshot ghi thêm số card, kiểu giảm (Lịch sử sửa, hủy đơn); fn_profit_report trừ phần card theo món.
--      Vá trên định nghĩa đang chạy, không viết đè.
-- Kho: bán có card vẫn trừ kho như thường; app chỉ đếm card, không cộng card vào kho (C10).
-- Tương thích ngược: app cũ không gửi card_count thì ghi đơn như trước; app cũ sửa đơn có card thì giữ nguyên số card.
-- Kiểm thử: tests/db/t_90_giam_theo_card.sql

alter table public.orders add column if not exists card_count int not null default 0;
alter table public.orders add column if not exists card_unit_vnd int not null default 0;
do $$ begin
  alter table public.orders add constraint orders_card_check check (card_count between 0 and 999 and card_unit_vnd >= 0);
exception when duplicate_object then null; end $$;
comment on column public.orders.card_count is 'Số card khách đưa (0189). Tiền card = card_count × card_unit_vnd, đã nằm trong discount_vnd';
comment on column public.orders.card_unit_vnd is 'Số tiền trừ mỗi card lúc bán (0189)';
alter table public.order_lines add column if not exists card_vnd int not null default 0;
comment on column public.order_lines.card_vnd is 'Phần tiền card chia cho dòng này theo giá trị (0189), để tính lãi theo món; không hiện trên đơn';

alter table public.org_cash_settings add column if not exists card_off_vnd int not null default 2000;
alter table public.org_cash_settings add column if not exists card_off_enabled boolean not null default true;

create or replace function public.fn_card_off(p_outlet uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null or not public.can_access_outlet(p_outlet) then null else
    coalesce((select jsonb_build_object('enabled', c.card_off_enabled, 'vnd', c.card_off_vnd)
                from org_cash_settings c join outlets o on o.org_id = c.org_id where o.id = p_outlet),
             jsonb_build_object('enabled', true, 'vnd', 2000)) end
$$;
revoke all on function public.fn_card_off(uuid) from public, anon;
grant execute on function public.fn_card_off(uuid) to authenticated;

/** Vá một đoạn của hàm đang chạy; đoạn cũ phải có đúng một chỗ. Chỉ dùng trong migration này. */
create function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn);
begin
  if (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 then
    raise exception 'không vá được % (0189): %', p_fn, left(p_old, 60);
  end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- fn_post_order
select pg_temp.patch('public.fn_post_order(jsonb)', $o$  v_custom boolean; v_org uuid;$o$,
$n$  v_cards int := coalesce(nullif(p->>'card_count', '')::int, 0); v_card_unit int := 0; v_card int := 0;  -- 0189
  v_custom boolean; v_org uuid;$n$);
select pg_temp.patch('public.fn_post_order(jsonb)', $o$  if v_gift then v_disc := 0; v_pct := null; v_kind := null; end if;$o$,
$n$  if v_cards < 0 or v_cards > 999 then raise exception 'Số card không hợp lệ. Nhập từ 0 đến 999.' using errcode = 'P0001'; end if;
  if v_gift then v_disc := 0; v_pct := null; v_kind := null; v_cards := 0; end if;
  if v_cards > 0 then
    -- Sửa đơn (card_ref = đơn đang sửa): giữ số tiền mỗi card lúc bán. Đơn mới: theo Thiết lập, chương trình tắt thì từ chối.
    select o.card_unit_vnd into v_card_unit from orders o
     where o.id = nullif(p->>'card_ref', '')::uuid and o.outlet_id = v_outlet and o.card_count > 0;
    if not found then
      if not (public.fn_card_off(v_outlet)->>'enabled')::boolean then
        raise exception 'Chương trình trừ tiền theo card đang tắt. Bỏ số card rồi lưu lại.' using errcode = 'P0001';
      end if;
      v_card_unit := (public.fn_card_off(v_outlet)->>'vnd')::int;
    end if;
    v_card := v_cards * v_card_unit;
  end if;$n$);
select pg_temp.patch('public.fn_post_order(jsonb)', $o$    v_disc := v_amt;
  end if;$o$,
$n$    v_disc := v_amt;
  end if;

  -- Card (0189): cộng với giảm giá khác, trừ vào tổng đơn. Chia vào dòng theo giá trị sau giảm; phần lẻ dồn vào dòng lớn nhất.
  if v_card > 0 then
    if v_disc + v_card > v_total then
      raise exception 'Tổng giảm % (gồm % card) lớn hơn tiền đơn %. Bớt số card hoặc giảm giá khác.',
        to_char(v_disc + v_card, 'FM999G999G999'), v_cards, to_char(v_total, 'FM999G999G999') using errcode = 'P0001';
    end if;
    with net as (select id, line_total_vnd - discount_qty * discount_unit_vnd as v from order_lines where order_id = v_id),
         sh as (select id, v, floor(v_card::numeric * v / sum(v) over ())::int as c, row_number() over (order by v desc, id) as rn from net),
         fx as (select id, c + case when rn = 1 then v_card - sum(c) over () else 0 end as c from sh)
    update order_lines l set card_vnd = fx.c from fx where l.id = fx.id;
    v_disc := v_disc + v_card;
  end if;$n$);
select pg_temp.patch('public.fn_post_order(jsonb)', $o$  update orders set total_vnd = v_total - v_disc, discount_vnd = v_disc,$o$,
$n$  update orders set total_vnd = v_total - v_disc, discount_vnd = v_disc, card_count = v_cards, card_unit_vnd = v_card_unit,$n$);

-- fn_edit_order: app gửi card_count thì theo app; app cũ không gửi thì giữ số card của đơn
select pg_temp.patch('public.fn_edit_order(uuid, jsonb, text)', $o$    'payment_method', v_pay, 'customer_name', v_cust));$o$,
$n$    'card_count', case when p ? 'card_count' then p->>'card_count' else v.card_count::text end, 'card_ref', v.id,
    'payment_method', v_pay, 'customer_name', v_cust));$n$);

-- fn_move_orders: chép số card và phần chia
select pg_temp.patch('public.fn_move_orders(uuid[], date)', $o$discount_kind, discount_value, source)$o$, $n$discount_kind, discount_value, source, card_count, card_unit_vnd)$n$);
select pg_temp.patch('public.fn_move_orders(uuid[], date)', $o$v.discount_kind, v.discount_value, v.source)$o$, $n$v.discount_kind, v.discount_value, v.source, v.card_count, v.card_unit_vnd)$n$);
select pg_temp.patch('public.fn_move_orders(uuid[], date)', $o$discount_qty, discount_unit_vnd, sugar, buffet_combo_id)$o$, $n$discount_qty, discount_unit_vnd, sugar, buffet_combo_id, card_vnd)$n$);
select pg_temp.patch('public.fn_move_orders(uuid[], date)', $o$l.discount_unit_vnd, l.sugar, l.buffet_combo_id)$o$, $n$l.discount_unit_vnd, l.sugar, l.buffet_combo_id, l.card_vnd)$n$);

-- fn_set_order_gift: đơn tặng không còn tiền để trừ, bỏ số card và phần giảm ghi ở từng dòng
select pg_temp.patch('public.fn_set_order_gift(uuid, boolean)', $o$update order_lines set unit_price_vnd = 0, line_total_vnd = 0 where order_id = p_order;$o$,
$n$update order_lines set unit_price_vnd = 0, line_total_vnd = 0, discount_qty = 0, discount_unit_vnd = 0, card_vnd = 0 where order_id = p_order;$n$);
select pg_temp.patch('public.fn_set_order_gift(uuid, boolean)', $o$discount_vnd = 0, discount_reason = null,$o$,
$n$discount_vnd = 0, discount_reason = null, discount_kind = null, discount_value = null, card_count = 0, card_unit_vnd = 0,$n$);

-- _order_snapshot: lịch sử sửa, hủy đơn thấy được số card và cách giảm
select pg_temp.patch('public._order_snapshot(uuid)', $o$'discount_vnd', o.discount_vnd,$o$,
$n$'discount_vnd', o.discount_vnd, 'discount_kind', o.discount_kind, 'discount_value', o.discount_value, 'card_count', o.card_count, 'card_unit_vnd', o.card_unit_vnd,$n$);

-- fn_profit_report: tiền theo món trừ cả phần card
select pg_temp.patch('public.fn_profit_report(uuid, date, date)', $o$x.line_total_vnd - x.discount_qty * x.discount_unit_vnd as line_total_vnd$o$,
$n$x.line_total_vnd - x.discount_qty * x.discount_unit_vnd - x.card_vnd as line_total_vnd$n$);

-- Thiết lập
select pg_temp.patch('public.fn_org_settings(uuid)', $o$'diff_ignore_vnd', c.diff_ignore_vnd$o$,
$n$'diff_ignore_vnd', c.diff_ignore_vnd, 'card_off_vnd', c.card_off_vnd, 'card_off_enabled', c.card_off_enabled$n$);
select pg_temp.patch('public.fn_set_org_setting(jsonb)', $o$    ('cash.diff_ignore_vnd', 'org_cash_settings', 'diff_ignore_vnd', 'int', 0, 50000)$o$,
$n$    ('cash.diff_ignore_vnd', 'org_cash_settings', 'diff_ignore_vnd', 'int', 0, 50000),
    ('cash.card_off_vnd', 'org_cash_settings', 'card_off_vnd', 'int', 1, 1000000)$n$);
select pg_temp.patch('public.fn_set_org_setting(jsonb)', $o$  if v_key like 'kitchen_of:%' then$o$,
$n$  -- Bật, tắt trừ tiền theo card (0189): chủ cơ sở và admin (quyền đã kiểm ở trên)
  if v_key = 'cash.card_off_enabled' then
    if v_val not in ('true', 'false') then raise exception 'Giá trị phải là bật hoặc tắt'; end if;
    insert into org_cash_settings (org_id) values (v_org) on conflict do nothing;
    select card_off_enabled::text into v_old from org_cash_settings where org_id = v_org;
    update org_cash_settings set card_off_enabled = v_val::boolean, updated_by = auth.uid(), updated_at = now() where org_id = v_org;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, v_key, v_old, v_val, auth.uid());
    return jsonb_build_object('key', v_key, 'value', v_val);
  end if;

  if v_key like 'kitchen_of:%' then$n$);
