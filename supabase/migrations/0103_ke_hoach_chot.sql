-- 0103 · Kế hoạch giao được chốt và lưu; Mẻ nấu và chia hàng làm theo kế hoạch đã chốt (đúng thiết kế BC02–BC05)
-- Nguồn: Tùng 08/12/2026 19:54: "thiết kế là chuẩn bị nấu theo số lượng chai cho từng món từng chi nhánh". Biên bản 08/12 mục 2:
--   bếp ghi số ly cho từng chi nhánh, app cộng ra lượng phải nấu rồi chia. Thiết kế BC03 nút "Chốt, bắt đầu nấu"; BC04 mỗi loại một mẻ
--   kèm "Cần X g đã nấu"; BC05 chia hàng cho chi nhánh, app điền sẵn theo kế hoạch.
-- Sửa lỗi của 0101: kế hoạch chỉ là phép tính không lưu, màn Mẻ nấu không nối với kế hoạch.
-- Mỗi bếp có nhiều nhất một kế hoạch đang chạy; chốt kế hoạch mới thì kế hoạch cũ chuyển sang "đã thay". Kế hoạch không đụng sổ kho.

create table if not exists public.delivery_plans (
  id uuid primary key default gen_random_uuid(),
  kitchen_id uuid not null references public.outlets(id),
  status text not null default 'active' check (status in ('active', 'replaced')),
  client_id uuid unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists delivery_plans_kitchen on public.delivery_plans (kitchen_id, created_at desc);
-- Số ly bếp chốt cho từng món ở từng chi nhánh
create table if not exists public.delivery_plan_cups (
  plan_id uuid not null references public.delivery_plans(id),
  outlet_id uuid not null references public.outlets(id),
  product_id uuid not null references public.products(id),
  cups integer not null check (cups > 0),
  primary key (plan_id, outlet_id, product_id)
);
-- Gam từng mặt hàng đã nấu cần giao cho từng chi nhánh (đã trừ phần chi nhánh còn trên sổ lúc chốt)
create table if not exists public.delivery_plan_lines (
  plan_id uuid not null references public.delivery_plans(id),
  outlet_id uuid not null references public.outlets(id),
  ingredient_id uuid not null references public.ingredients(id),
  qty numeric not null check (qty > 0),
  primary key (plan_id, outlet_id, ingredient_id)
);
-- Gam đã nấu cần nấu thêm của từng loại (tổng cần giao trừ đồ đã nấu bếp có sẵn lúc chốt)
create table if not exists public.delivery_plan_cook (
  plan_id uuid not null references public.delivery_plans(id),
  raw_ingredient_id uuid not null references public.ingredients(id),
  cooked_ingredient_id uuid not null references public.ingredients(id),
  deliver_qty numeric not null,
  need_qty numeric not null check (need_qty >= 0),
  primary key (plan_id, raw_ingredient_id)
);
alter table public.delivery_plans enable row level security;
alter table public.delivery_plan_cups enable row level security;
alter table public.delivery_plan_lines enable row level security;
alter table public.delivery_plan_cook enable row level security;
create policy delivery_plans_read on public.delivery_plans for select to authenticated using (public.can_access_outlet(kitchen_id));
create policy delivery_plan_cups_read on public.delivery_plan_cups for select to authenticated
  using (exists (select 1 from public.delivery_plans p where p.id = plan_id and public.can_access_outlet(p.kitchen_id)));
create policy delivery_plan_lines_read on public.delivery_plan_lines for select to authenticated
  using (exists (select 1 from public.delivery_plans p where p.id = plan_id and public.can_access_outlet(p.kitchen_id)));
create policy delivery_plan_cook_read on public.delivery_plan_cook for select to authenticated
  using (exists (select 1 from public.delivery_plans p where p.id = plan_id and public.can_access_outlet(p.kitchen_id)));

-- Mẻ nấu gắn với kế hoạch đang chạy: tự gắn khi nguyên liệu của mẻ nằm trong kế hoạch đang chạy của bếp đó
alter table public.cook_batches add column if not exists plan_id uuid references public.delivery_plans(id);
create or replace function public.trg_cook_batch_plan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.plan_id is null then
    select p.id into new.plan_id from delivery_plans p join delivery_plan_cook c on c.plan_id = p.id
     where p.kitchen_id = new.outlet_id and p.status = 'active' and c.raw_ingredient_id = new.raw_ingredient_id
     order by p.created_at desc limit 1;
  end if;
  return new;
end $$;
create trigger cook_batch_plan before insert on public.cook_batches for each row execute function public.trg_cook_batch_plan();

-- Chốt kế hoạch. p: kitchen_id, client_id, cups [{outlet_id, product_id, cups}]
create or replace function public.fn_lock_delivery_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_kitchen uuid := (p->>'kitchen_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; k outlets; v_id uuid; v_today date := public.vn_today(); v_n int;
begin
  if auth.uid() is null or not public.can_access_outlet(v_kitchen) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from delivery_plans where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  select * into k from outlets where id = v_kitchen;
  if k.model <> 'KITCHEN' then raise exception 'Kế hoạch giao chỉ chốt ở bếp chính. Chọn cơ sở bếp rồi làm lại.'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'cups', '[]'::jsonb)) x where coalesce((x->>'cups')::int, 0) < 0) then raise exception 'Số ly không được âm'; end if;

  update delivery_plans set status = 'replaced' where kitchen_id = v_kitchen and status = 'active';
  insert into delivery_plans (kitchen_id, client_id, created_by) values (v_kitchen, v_client, auth.uid()) returning id into v_id;
  insert into delivery_plan_cups (plan_id, outlet_id, product_id, cups)
  select v_id, o.id, om.product_id, sum((x->>'cups')::int)
    from jsonb_array_elements(coalesce(p->'cups', '[]'::jsonb)) x
    join outlets o on o.id = (x->>'outlet_id')::uuid and o.org_id = k.org_id and o.sells_cooked
    join outlet_menu om on om.outlet_id = o.id and om.product_id = (x->>'product_id')::uuid and om.enabled
   where coalesce((x->>'cups')::int, 0) > 0
   group by o.id, om.product_id;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Kế hoạch chưa có món nào. Nhập số ly cho ít nhất một món rồi chốt.'; end if;

  -- Cần giao cho từng chi nhánh: số ly × công thức, trừ phần chi nhánh còn trên sổ (sổ âm coi như không còn)
  insert into delivery_plan_lines (plan_id, outlet_id, ingredient_id, qty)
  select v_id, n.outlet_id, n.ing, greatest(0, round(n.need - greatest(0, st.q)))
    from (select c.outlet_id, case when raw.cooked_at_kitchen then public._cooked_item(raw.id) else raw.id end as ing, sum(c.cups * ri.qty) as need
            from delivery_plan_cups c
            join recipe_items ri on ri.recipe_id = public.current_recipe(c.product_id, v_today)
            -- hàng bếp nấu, và bột (nhóm additive) chuyển kho không nấu (thiết kế BC03). Nguyên liệu chính không qua bếp (thanh long đỏ) chi nhánh tự lo.
            join ingredients raw on raw.id = ri.ingredient_id and (raw.cooked_at_kitchen or raw.grp = 'additive')
           where c.plan_id = v_id group by c.outlet_id, case when raw.cooked_at_kitchen then public._cooked_item(raw.id) else raw.id end) n
    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = n.outlet_id and m.ingredient_id = n.ing) st
   where round(n.need - greatest(0, st.q)) > 0;

  -- Cần nấu: tổng cần giao trừ đồ đã nấu bếp đang có lúc chốt
  insert into delivery_plan_cook (plan_id, raw_ingredient_id, cooked_ingredient_id, deliver_qty, need_qty)
  select v_id, c.cooked_of, c.id, t.q, greatest(0, round(t.q - greatest(0, st.q)))
    from (select ingredient_id, sum(qty) as q from delivery_plan_lines where plan_id = v_id group by ingredient_id) t
    join ingredients c on c.id = t.ingredient_id and c.cooked_of is not null
    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = v_kitchen and m.ingredient_id = c.id) st;
  return jsonb_build_object('id', v_id);
end $$;

-- Kế hoạch đang chạy của một bếp, kèm tiến độ nấu và việc chia hàng
create or replace function public._active_plan_json(p_kitchen uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'created_at', p.created_at, 'by', public._person_label(p.created_by),
    'date', (p.created_at at time zone 'Asia/Ho_Chi_Minh')::date,
    'days', coalesce((select s.plan_days from org_kitchen_settings s join outlets k on k.org_id = s.org_id where k.id = p_kitchen), 3),
    'cups', (select coalesce(sum(cups), 0) from delivery_plan_cups where plan_id = p.id),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('raw_id', c.raw_ingredient_id, 'cooked_id', c.cooked_ingredient_id, 'name', raw.name, 'unit', raw.unit,
        'deliver_qty', c.deliver_qty, 'need_qty', c.need_qty,
        'raw_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = raw.id), 0),
        'cooked_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = c.cooked_ingredient_id), 0),
        'cooked_on', (select max(b.cooked_on) from cook_batches b where b.plan_id = p.id and b.raw_ingredient_id = raw.id and b.status = 'active'),
        'raw_done', coalesce((select sum(b.raw_qty) from cook_batches b where b.plan_id = p.id and b.raw_ingredient_id = raw.id and b.status = 'active'), 0),
        'cooked_done', coalesce((select sum(b.cooked_qty) from cook_batches b where b.plan_id = p.id and b.raw_ingredient_id = raw.id and b.status = 'active'), 0),
        'cooking', (select jsonb_build_object('id', b.id, 'raw_qty', b.raw_qty, 'at', b.created_at) from cook_batches b
                     where b.plan_id = p.id and b.raw_ingredient_id = raw.id and b.status = 'active' and b.cooked_qty is null order by b.created_at limit 1),
        'done_at', (select max(b.finished_at) from cook_batches b where b.plan_id = p.id and b.raw_ingredient_id = raw.id and b.status = 'active' and b.cooked_qty is not null))
        order by raw.sort_order, raw.name)
      from delivery_plan_cook c join ingredients raw on raw.id = c.raw_ingredient_id where c.plan_id = p.id), '[]'::jsonb),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
        'cups', (select coalesce(sum(cups), 0) from delivery_plan_cups where plan_id = p.id and outlet_id = o.id),
        'lines', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', l.ingredient_id, 'name', coalesce(raw.name, i.name), 'unit', i.unit, 'qty', l.qty, 'cooked', i.cooked_of is not null,
                      'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = l.ingredient_id), 0))
                      order by (i.cooked_of is null), coalesce(raw.sort_order, i.sort_order), coalesce(raw.name, i.name))
                    from delivery_plan_lines l join ingredients i on i.id = l.ingredient_id left join ingredients raw on raw.id = i.cooked_of
                   where l.plan_id = p.id and l.outlet_id = o.id), '[]'::jsonb),
        'products', coalesce((select jsonb_agg(jsonb_build_object('name', pr.short_name, 'cups', c.cups) order by pr.short_name)
                    from delivery_plan_cups c join products pr on pr.id = c.product_id where c.plan_id = p.id and c.outlet_id = o.id), '[]'::jsonb),
        -- phiếu giao bếp đã lập cho chi nhánh này từ lúc chốt kế hoạch (không tính phiếu đã hủy)
        'transfer', (select jsonb_build_object('id', t.id, 'code', t.code, 'state', public._transfer_state(t.id)) from stock_transfers t
                      where t.from_outlet = p_kitchen and t.to_outlet = o.id and t.created_at >= p.created_at and public._transfer_state(t.id) <> 'cancelled'
                      order by t.created_at limit 1)) order by o.name)
      from outlets o where exists (select 1 from delivery_plan_cups c where c.plan_id = p.id and c.outlet_id = o.id)), '[]'::jsonb))
    from delivery_plans p where p.kitchen_id = p_kitchen and p.status = 'active' order by p.created_at desc limit 1
$$;
revoke all on function public._active_plan_json(uuid) from public, anon, authenticated;

-- Chia hàng (thiết kế BC05): lập phiếu giao cho từng chi nhánh theo số bếp vừa cân. p: plan_id, lines [{outlet_id, ingredient_id, qty}]
-- Mỗi chi nhánh một phiếu (0095): kho bếp trừ ngay, chi nhánh xác nhận thì hàng vào kho. Đồ đã nấu kèm ngày nấu của mẻ trong kế hoạch.
create or replace function public.fn_share_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl delivery_plans; o record; v_lines jsonb; r jsonb; v_out jsonb := '[]'::jsonb;
begin
  select * into pl from delivery_plans where id = (p->>'plan_id')::uuid;
  if pl.id is null or auth.uid() is null or not public.can_access_outlet(pl.kitchen_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if pl.status <> 'active' then raise exception 'Kế hoạch này đã được thay bằng kế hoạch mới. Mở lại màn Chia hàng.'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x where coalesce((x->>'qty')::numeric, 0) < 0) then raise exception 'Số cân không được âm'; end if;
  for o in select distinct (x->>'outlet_id')::uuid as id from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x where coalesce((x->>'qty')::numeric, 0) > 0 loop
    if not exists (select 1 from delivery_plan_cups c where c.plan_id = pl.id and c.outlet_id = o.id) then raise exception 'Có chi nhánh không nằm trong kế hoạch'; end if;
    if exists (select 1 from stock_transfers t where t.from_outlet = pl.kitchen_id and t.to_outlet = o.id and t.created_at >= pl.created_at and public._transfer_state(t.id) <> 'cancelled') then
      raise exception 'Chi nhánh % đã có phiếu giao của kế hoạch này. Cần giao thêm thì lập phiếu ở màn Giao hàng.', (select name from outlets where id = o.id);
    end if;
    select jsonb_agg(jsonb_build_object('ingredient_id', x->>'ingredient_id', 'qty', (x->>'qty')::numeric,
             'cooked_on', case when exists (select 1 from ingredients i where i.id = (x->>'ingredient_id')::uuid and i.cooked_of is not null)
                               then (select coalesce(max(b.cooked_on), public.vn_today()) from cook_batches b
                                      where b.plan_id = pl.id and b.cooked_ingredient_id = (x->>'ingredient_id')::uuid and b.status = 'active') end)) into v_lines
      from jsonb_array_elements(p->'lines') x where (x->>'outlet_id')::uuid = o.id and coalesce((x->>'qty')::numeric, 0) > 0;
    r := public.fn_send_transfer(jsonb_build_object('from_outlet', pl.kitchen_id, 'to_outlet', o.id, 'lines', v_lines,
           'note', 'Theo kế hoạch ' || (select coalesce(sum(cups), 0) from delivery_plan_cups where plan_id = pl.id and outlet_id = o.id) || ' ly'));
    v_out := v_out || jsonb_build_object('outlet_id', o.id, 'id', r->>'id', 'code', r->>'code');
  end loop;
  if jsonb_array_length(v_out) = 0 then raise exception 'Chưa có dòng nào để giao. Nhập số cân cho ít nhất một túi.'; end if;
  return jsonb_build_object('transfers', v_out);
end $$;
revoke all on function public.fn_share_plan(jsonb) from public, anon;
grant execute on function public.fn_share_plan(jsonb) to authenticated;
revoke all on function public.fn_lock_delivery_plan(jsonb) from public, anon;
grant execute on function public.fn_lock_delivery_plan(jsonb) to authenticated;

-- Màn Mẻ nấu: thêm kế hoạch đang chạy (phần còn lại như 0102)
create or replace function public.fn_cook_batches(p_outlet uuid, p_since date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = p_outlet;
  return jsonb_build_object(
    'sell_days', coalesce((select cooked_sell_days from org_kitchen_settings where org_id = v_org), 2),
    'items', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', i.id, 'name', i.name, 'unit', i.unit,
        'raw_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = i.id), 0),
        'cooked_id', c.id,
        'cooked_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id), 0),
        'ratio', (select round(sum(b.cooked_qty) / sum(b.raw_qty), 3) from cook_batches b where b.raw_ingredient_id = i.id and b.status = 'active' and b.cooked_qty is not null),
        'batch_count', (select count(*) from cook_batches b where b.raw_ingredient_id = i.id and b.status = 'active' and b.cooked_qty is not null)) order by i.sort_order, i.name)
      from ingredients i left join ingredients c on c.cooked_of = i.id
      where i.org_id = v_org and i.cooked_at_kitchen and i.cooked_of is null and i.status = 'active'), '[]'::jsonb),
    'batches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', i.name, 'unit', i.unit, 'raw_qty', b.raw_qty, 'cooked_qty', b.cooked_qty,
        'ratio', round(b.cooked_qty / b.raw_qty, 3), 'cooking', b.status = 'active' and b.cooked_qty is null, 'cooked_on', b.cooked_on, 'note', b.note, 'status', b.status, 'reverse_reason', b.reverse_reason,
        'by', public._person_label(b.created_by), 'at', b.created_at, 'plan_id', b.plan_id,
        'can_reverse', b.status = 'active' and (b.created_by = auth.uid() or public.can_manage_outlet(b.outlet_id))) order by (b.status = 'active' and b.cooked_qty is null) desc, b.cooked_on desc, b.created_at desc)
      from cook_batches b join ingredients i on i.id = b.raw_ingredient_id
      where b.outlet_id = p_outlet and b.cooked_on >= coalesce(p_since, public.vn_today() - 30)), '[]'::jsonb),
    'plan', public._active_plan_json(p_outlet));
end $$;

-- Màn Kế hoạch giao: thêm bột chuyển kho không nấu và kế hoạch đang chạy (phần còn lại như 0101)
create or replace function public.fn_delivery_plan(p_kitchen uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k outlets; v_today date := public.vn_today(); v_cups int; v_days int;
begin
  if auth.uid() is null or not public.can_access_outlet(p_kitchen) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into k from outlets where id = p_kitchen;
  if k.model <> 'KITCHEN' then raise exception 'Kế hoạch giao chỉ lập ở bếp chính. Chọn cơ sở bếp rồi mở lại.'; end if;
  select coalesce(max(plan_cups_per_day), 3), coalesce(max(plan_days), 3) into v_cups, v_days from org_kitchen_settings where org_id = k.org_id;
  perform public._cooked_item(raw.id)
     from ingredients raw
    where raw.org_id = k.org_id and raw.cooked_at_kitchen and raw.cooked_of is null and raw.status = 'active'
      and exists (select 1 from outlets o join outlet_menu om on om.outlet_id = o.id and om.enabled
                    join recipe_items ri on ri.recipe_id = public.current_recipe(om.product_id, v_today)
                   where o.org_id = k.org_id and o.sells_cooked and ri.ingredient_id = raw.id);
  return jsonb_build_object(
    'cups_per_day', v_cups, 'days', v_days,
    'extras', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', a.id, 'name', a.name, 'unit', a.unit,
        'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = a.id), 0)) order by a.sort_order, a.name)
      from ingredients a where a.org_id = k.org_id and a.grp = 'additive' and a.status = 'active'
       and exists (select 1 from outlets o join outlet_menu om on om.outlet_id = o.id and om.enabled
                     join recipe_items ri on ri.recipe_id = public.current_recipe(om.product_id, v_today)
                    where o.org_id = k.org_id and o.sells_cooked and ri.ingredient_id = a.id)), '[]'::jsonb),
    'active_plan', (select jsonb_build_object('id', dp.id, 'created_at', dp.created_at, 'by', public._person_label(dp.created_by)) from delivery_plans dp
                     where dp.kitchen_id = p_kitchen and dp.status = 'active' order by dp.created_at desc limit 1),
    'ingredients', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', c.id, 'raw_id', raw.id, 'name', raw.name, 'unit', c.unit,
        'kitchen_cooked', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = c.id), 0),
        'kitchen_raw', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = raw.id), 0)) order by raw.sort_order, raw.name)
      from ingredients c join ingredients raw on raw.id = c.cooked_of where c.org_id = k.org_id and raw.cooked_at_kitchen), '[]'::jsonb),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
        'stock', coalesce((select jsonb_object_agg(c.id, s.q) from ingredients c
                    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = o.id and m.ingredient_id = c.id) s
                   where c.org_id = k.org_id and (c.cooked_of is not null or c.grp = 'additive')), '{}'::jsonb),
        'products', coalesce((select jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.short_name,
              'sold_recent', coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
                                        where od.outlet_id = o.id and od.status = 'active' and od.business_date >= v_today - v_days and ol.product_id = p.id), 0),
              'items', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', c.id, 'qty', ri.qty))
                          from recipe_items ri join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
                          join ingredients c on c.cooked_of = raw.id
                         where ri.recipe_id = public.current_recipe(p.id, v_today)), '[]'::jsonb),
              -- bột chuyển kho không nấu (thiết kế BC03)
              'extras', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', a.id, 'qty', ri.qty))
                          from recipe_items ri join ingredients a on a.id = ri.ingredient_id and a.grp = 'additive'
                         where ri.recipe_id = public.current_recipe(p.id, v_today)), '[]'::jsonb)) order by om.sort_order, p.short_name)
            from outlet_menu om join products p on p.id = om.product_id
           where om.outlet_id = o.id and om.enabled
             and exists (select 1 from recipe_items ri join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
                          where ri.recipe_id = public.current_recipe(p.id, v_today))), '[]'::jsonb)) order by o.name)
      from outlets o where o.org_id = k.org_id and o.sells_cooked), '[]'::jsonb));
end $$;
