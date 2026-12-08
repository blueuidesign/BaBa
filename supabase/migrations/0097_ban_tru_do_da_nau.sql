-- 0097 · Chi nhánh dùng bếp: bán và hủy chai thì trừ mặt hàng "đã nấu"
-- Nguồn: Tùng 08/12/2026 18:21: "Tân Phú thì cứ trừ nguyên liệu đã nấu thôi, kể cả bếp chưa hoạt động, âm cũng được".
--   Biên bản 08/12 mục 3, 6: các loại hạt đều nấu ở bếp; bán trừ đồ đã nấu của chi nhánh.
--   Tùng 08/12 16:41: bắp và bí đỏ có qua bếp, thanh long đỏ thì không.
-- outlets.sells_cooked: chi nhánh này bán thì trừ hàng đã nấu. Bật cho Tân Phú; Phan Văn Hớn chưa dùng bếp nên giữ như cũ.
-- ingredients.cooked_at_kitchen: nguyên liệu này do bếp nấu. Bật cho các nguyên liệu chính trong công thức Tân Phú, trừ thanh long đỏ.
-- Giá vốn không đổi: giá vốn tính từ công thức và giá chuẩn hàng gốc (tỷ lệ tạm 1:1), không tính từ sổ kho.
-- Số âm ở hàng gốc của Tân Phú trước ngày chạy migration này giữ nguyên, không sửa sổ cũ.

alter table public.outlets add column if not exists sells_cooked boolean not null default false;
alter table public.ingredients add column if not exists cooked_at_kitchen boolean not null default false;

update public.outlets set sells_cooked = true where name = 'Tân Phú';
update public.ingredients set cooked_at_kitchen = true
 where grp = 'main' and cooked_of is null
   and (code in ('bap', 'bi_do', 'dau_do', 'dau_phong', 'gao_lut', 'hanh_nhan', 'dieu', 'me', 'oc_cho') or name = 'Đậu đen');

-- Mặt hàng thật sự bị trừ kho ở một cơ sở: cơ sở bán đồ đã nấu và nguyên liệu do bếp nấu thì là mặt hàng đã nấu (chưa có thì tạo), còn lại giữ nguyên
create or replace function public._stock_item(p_outlet uuid, p_ingredient uuid) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from outlets where id = p_outlet and sells_cooked)
     and exists (select 1 from ingredients where id = p_ingredient and cooked_at_kitchen and cooked_of is null) then
    return public._cooked_item(p_ingredient);
  end if;
  return p_ingredient;
end $$;
revoke all on function public._stock_item(uuid, uuid) from public, anon, authenticated;

create or replace function public._apply_sale_stock(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v orders; v_parts int; v_org uuid;
begin
  select * into v from orders where id = p_order;
  if not found then return; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select v.outlet_id, n.item_id, -sum(n.qty), 'sale_packaging', 'orders', v.id, v.business_date
    from (select public._stock_item(v.outlet_id, y.ingredient_id) as item_id, y.qty
            from (select x.ingredient_id, x.qty
                    from order_lines l, lateral public._parts_stock_need(l.product_id, l.recipe_id, l.container, l.sugar, l.qty) x
                   where l.order_id = p_order
                  union all
                  select i.ingredient_id, i.qty * l.qty
                    from order_lines l join order_line_items i on i.order_line_id = l.id
                   where l.order_id = p_order) y) n
   group by n.item_id having sum(n.qty) > 0;

  select coalesce(sum(qty), 0) into v_parts from order_lines where order_id = p_order;
  if v_parts > 0 then
    select org_id into v_org from outlets where id = v.outlet_id;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    select v.outlet_id, i.id, -(case i.code when 'tui_2' then v_parts / 2 else v_parts % 2 end), 'sale_packaging', 'orders', v.id, v.business_date
      from ingredients i
     where i.org_id = v_org and i.code in ('tui', 'tui_2')
       and (case i.code when 'tui_2' then v_parts / 2 else v_parts % 2 end) > 0;
  end if;
end $$;
revoke all on function public._apply_sale_stock(uuid) from public, anon, authenticated;

-- Ghi cuối ngày: chai hủy cũng trừ mặt hàng đã nấu ở chi nhánh dùng bếp (phần còn lại của hàm giữ nguyên như 0091)
create or replace function public.fn_post_day_end(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $fn$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_cash int := nullif(p->>'cash_counted_vnd', '')::int;
  v_tr int := nullif(p->>'transfer_counted_vnd', '')::int;
  v_id uuid; v_left int; v_waste int; v_ecash int; v_etr int; v_open int; v_dmg jsonb;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then
    raise exception 'Bạn không có quyền ghi cuối ngày ở cơ sở này' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from day_ends where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  -- Nhân viên ghi cho hôm nay, và ghi bù đúng ngày làm gần nhất còn thiếu (0090: thiếu ngày đó thì chưa chấm công hôm nay được)
  if v_date <> public.vn_today() and not public.can_manage_outlet(v_outlet) and v_date is distinct from public._att_pending_day(v_outlet)
     -- 0091: vừa hoàn tác bản cũ theo quyền chủ cho sửa thì được ghi lại đúng ngày đó
     and not exists (select 1 from day_end_edit_grants gr where gr.outlet_id = v_outlet and gr.business_date = v_date and gr.used_by = auth.uid()
                       and not exists (select 1 from day_ends d2 where d2.outlet_id = v_outlet and d2.business_date = v_date and d2.status = 'active')) then
    raise exception 'Nhân viên chỉ ghi cuối ngày cho hôm nay, hoặc ghi bù ngày làm gần nhất còn thiếu. Ngày khác thì nhờ chủ cơ sở.' using errcode = '42501';
  end if;
  if v_date > public.vn_today() then raise exception 'Không ghi cuối ngày cho ngày chưa tới' using errcode = 'P0001'; end if;
  if exists (select 1 from day_ends where outlet_id = v_outlet and business_date = v_date and status = 'active') then
    raise exception 'Ngày % đã ghi cuối ngày. Hoàn tác bản đó trước khi ghi lại.', to_char(v_date, 'DD/MM') using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x
              where coalesce((x->>'left_qty')::int, 0) < 0 or coalesce((x->>'waste_qty')::int, 0) < 0) then
    raise exception 'Số chai không được âm' using errcode = 'P0001';
  end if;
  select coalesce(sum(total_vnd) filter (where payment_method = 'cash'), 0), coalesce(sum(total_vnd) filter (where payment_method = 'transfer'), 0)
    into v_ecash, v_etr from orders where outlet_id = v_outlet and business_date = v_date and status = 'active' and not is_gift;
  select amount_vnd into v_open from cash_opens where outlet_id = v_outlet and business_date = v_date order by created_at desc limit 1;

  insert into day_ends (outlet_id, client_id, business_date, cash_counted_vnd, transfer_counted_vnd, cash_open_vnd, expected_cash_vnd, expected_transfer_vnd, money_note)
  values (v_outlet, v_client, v_date, v_cash, v_tr, v_open, v_ecash, v_etr, nullif(btrim(coalesce(p->>'money_note', '')), ''))
  returning id into v_id;
  insert into day_end_lines (day_end_id, product_id, left_qty, waste_qty)
  select v_id, (x->>'product_id')::uuid, coalesce((x->>'left_qty')::int, 0), coalesce((x->>'waste_qty')::int, 0)
    from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x
   where coalesce((x->>'left_qty')::int, 0) > 0 or coalesce((x->>'waste_qty')::int, 0) > 0;
  select coalesce(sum(left_qty), 0), coalesce(sum(waste_qty), 0) into v_left, v_waste from day_end_lines where day_end_id = v_id;
  update day_ends set left_total = v_left, waste_total = v_waste where id = v_id;

  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select v_outlet, public._stock_item(v_outlet, n.ingredient_id), -sum(n.qty), 'waste', 'day_ends', v_id, v_date
    from day_end_lines l, lateral public._parts_stock_need(l.product_id, public.current_recipe(l.product_id, v_date), 'chai', null, l.waste_qty) n
   where l.day_end_id = v_id and l.waste_qty > 0
   group by public._stock_item(v_outlet, n.ingredient_id) having sum(n.qty) > 0;

  -- Hủy hàng hỏng (0074, 0082): có người hủy, người phụ trách
  v_dmg := public._post_day_end_damage(v_outlet, v_date, v_id, coalesce(p->'damage', '[]'::jsonb),
                                       nullif(p->>'damage_by', '')::uuid, nullif(p->>'damage_resp', '')::uuid);
  return jsonb_build_object('id', v_id, 'left_total', v_left, 'waste_total', v_waste, 'expected_cash_vnd', v_ecash, 'expected_transfer_vnd', v_etr,
                            'cash_open_vnd', v_open, 'damage', v_dmg);
end $fn$;
