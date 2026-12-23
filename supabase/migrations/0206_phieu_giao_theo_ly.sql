-- 0206: phiếu giao theo ly, tồn tươi theo ngày giao, phiếu trả về bếp (việc 23, 20; Tùng 23/12 10:22–16:47)
-- Đặc tả: docs/phan-tich/Thiet_ke_phieu_giao_theo_ly_v0.4.md, quy tắc R1–R7.
--
-- Ly chia sẵn là một mặt hàng thật trong sổ kho: mỗi món tối đa hai mặt hàng (ly sẵn dùng, ly cấp đông), đơn vị "ly",
-- status 'hidden' để không lọt vào Nhập hàng, Kiểm kho, danh sách nguyên liệu (các chỗ đó chỉ đọc status 'active').
-- Nhờ vậy phiếu giao, hủy phiếu, chốt số, hủy đơn, sửa đơn dùng lại nguyên cách ghi sổ cũ.

-- ===== 1. Bảng, cột =====
alter table public.ingredients add column cup_of uuid references public.products (id), add column cup_state text check (cup_state in ('fresh', 'frozen'));
alter table public.ingredients add constraint ingredients_cup_check check ((cup_of is null) = (cup_state is null));
create unique index ingredients_cup_uq on public.ingredients (cup_of, cup_state) where cup_of is not null;
alter table public.ingredients drop constraint ingredients_status_check, add constraint ingredients_status_check check (status in ('active', 'retired', 'hidden'));
alter table public.ingredients drop constraint ingredients_unit_check, add constraint ingredients_unit_check check (unit in ('g', 'ml', 'cai', 'm', 'ly'));
comment on column public.ingredients.cup_of is '0206: mặt hàng này là ly chia sẵn của món nào; cup_state fresh = sẵn dùng, frozen = cấp đông';

alter table public.stock_movements drop constraint stock_movements_reason_check, add constraint stock_movements_reason_check check (reason in
  ('purchase', 'cook', 'cook_packaging', 'batch_in', 'batch_use', 'sale_packaging', 'count_adjust', 'waste', 'reversal', 'transfer_out', 'transfer_in',
   'transfer_adjust', 'thaw_out', 'thaw_in', 'card_return', 'freeze_out', 'freeze_in'));

-- Mặt hàng nơi nhận thật sự cộng vào (bếp nhận hàng trả chọn kho cấp đông hay sẵn dùng)
alter table public.stock_transfer_lines add column received_item uuid references public.ingredients (id);

-- Một dòng phiếu bếp giao có thể trừ nhiều kho: đúng loại đang có, rồi sơ chế, rồi gốc (R2)
create table public.stock_transfer_draws (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers (id),
  line_id uuid not null references public.stock_transfer_lines (id),
  raw_id uuid references public.ingredients (id),   -- nguyên liệu gốc; null khi trừ thẳng ly có sẵn
  need_qty numeric,                                 -- gam dùng ngay nằm trong hàng giao, cho cả dòng
  item_id uuid not null references public.ingredients (id),
  qty numeric not null,
  created_at timestamptz not null default now()
);
create index stock_transfer_draws_line_idx on public.stock_transfer_draws (line_id);
create index stock_transfer_draws_transfer_idx on public.stock_transfer_draws (transfer_id);
alter table public.stock_transfer_draws enable row level security;
create policy stock_transfer_draws_read on public.stock_transfer_draws for select to authenticated using (exists (
  select 1 from public.stock_transfers t where t.id = transfer_id and (public.can_access_outlet(t.from_outlet) or public.can_access_outlet(t.to_outlet))));

-- Kiểm ly lúc ghi cuối ngày (R3)
alter table public.day_end_lines add column left_cups int not null default 0;
comment on column public.day_end_lines.left_cups is '0206: trong số chai tồn, bao nhiêu chai làm từ ly chia sẵn nên còn nằm trên sổ ly';
create table public.day_end_cups (
  id uuid primary key default gen_random_uuid(),
  day_end_id uuid not null references public.day_ends (id),
  product_id uuid not null references public.products (id),
  fresh int not null check (fresh >= 0),
  frozen int not null check (frozen >= 0),
  left_qty int not null default 0,        -- chai tồn làm từ ly
  expected_qty int not null,              -- sổ ly trước khi kiểm
  extra_qty int not null default 0,       -- dư: chi nhánh tự chia từ nguyên liệu để chung, trừ gam
  short_qty int not null default 0,       -- thiếu: lệch
  reason text,
  created_at timestamptz not null default now(),
  unique (day_end_id, product_id)
);
alter table public.day_end_cups enable row level security;
create policy day_end_cups_read on public.day_end_cups for select to authenticated using (exists (
  select 1 from public.day_ends d where d.id = day_end_id and public.can_access_outlet(d.outlet_id)));

-- Việc chủ nhờ làm với hàng sắp hết hạn (R4): kho chỉ đổi khi nhân viên xác nhận
create table public.stock_tasks (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets (id),
  item_id uuid not null references public.ingredients (id),
  action text not null check (action in ('sell', 'freeze', 'return')),
  qty numeric not null check (qty > 0),
  cooked_on date,
  note text,
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  done_qty numeric,
  transfer_id uuid references public.stock_transfers (id),
  client_id uuid,
  business_date date not null default public.vn_today(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  done_by uuid,
  done_at timestamptz
);
create unique index stock_tasks_client_uq on public.stock_tasks (client_id, item_id, coalesce(cooked_on, '2000-01-01'::date)) where client_id is not null;
create index stock_tasks_outlet_idx on public.stock_tasks (outlet_id, status);
alter table public.stock_tasks enable row level security;
create policy stock_tasks_read on public.stock_tasks for select to authenticated using (public.can_access_outlet(outlet_id));

-- Cất đông ở chi nhánh: chuyển hàng sẵn dùng sang cấp đông
create table public.stock_freezes (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets (id),
  from_item uuid not null references public.ingredients (id),
  to_item uuid not null references public.ingredients (id),
  qty numeric not null check (qty > 0),
  business_date date not null default public.vn_today(),
  task_id uuid references public.stock_tasks (id),
  status text not null default 'active' check (status in ('active', 'reversed')),
  reversal_reason text,
  client_id uuid unique,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  reversed_by uuid,
  reversed_at timestamptz
);
create index stock_freezes_outlet_idx on public.stock_freezes (outlet_id, business_date);
alter table public.stock_freezes enable row level security;
create policy stock_freezes_read on public.stock_freezes for select to authenticated using (public.can_access_outlet(outlet_id));

grant select on public.stock_transfer_draws, public.day_end_cups, public.stock_tasks, public.stock_freezes to authenticated;
revoke insert, update, delete, truncate on public.stock_transfer_draws, public.day_end_cups, public.stock_tasks, public.stock_freezes from anon, authenticated;

-- ===== 2. Mặt hàng ly =====
create or replace function public._cup_item(p_product uuid, p_state text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; pr products;
begin
  if p_state not in ('fresh', 'frozen') then raise exception 'Loại ly không đúng'; end if;
  select id into v from ingredients where cup_of = p_product and cup_state = p_state;
  if v is not null then return v; end if;
  select * into pr from products where id = p_product;
  if pr.id is null then raise exception 'Không tìm thấy món này'; end if;
  insert into ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, sort_order, status, cup_of, cup_state)
  values (pr.org_id, 'ly_' || replace(pr.id::text, '-', '') || case p_state when 'fresh' then '_sd' else '_dong' end,
          pr.name || case p_state when 'fresh' then ' (ly sẵn dùng)' else ' (ly cấp đông)' end, 'made', 'ly', 'ly', 1, 'made', 9000 + pr.sort_order, 'hidden', p_product, p_state)
  on conflict do nothing returning id into v;
  if v is null then select id into v from ingredients where cup_of = p_product and cup_state = p_state; end if;
  return v;
end $$;

create or replace function public._item_bal(p_outlet uuid, p_item uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = p_outlet and ingredient_id = p_item
$$;

-- Nguyên liệu (gam sẵn dùng) nằm trong một ly của món, theo công thức đang dùng
create or replace function public._cup_need(p_product uuid, p_date date) returns table (raw_id uuid, qty numeric)
language sql stable security definer set search_path = public as $$
  select ri.ingredient_id, ri.qty from recipe_items ri join ingredients i on i.id = ri.ingredient_id and i.grp <> 'packaging'
   where ri.recipe_id = public.current_recipe(p_product, p_date)
$$;

create or replace function public._cup_unit_cost(p_product uuid, p_date date) returns numeric
language sql stable security definer set search_path = public as $$
  select sum(n.qty * coalesce(public._std_unit_cost(n.raw_id, p_date), 0) / public._yield(n.raw_id)) from public._cup_need(p_product, p_date) n
$$;

-- Lấy ly chia sẵn trên sổ: sẵn dùng trước, rồi cấp đông. Trả số ly đã lấy; phần còn thiếu nơi gọi tự trừ gam (R1).
create or replace function public._take_cups(p_outlet uuid, p_product uuid, p_qty int, p_reason text, p_table text, p_ref uuid, p_date date) returns int
language plpgsql security definer set search_path = public as $$
declare i record; n int; got int := 0;
begin
  for i in select id from ingredients where cup_of = p_product order by cup_state = 'frozen' loop
    exit when got >= p_qty;
    n := least(p_qty - got, floor(greatest(public._item_bal(p_outlet, i.id), 0))::int);
    continue when n <= 0;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    values (p_outlet, i.id, -n, p_reason, p_table, p_ref, p_date);
    got := got + n;
  end loop;
  return got;
end $$;

-- Nguyên liệu nằm trong các ly chia sẵn của một cơ sở, theo mặt hàng mà cơ sở đó trừ khi bán
create or replace function public._cup_grams(p_outlet uuid, p_date date) returns table (item_id uuid, raw_id uuid, qty numeric)
language sql stable security definer set search_path = public as $$
  select lg.item_id, n.raw_id, sum(lg.qty)
    from (select i.cup_of, sum(m.qty_delta) q from stock_movements m join ingredients i on i.id = m.ingredient_id and i.cup_of is not null
           where m.outlet_id = p_outlet group by i.cup_of having sum(m.qty_delta) > 0) c
    cross join lateral public._cup_need(c.cup_of, p_date) n
    cross join lateral public._weigh_ledger(p_outlet, n.raw_id, n.qty * c.q) lg
   group by lg.item_id, n.raw_id
$$;



-- Giá vốn một ly chia sẵn = nguyên liệu theo công thức
create or replace function public._std_unit_cost(p_ing uuid, p_date date)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with base as (
    select coalesce(raw2.id, raw1.id, i.id) as id,
           -- 0174: đã nấu, cấp đông = giá gốc ÷ tỷ lệ sẵn dùng/gốc
           case when coalesce(raw2.id, raw1.id) is not null then public._yield(coalesce(raw2.id, raw1.id)) else 1 end as r
      from ingredients i
      left join ingredients raw1 on raw1.id = i.cooked_of
      left join ingredients c on c.id = i.frozen_of left join ingredients raw2 on raw2.id = c.cooked_of
     where i.id = p_ing)
  select case when c.cup_of is not null then public._cup_unit_cost(c.cup_of, p_date) else (
    select s.cost_per_unit / base.r from ingredient_std_costs s, base
     where s.ingredient_id = base.id and s.valid_from <= p_date order by s.valid_from desc limit 1) end
    from ingredients c where c.id = p_ing
$function$;

-- Giá một ly khi hủy
create or replace function public._waste_unit_cost(p_org uuid, p_ing uuid, p_date date)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v numeric; v_name text; c text; v_dry uuid; v_r numeric;
begin
  select public._cup_unit_cost(i.cup_of, p_date) into v from ingredients i where i.id = p_ing and i.cup_of is not null; -- 0206
  if found then return v; end if;
  select s.cost_per_unit into v from ingredient_std_costs s
   where s.org_id = p_org and s.ingredient_id = p_ing and s.valid_from <= p_date order by s.valid_from desc limit 1;
  if v is not null then return v; end if;
  v_dry := public._dry_of(p_ing);
  if v_dry <> p_ing then
    -- 0174: đã ngâm = giá khô ÷ tỷ lệ ngâm; đã nấu, cấp đông = giá khô ÷ tỷ lệ sẵn dùng/gốc
    select case when i.soaked_of is not null then coalesce(nullif(d.soak_ratio, 0), 1) else public._yield(v_dry) end into v_r
      from ingredients i, ingredients d where i.id = p_ing and d.id = v_dry;
    return public._waste_unit_cost(p_org, v_dry, p_date) / coalesce(v_r, 1);
  end if;
  select name into v_name from ingredients where id = p_ing;
  foreach c in array array['chai', 'coc'] loop
    select (b->>'cost')::numeric into v
      from (select k.breakdown from container_std_costs k where k.org_id = p_org and k.container = c and k.valid_from <= p_date
             order by k.valid_from desc limit 1) kk, jsonb_array_elements(kk.breakdown) b
     where lower(btrim(b->>'name')) = lower(btrim(v_name)) limit 1;
    if v is not null then return v; end if;
  end loop;
  return null;
end $function$;

-- Mặt hàng ly không quy về một nguyên liệu gốc nào
create or replace function public._weigh_map(p_org uuid)
 RETURNS TABLE(item_id uuid, raw_id uuid, kind text, factor numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select r.id, r.id, 'goc', 1::numeric from ingredients r
   where r.org_id = p_org and r.cooked_of is null and r.soaked_of is null and r.frozen_of is null and r.cup_of is null
  union all
  select c.id, c.cooked_of, 'san', 1 / public._yield(c.cooked_of) from ingredients c where c.org_id = p_org and c.cooked_of is not null
  union all
  select s.id, s.soaked_of, 'ngam', 1 / coalesce((select nullif(r.soak_ratio, 0) from ingredients r where r.id = s.soaked_of), 1)
    from ingredients s where s.org_id = p_org and s.soaked_of is not null
  union all
  select f.id, c.cooked_of, 'dong', 1 / public._yield(c.cooked_of)
    from ingredients f join ingredients c on c.id = f.frozen_of where f.org_id = p_org and c.cooked_of is not null
$function$;

-- Một dòng phiếu là bao nhiêu gam sẵn dùng (ly thì theo công thức), để cộng tổng gam ở báo cáo
create or replace function public._line_grams(p_ing uuid, p_qty numeric, p_date date) returns numeric
language sql stable security definer set search_path = public as $$
  select case when i.cup_of is not null then p_qty * coalesce((select sum(n.qty) from public._cup_need(i.cup_of, p_date) n), 0) when i.unit = 'g' then p_qty else 0 end
    from ingredients i where i.id = p_ing
$$;

-- ===== 3. Bán: trừ ly chia sẵn trước, hết ly mới trừ gam (R1) =====
-- Chai, ly giấy, card, dây, syrup vẫn trừ như cũ
create or replace function public._apply_sale_stock(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v orders; v_parts int; v_org uuid; d record; v_got int; v_cut jsonb := '[]'::jsonb;
begin
  select * into v from orders where id = p_order;
  if not found then return; end if;
  for d in select product_id, recipe_id, qty from order_lines where order_id = p_order and product_id is not null order by id loop
    v_got := public._take_cups(v.outlet_id, d.product_id, d.qty, 'sale_packaging', 'orders', v.id, v.business_date);
    if v_got > 0 then v_cut := v_cut || jsonb_build_object('recipe', d.recipe_id, 'cups', v_got); end if;
  end loop;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select v.outlet_id, n.item_id, -sum(n.qty), 'sale_packaging', 'orders', v.id, v.business_date
    from (select public._stock_item(v.outlet_id, y.ingredient_id) as item_id, public._stock_qty(v.outlet_id, y.ingredient_id, y.qty) as qty
            from (select x.ingredient_id, x.qty
                    from order_lines l, lateral public._parts_stock_need(l.product_id, l.recipe_id, l.container, l.sugar, l.qty) x
                   where l.order_id = p_order
                  union all
                  -- nguyên liệu nằm sẵn trong ly chia sẵn thì không trừ gam nữa
                  select ri.ingredient_id, -ri.qty * (c->>'cups')::int
                    from jsonb_array_elements(v_cut) c join recipe_items ri on ri.recipe_id = (c->>'recipe')::uuid
                    join ingredients ii on ii.id = ri.ingredient_id and ii.grp <> 'packaging'
                  union all
                  select i.ingredient_id, i.qty * l.qty
                    from order_lines l join order_line_items i on i.order_line_id = l.id
                   where l.order_id = p_order) y) n
   group by n.item_id having round(sum(n.qty), 6) > 0;

  select coalesce(sum(qty), 0) into v_parts from order_lines where order_id = p_order;
  if v_parts > 0 then
    select org_id into v_org from outlets where id = v.outlet_id;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    select v.outlet_id, i.id, -(case i.code when 'tui_2' then v_parts / 2 else v_parts % 2 end), 'sale_packaging', 'orders', v.id, v.business_date
      from ingredients i
     where i.org_id = v_org and i.code in ('tui', 'tui_2')
       and (case i.code when 'tui_2' then v_parts / 2 else v_parts % 2 end) > 0;
  end if;
end $function$;

-- Màn Bán: còn mấy ly
create or replace function public.fn_sale_availability(p_outlet uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o outlets; v_today date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into o from outlets where id = p_outlet;
  if not o.sells_cooked then return jsonb_build_object('enabled', false); end if;
  return jsonb_build_object(
    'enabled', true,
    'low_cups', coalesce((select low_cups from org_kitchen_settings where org_id = o.org_id), 1),
    'pending', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'from_name', fo.name, 'created_at', t.created_at,
                 'lines', (select count(*) from stock_transfer_lines l where l.transfer_id = t.id)) order by t.created_at)
               from stock_transfers t join outlets fo on fo.id = t.from_outlet
               where t.to_outlet = p_outlet and public._transfer_state(t.id) = 'sent'), '[]'::jsonb),
    'pending_acked', exists (select 1 from stock_out_sales where outlet_id = p_outlet and business_date = v_today and kind = 'not_received'),
    'asked', coalesce((select jsonb_agg(distinct ingredient_id) from stock_out_sales
               where outlet_id = p_outlet and business_date = v_today and kind = 'out_of_stock' and ingredient_id is not null), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('product_id', q.product_id, 'cups', q.cups, 'ingredient_id', q.ingredient_id,
                 'name', q.name, 'need', q.need, 'on_hand', q.on_hand)) from (
        -- 0206: số ly = ly chia sẵn còn trên sổ + số ly làm được từ nguyên liệu để chung (sẵn dùng và cấp đông)
        select om.product_id, coalesce(cu.q, 0)::int + coalesce(g.cups, 0) as cups, coalesce(g.ingredient_id, cu.item_id) as ingredient_id,
               coalesce(g.name, 'ly chia sẵn') as name, coalesce(g.need, 1) as need, coalesce(g.on_hand, cu.q) as on_hand
          from outlet_menu om
          left join lateral (
            select floor(greatest(st.q, 0) / ri.qty)::int as cups, c.id as ingredient_id, raw.name, ri.qty as need, st.q as on_hand
              from recipe_items ri
              join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
              join ingredients c on c.cooked_of = raw.id
              cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m
                 where m.outlet_id = p_outlet and (m.ingredient_id = c.id or m.ingredient_id in (select f.id from ingredients f where f.frozen_of = c.id))) st
             where ri.recipe_id = public.current_recipe(om.product_id, v_today) and ri.qty > 0
               and exists (select 1 from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id and m.reason = 'transfer_in')
             order by floor(greatest(st.q, 0) / ri.qty), raw.name limit 1) g on true
          left join lateral (
            select greatest(sum(m.qty_delta), 0) as q, (select f.id from ingredients f where f.cup_of = om.product_id and f.cup_state = 'fresh') as item_id
              from stock_movements m join ingredients ci on ci.id = m.ingredient_id and ci.cup_of = om.product_id
             where m.outlet_id = p_outlet having bool_or(m.reason = 'transfer_in')) cu on true
         where om.outlet_id = p_outlet and om.enabled and (g.ingredient_id is not null or cu.q is not null)) q), '[]'::jsonb));
end $function$;

-- ===== 4. Kiểm ly lúc ghi cuối ngày (R3) =====
-- Chai tồn của món đang có ly trên sổ coi là làm từ ly. Đếm được = ly còn + chai tồn.
-- Dư so với sổ: chi nhánh tự chia từ nguyên liệu để chung, trừ gam. Thiếu: lệch.
create or replace function public._cup_calc(p_outlet uuid, p_date date, p_lines jsonb, p_weighs jsonb, p_pending_waste boolean, p_at timestamptz)
returns table (product_id uuid, name text, book_fresh int, book_frozen int, waste_cups int, fresh int, frozen int, left_qty int, counted boolean, expected int, actual int, extra int, short int)
language sql stable security definer set search_path = public as $$
  with bk as (
    select i.cup_of pid, coalesce(sum(sm.qty_delta) filter (where i.cup_state = 'fresh'), 0)::int f, coalesce(sum(sm.qty_delta) filter (where i.cup_state = 'frozen'), 0)::int z
      from outlets o join ingredients i on i.org_id = o.org_id and i.cup_of is not null join stock_movements sm on sm.outlet_id = o.id and sm.ingredient_id = i.id
     where o.id = p_outlet
       and not (p_at is not null and sm.ref_table = 'orders' and sm.business_date >= p_date and coalesce(public._sale_at(sm.ref_id), sm.created_at) > p_at)
       and not (p_pending_waste and exists (select 1 from day_ends d where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active'
                 and ((sm.ref_table = 'day_ends' and sm.ref_id = d.id)
                      or (sm.ref_table = 'stock_transfers' and sm.ref_id in (select t.id from stock_transfers t where t.day_end_id = d.id)))))
     group by i.cup_of),
  ct as (select (e->>'product_id')::uuid pid, sum(coalesce(nullif(e->>'fresh', '')::int, 0))::int f, sum(coalesce(nullif(e->>'frozen', '')::int, 0))::int z
           from jsonb_array_elements(coalesce(p_weighs, '[]'::jsonb)) e where e ? 'product_id' group by 1),
  ln as (select (l->>'product_id')::uuid pid, sum(coalesce((l->>'left_qty')::int, 0))::int l, sum(coalesce((l->>'waste_qty')::int, 0))::int w
           from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l group by 1),
  x as (
    select coalesce(bk.pid, ct.pid) pid, coalesce(bk.f, 0) bf, coalesce(bk.z, 0) bz, ct.pid is not null c, coalesce(ct.f, 0) f, coalesce(ct.z, 0) z
      from bk full join ct on ct.pid = bk.pid where coalesce(bk.f, 0) <> 0 or coalesce(bk.z, 0) <> 0 or coalesce(ct.f, 0) + coalesce(ct.z, 0) > 0),
  y as (select x.*, coalesce(ln.l, 0) l, case when p_pending_waste then least(coalesce(ln.w, 0), greatest(x.bf + x.bz, 0)) else 0 end w from x left join ln on ln.pid = x.pid)
  select y.pid, p.name, y.bf, y.bz, y.w, y.f, y.z, y.l, y.c, y.bf + y.bz - y.w, y.f + y.z + y.l,
         greatest(y.f + y.z + y.l - greatest(y.bf + y.bz - y.w, 0), 0), greatest(y.bf + y.bz - y.w - (y.f + y.z + y.l), 0)
    from y join products p on p.id = y.pid order by p.sort_order
$$;

create or replace function public.fn_day_end_cup_check(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today()); v_miss text;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if not exists (select 1 from public._weigh_items(v_outlet, v_date)) then return '[]'::jsonb; end if;
  select string_agg(c.name, ', ') into v_miss from public._cup_calc(v_outlet, v_date, p->'lines', p->'weighs', true, public._weigh_at(v_date, p->>'weighed_at')) c where not c.counted;
  if v_miss is not null then raise exception 'Chưa đếm ly chia sẵn: %. Đếm ở tab Chia theo ly, hết thì để 0.', v_miss using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('product_id', c.product_id, 'name', c.name, 'expected', c.expected, 'fresh', c.fresh, 'frozen', c.frozen, 'left', c.left_qty,
             'extra', c.extra, 'short', c.short, 'money', round(-c.short * coalesce(public._cup_unit_cost(c.product_id, v_date), 0)),
             'default_reason', (select s.weigh_default_reason from org_kitchen_settings s join outlets o on o.org_id = s.org_id where o.id = v_outlet)))
    from public._cup_calc(v_outlet, v_date, p->'lines', p->'weighs', true, public._weigh_at(v_date, p->>'weighed_at')) c), '[]'::jsonb);
end $$;

-- Ghi kết quả kiểm ly: sổ ly về đúng số đếm cộng chai tồn; phần dư trừ gam
create or replace function public._post_day_end_cups(p_outlet uuid, p_date date, p_day_end uuid, p_lines jsonb, p_weighs jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare c record; x jsonb; v_miss text; v_reason text; v_default text; v_txt text := ''; v_at timestamptz;
begin
  select weighed_at into v_at from day_ends where id = p_day_end;
  select s.weigh_default_reason into v_default from org_kitchen_settings s join outlets o on o.org_id = s.org_id where o.id = p_outlet;
  select string_agg(cc.name, ', ') into v_miss from public._cup_calc(p_outlet, p_date, p_lines, p_weighs, false, v_at) cc where not cc.counted;
  if v_miss is not null then
    raise exception 'Chưa đếm ly chia sẵn: %. Quay lại bước Kiểm nguyên liệu tồn, tab Chia theo ly, đếm rồi lưu lại. Hết thì để 0.', v_miss using errcode = 'P0001';
  end if;
  for c in select * from public._cup_calc(p_outlet, p_date, p_lines, p_weighs, false, v_at) loop
    select e into x from jsonb_array_elements(p_weighs) e where (e->>'product_id')::uuid = c.product_id limit 1;
    v_reason := null;
    if c.short > 0 then
      v_reason := coalesce(left(nullif(btrim(coalesce(x->>'reason', '')), ''), 120), nullif(btrim(coalesce(v_default, '')), ''));
      if v_reason is null then raise exception '% thiếu % ly. Quay lại bước Đối chiếu và chọn lý do cho dòng này.', c.name, c.short using errcode = 'P0001'; end if;
      v_txt := v_txt || case when v_txt = '' then '' else ', ' end || c.name || ' thiếu ' || c.short || ' ly';
    end if;
    insert into day_end_cups (day_end_id, product_id, fresh, frozen, left_qty, expected_qty, extra_qty, short_qty, reason)
    values (p_day_end, c.product_id, c.fresh, c.frozen, c.left_qty, c.expected, c.extra, c.short, v_reason);
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    select p_outlet, z.item, z.d, 'count_adjust', 'day_ends', p_day_end, p_date
      from (values (public._cup_item(c.product_id, 'fresh'), c.fresh + c.left_qty - c.book_fresh), (public._cup_item(c.product_id, 'frozen'), c.frozen - c.book_frozen)) z(item, d) where z.d <> 0;
    if c.extra > 0 then
      insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
      select p_outlet, lg.item_id, -round(sum(lg.qty), 3), 'count_adjust', 'day_ends', p_day_end, p_date
        from public._cup_need(c.product_id, p_date) n cross join lateral public._weigh_ledger(p_outlet, n.raw_id, n.qty * c.extra) lg group by lg.item_id;
    end if;
  end loop;
  return v_txt;
end $$;

-- Phần cấp đông: chi nhánh đã cất đông trên app thì ghi vào sổ cấp đông
create or replace function public._weigh_item(p_outlet uuid, p_raw uuid, p_state text)
 RETURNS TABLE(item_id uuid, factor numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r ingredients; v_cooked uuid; v_soaked uuid; v_sells boolean;
begin
  select * into r from ingredients where id = p_raw;
  if p_state = 'dong' then
    select f.id into v_soaked from ingredients f join ingredients c on c.id = f.frozen_of where c.cooked_of = p_raw;
    if v_soaked is not null and ((select model from outlets where id = p_outlet) = 'KITCHEN' or public._item_bal(p_outlet, v_soaked) > 0.05) then
      return query select v_soaked, 1::numeric; return;
    end if;
    v_soaked := null;
  end if;
  select sells_cooked into v_sells from outlets where id = p_outlet;
  select id into v_cooked from ingredients where cooked_of = p_raw order by created_at limit 1;
  select id into v_soaked from ingredients where soaked_of = p_raw order by created_at limit 1;
  if p_state = 'ngam' then
    if v_soaked is not null then return query select v_soaked, 1::numeric; return; end if;
    return query select p_raw, 1 / coalesce(nullif(r.soak_ratio, 0), 1); return;
  end if;
  if p_state in ('san', 'dong') then
    if r.cooked_at_kitchen and v_cooked is not null then return query select v_cooked, 1::numeric; return; end if;
    return query select p_raw, 1 / public._yield(p_raw); return;
  end if;
  -- goc: hàng bán ra trừ vào đồ đã nấu mà nguyên liệu không có trạng thái sẵn dùng để cân (đậu phộng rang sẵn) thì ghi vào đồ đã nấu
  if coalesce(v_sells, false) and r.cooked_at_kitchen and v_cooked is not null and not ('san' = any (coalesce(r.weigh_states, array['goc']))) then
    return query select v_cooked, public._yield(p_raw); return;
  end if;
  return query select p_raw, 1::numeric;
end $function$;

-- Số cân từng phần
create or replace function public._weigh_parts(p_outlet uuid, p_date date, p_weighs jsonb)
 RETURNS TABLE(ingredient_id uuid, item_id uuid, state text, box_id uuid, box_label text, tare_each numeric, box_count integer, gross_qty numeric, net_qty numeric, item_qty numeric, raw_qty numeric, product_id uuid, cups integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare x jsonb; l jsonb; v_raw uuid; v_item uuid; v_f numeric; v_st text; g numeric; t numeric; n int; k text; q int; v_org uuid; i ingredients;
begin
  select org_id into v_org from outlets where id = p_outlet;
  for x in select * from jsonb_array_elements(coalesce(p_weighs, '[]'::jsonb)) loop
    if x ? 'product_id' then  -- 0206: ly chia sẵn có sổ riêng (_cup_calc), không quy ra gam
      foreach k in array array['fresh', 'frozen'] loop
        q := coalesce(nullif(x->>k, '')::int, 0);
        if q < 0 then raise exception 'Số ly không được âm' using errcode = 'P0001'; end if;
      end loop;
      continue;
    end if;
    -- 0194: Bỏ qua = ước tính như hôm qua, trừ phần đã đếm theo ly
    if coalesce((x->>'skip')::boolean, false) then
      v_raw := (x->>'ingredient_id')::uuid;
      return query
        with c as (select pp.item_id cid, sum(pp.item_qty) q from public._weigh_parts(p_outlet, p_date,
                     (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(p_weighs) e where e ? 'product_id')) pp where pp.ingredient_id = v_raw group by pp.item_id),
        e as (select es.item_id eid, es.state st, greatest(es.item_qty - coalesce(c.q, 0), 0) q, es.frozen_qty fq from public._weigh_estimate(p_outlet, p_date) es left join c on c.cid = es.item_id where es.raw_id = v_raw),
        s as (select e.eid, 'dong'::text st, least(e.q, e.fq) q from e where e.st = 'san' and least(e.q, e.fq) > 0
              union all select e.eid, e.st, case when e.st = 'san' then e.q - least(e.q, e.fq) else e.q end from e)
        select v_raw, s.eid, s.st, null::uuid, null::text, 0::numeric, 0, 0::numeric,
               case when s.st = 'goc' and s.eid <> v_raw then s.q / public._yield(v_raw) else s.q end, s.q,
               s.q * (select mp.factor from public._weigh_map(v_org) mp where mp.item_id = s.eid), null::uuid, null::int
          from s where s.q > 0;
      if not found then
        return query select v_raw, v_raw, 'het', null::uuid, null::text, 0::numeric, 0, 0::numeric, 0::numeric, 0::numeric, 0::numeric, null::uuid, null::int;
      end if;
      continue;
    end if;
    if x ? 'lines' or coalesce((x->>'empty')::boolean, false) then
      v_raw := (x->>'ingredient_id')::uuid;
      if not exists (select 1 from ingredients where id = v_raw and org_id = v_org and cooked_of is null and soaked_of is null and frozen_of is null) then
        raise exception 'Nguyên liệu cân không đúng. Tải lại trang rồi cân lại.' using errcode = 'P0001';
      end if;
      if coalesce(jsonb_array_length(x->'lines'), 0) = 0 then
        return query select v_raw, v_raw, 'het', null::uuid, null::text, 0::numeric, 0, 0::numeric, 0::numeric, 0::numeric, 0::numeric, null::uuid, null::int;
        continue;
      end if;
      for l in select * from jsonb_array_elements(x->'lines') loop
        v_st := coalesce(l->>'state', 'goc');
        if v_st not in ('goc', 'ngam', 'san', 'dong') then raise exception 'Trạng thái cân không đúng: %', v_st using errcode = 'P0001'; end if;
        g := coalesce(nullif(l->>'gross', '')::numeric, 0); t := coalesce(nullif(l->>'tare', '')::numeric, 0); n := coalesce(nullif(l->>'n', '')::int, 1);
        if g < 0 or t < 0 or n < 1 then raise exception 'Số cân không được âm, số hộp từ 1' using errcode = 'P0001'; end if;
        if t * n > g then
          raise exception '% cân % g nhẹ hơn % hộp (% g). Cân lại hoặc chọn đúng hộp.', (select name from ingredients where id = v_raw), g, n, t * n using errcode = 'P0001';
        end if;
        select wi.item_id, wi.factor into v_item, v_f from public._weigh_item(p_outlet, v_raw, v_st) wi;
        return query select v_raw, v_item, v_st, nullif(l->>'box_id', '')::uuid, left(nullif(l->>'box_label', ''), 80), t, n, g, g - t * n,
                            (g - t * n) * v_f, (g - t * n) * v_f * (select mp.factor from public._weigh_map(v_org) mp where mp.item_id = v_item), null::uuid, null::int;
      end loop;
      continue;
    end if;
    -- App cũ: một dòng theo mặt hàng đã nấu (hoặc syrup), số cân đã trừ bì
    select * into i from ingredients where id = (x->>'ingredient_id')::uuid;
    if i.id is null or (i.cooked_of is null and i.code <> 'syrup') then
      raise exception 'App đã có bản mới cho bước cân. Tải lại trang rồi cân lại.' using errcode = 'P0001';
    end if;
    g := coalesce(nullif(x->>'gross', '')::numeric, 0); t := coalesce(nullif(x->>'tare', '')::numeric, 0);
    if g < 0 or t < 0 then raise exception 'Số cân không được âm' using errcode = 'P0001'; end if;
    select mp.raw_id, mp.factor into v_raw, v_f from public._weigh_map(v_org) mp where mp.item_id = i.id;
    return query select v_raw, i.id, case when i.cooked_of is not null then 'san' else 'goc' end, null::uuid, null::text, t, 1, g,
                        greatest(g - t, 0), greatest(g - t, 0), greatest(g - t, 0) * v_f, null::uuid, null::int;
  end loop;
end $function$;

-- Ước tính như hôm qua: chai tồn làm từ ly nằm ở sổ ly
create or replace function public._weigh_estimate(p_outlet uuid, p_date date)
 RETURNS TABLE(raw_id uuid, item_id uuid, state text, item_qty numeric, frozen_qty numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with o as (select org_id from outlets where id = p_outlet),
  mp as (select m.* from o cross join lateral public._weigh_map(o.org_id) m),
  prev as (select d.id from day_ends d where d.outlet_id = p_outlet and d.status = 'active' and d.business_date = p_date - 1 limit 1),
  bottles as (
    select lg.item_id, sum(lg.qty) q
      from prev join day_end_lines l on l.day_end_id = prev.id and l.left_qty > l.left_cups
      cross join lateral public._parts_stock_need(l.product_id, public.current_recipe(l.product_id, p_date - 1), 'chai', null, l.left_qty - l.left_cups) n
      join ingredients ni on ni.id = n.ingredient_id and ni.grp <> 'packaging'
      cross join lateral public._weigh_ledger(p_outlet, n.ingredient_id, n.qty) lg
     group by lg.item_id
  ),
  bal as (
    select m.item_id, sum(sm.qty_delta) q
      from mp m join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id
     where sm.business_date < p_date
        or (sm.business_date = p_date and sm.reason not in ('sale_packaging', 'waste') and sm.ref_table not in ('orders', 'day_ends', 'waste_records')
            and not exists (select 1 from stock_transfers t where sm.ref_table = 'stock_transfers' and t.id = sm.ref_id and t.day_end_id is not null))
     group by m.item_id
  ),
  -- phần cấp đông của lần kiểm trước, để giữ đúng chỗ Sẵn dùng, Cấp đông (hai phần này chung một sổ)
  fz as (
    select p.item_id, sum(p.item_qty) q from day_end_weigh_parts p
     where p.state = 'dong' and p.day_end_id = (select d.id from day_ends d where d.outlet_id = p_outlet and d.status = 'active' and d.business_date < p_date
                                                   and exists (select 1 from day_end_weighs w where w.day_end_id = d.id) order by d.business_date desc limit 1)
     group by p.item_id
  )
  select m.raw_id, m.item_id,
         case when m.kind = 'san' and not ('san' = any (coalesce(r.weigh_states, array['goc']))) then 'goc' else m.kind end,
         round(greatest(coalesce(b.q, 0) - coalesce(bt.q, 0), 0), 1), coalesce(fz.q, 0)
    from mp m join ingredients r on r.id = m.raw_id left join bal b on b.item_id = m.item_id left join bottles bt on bt.item_id = m.item_id left join fz on fz.item_id = m.item_id
$function$;

-- Đối chiếu nguyên liệu cân
create or replace function public._weigh_calc(p_outlet uuid, p_date date, p_lines jsonb, p_weighs jsonb, p_pending_waste boolean, p_at timestamp with time zone)
 RETURNS TABLE(ingredient_id uuid, name text, unit text, net_qty numeric, expected_qty numeric, diff_qty numeric, used_qty numeric, limit_qty numeric, over boolean, counted boolean, required boolean, parts jsonb, items jsonb, estimated boolean, since_date date, since_at timestamp with time zone, prev_qty numeric, in_qty numeric, other_qty numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pct numeric; v_min numeric; v_org uuid;
begin
  select o.org_id into v_org from outlets o where o.id = p_outlet;
  select coalesce(max(s.diff_pct), 5), coalesce(max(s.diff_min_g), 3) into v_pct, v_min from org_kitchen_settings s where s.org_id = v_org;
  return query
  with it as (select * from public._weigh_items(p_outlet, p_date)),
  mp as (select * from public._weigh_map(v_org)),
  pt as materialized (select * from public._weigh_parts(p_outlet, p_date, p_weighs)),
  lw as materialized (select * from public._last_weighs(p_outlet, p_date)),
  sk as (select distinct (e->>'ingredient_id')::uuid raw_id from jsonb_array_elements(coalesce(p_weighs, '[]'::jsonb)) e where coalesce((e->>'skip')::boolean, false)),
  cc as materialized (select * from public._cup_calc(p_outlet, p_date, p_lines, p_weighs, p_pending_waste, p_at)),
  -- 0206: món đang có ly trên sổ thì chai tồn làm từ ly; chỉ phần ly chi nhánh tự chia thêm (extra) mới lấy gam
  mk as (
    select (l->>'product_id')::uuid pid, k.kind, k.q
      from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l left join cc on cc.product_id = (l->>'product_id')::uuid
      cross join lateral (values ('left', case when cc.product_id is null then coalesce((l->>'left_qty')::int, 0) else 0 end),
                                 ('waste', coalesce((l->>'waste_qty')::int, 0) - coalesce(cc.waste_cups, 0))) k(kind, q)
    union all select cc.product_id, 'extra', cc.extra from cc),
  need as (
    -- nguyên liệu nằm trong chai tồn (và chai hủy khi chưa trừ kho), theo mặt hàng thật sự bị trừ ở chi nhánh này
    select lg.item_id, sum(case when k.kind <> 'waste' then lg.qty else 0 end) in_left, sum(case when k.kind = 'waste' then lg.qty else 0 end) in_waste,
           sum(case when k.kind = 'extra' then lg.qty else 0 end) in_extra
      from mk k
      cross join lateral public._parts_stock_need(k.pid, public.current_recipe(k.pid, p_date), 'chai', null, k.q) n
      join ingredients ni on ni.id = n.ingredient_id and ni.grp <> 'packaging'
      cross join lateral public._weigh_ledger(p_outlet, n.ingredient_id, n.qty) lg
     where k.q > 0
     group by lg.item_id
  ),
  bk as (
    select m.item_id, coalesce(sum(sm.qty_delta), 0) q,
           coalesce(sum(-sm.qty_delta) filter (where sm.reason = 'sale_packaging' and s.after_last), 0) used,
           coalesce(sum(sm.qty_delta) filter (where sm.reason in ('transfer_in', 'transfer_adjust', 'purchase') and s.after_last), 0) got
      from mp m left join lw on lw.raw_id = m.raw_id join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id
      cross join lateral (select sm.business_date <= p_date and (sm.business_date = p_date or (lw.business_date is not null and
                           (sm.business_date > lw.business_date or (sm.business_date = lw.business_date and coalesce(case when sm.ref_table = 'orders' then public._sale_at(sm.ref_id) end, sm.created_at) > lw.at)))) as after_last) s
     where not (p_at is not null and sm.ref_table = 'orders' and sm.business_date >= p_date and coalesce(public._sale_at(sm.ref_id), sm.created_at) > p_at) -- 0196: bán sau giờ đong
       and not (p_pending_waste and exists (select 1 from day_ends d where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active'
                 and ((sm.ref_table = 'day_ends' and sm.ref_id = d.id)
                      or (sm.ref_table = 'stock_transfers' and sm.ref_id in (select t.id from stock_transfers t where t.day_end_id = d.id)))))
     group by m.item_id
  ),
  per_item as (
    select m.raw_id, m.item_id, m.factor,
           coalesce(bk.q, 0) - coalesce(need.in_left, 0) - case when p_pending_waste then coalesce(need.in_waste, 0) else 0 end as expected, coalesce(need.in_extra, 0) > 0 has_extra,
           coalesce(bk.used, 0) used, coalesce(bk.got, 0) got,
           -- loại bấm Bỏ qua: số ước tính như hôm qua gồm cả phần vừa chia thêm ra ly, trừ ra
           greatest(coalesce((select sum(p.item_qty) from pt p where p.item_id = m.item_id and p.state <> 'het'), 0)
             - case when m.raw_id in (select sk.raw_id from sk) then coalesce(need.in_extra, 0) else 0 end, 0) counted
      from mp m left join bk on bk.item_id = m.item_id left join need on need.item_id = m.item_id
     where m.raw_id in (select it.ingredient_id from it)
  ),
  per_raw as (
    select pi.raw_id, sum(pi.counted * pi.factor) net, sum(pi.expected * pi.factor) expected, sum(pi.used * pi.factor) used, sum(pi.got * pi.factor) got, bool_or(pi.has_extra) has_extra,
           jsonb_agg(jsonb_build_object('item_id', pi.item_id, 'counted', pi.counted, 'expected', pi.expected))
             filter (where pi.counted <> 0 or pi.expected <> 0) items
      from per_item pi group by pi.raw_id
  ),
  by_state as (
    select p.ingredient_id raw_id, jsonb_agg(jsonb_build_object('state', s.state, 'net', s.net, 'raw', s.raw) order by s.ord) parts
      from (select p2.ingredient_id, p2.state, sum(p2.net_qty) net, sum(p2.raw_qty) raw,
                   array_position(array['goc', 'ngam', 'san', 'dong', 'ly_tuoi', 'ly_dong', 'het'], p2.state) ord
              from pt p2 group by p2.ingredient_id, p2.state) s
      join (select distinct pt.ingredient_id from pt) p on p.ingredient_id = s.ingredient_id
     group by p.ingredient_id
  )
  select it.ingredient_id, it.name, it.unit, round(pr.net, 1), round(pr.expected, 1), round(pr.net, 1) - round(pr.expected, 1),
         round(pr.used, 1), round(greatest(pr.used * v_pct / 100, v_min), 1),
         abs(round(pr.net, 1) - round(pr.expected, 1)) > round(greatest(pr.used * v_pct / 100, v_min), 1),
         bs.raw_id is not null or not it.required, it.required, coalesce(bs.parts, '[]'::jsonb), coalesce(pr.items, '[]'::jsonb),
         it.ingredient_id in (select sk.raw_id from sk), lw.business_date, lw.at, round(lw.net_qty, 1), round(pr.got, 1),
         case when lw.raw_id is not null then round(pr.expected, 1) - round(lw.net_qty, 1) - round(pr.got, 1) + round(pr.used, 1) end
    from it join per_raw pr on pr.raw_id = it.ingredient_id
    left join by_state bs on bs.raw_id = it.ingredient_id
    left join lw on lw.raw_id = it.ingredient_id
   where bs.raw_id is not null or it.required or pr.has_extra
   order by it.sort_order, it.name;
end $function$;

-- Lưu kết quả cân và kiểm ly
create or replace function public._post_day_end_weighs(p_outlet uuid, p_date date, p_day_end uuid, p_lines jsonb, p_weighs jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c record; x jsonb; v_over int := 0; v_names text := ''; k record; v_miss text; v_reason text; v_default text; it jsonb; v_org uuid; d numeric; v_cups text;
begin
  if not exists (select 1 from public._weigh_items(p_outlet, p_date)) then return; end if;
  -- 0194: ngày không bắt buộc kiểm mà không gửi số nào thì bỏ qua cả phần: không chỉnh sổ, không trả bếp
  if coalesce(jsonb_array_length(p_weighs), 0) = 0 and not (select s.due from public._weigh_schedule(p_outlet, p_date) s) then
    update day_ends set weigh_skipped = true where id = p_day_end;
    return;
  end if;
  select org_id into v_org from outlets where id = p_outlet;
  select s.weigh_default_reason into v_default from org_kitchen_settings s where s.org_id = v_org;
  select string_agg(cc.name, ', ') into v_miss from public._weigh_calc(p_outlet, p_date, p_lines, p_weighs, false, (select de.weighed_at from day_ends de where de.id = p_day_end)) cc where not cc.counted;
  if v_miss is not null then
    raise exception 'Chưa cân đủ nguyên liệu: %. Quay lại bước Kiểm nguyên liệu tồn: cân, bấm Hết hoặc bấm Bỏ qua, rồi lưu lại.', v_miss using errcode = 'P0001';
  end if;
  for c in select * from public._weigh_calc(p_outlet, p_date, p_lines, p_weighs, false, (select de.weighed_at from day_ends de where de.id = p_day_end)) loop
    -- lý do, ghi chú: phần tử app gửi cho nguyên liệu này (app mới theo gốc; app cũ theo mặt hàng đã nấu)
    select e into x from jsonb_array_elements(coalesce(p_weighs, '[]'::jsonb)) e
     where (e->>'ingredient_id')::uuid = c.ingredient_id
        or ((e->>'ingredient_id')::uuid in (select mp.item_id from public._weigh_map(v_org) mp where mp.raw_id = c.ingredient_id) and not e ? 'lines')
     limit 1;
    v_reason := left(nullif(btrim(coalesce(x->>'reason', '')), ''), 120);
    if c.estimated then v_reason := 'Chưa cân, ước tính như hôm qua'; end if;
    if c.over and v_reason is null then v_reason := nullif(btrim(coalesce(v_default, '')), ''); end if;
    if c.over and v_reason is null then
      raise exception '% lệch % %, vượt mức cho phép. Quay lại bước Đối chiếu và chọn lý do cho dòng này.', c.name, round(c.diff_qty), c.unit using errcode = 'P0001';
    end if;
    insert into day_end_weighs (day_end_id, ingredient_id, gross_qty, tare_qty, net_qty, expected_qty, diff_qty, used_qty, limit_qty, over, reason, note, basis, estimated, since_date, prev_qty, in_qty, other_qty)
    select p_day_end, c.ingredient_id, coalesce(sum(p.gross_qty), 0), coalesce(sum(p.tare_each * p.box_count), 0), greatest(c.net_qty, 0), c.expected_qty, c.diff_qty,
           c.used_qty, c.limit_qty, c.over, v_reason, left(nullif(btrim(coalesce(x->>'note', '')), ''), 200), 'raw', c.estimated, c.since_date, c.prev_qty, c.in_qty, c.other_qty
      from public._weigh_parts(p_outlet, p_date, p_weighs) p where p.ingredient_id = c.ingredient_id;
    -- Chỉnh từng sổ trạng thái về đúng số cân của trạng thái đó
    for it in select * from jsonb_array_elements(c.items) loop
      d := round((it->>'counted')::numeric - (it->>'expected')::numeric, 3);
      if d <> 0 then
        insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
        values (p_outlet, (it->>'item_id')::uuid, d, 'count_adjust', 'day_ends', p_day_end, p_date);
      end if;
    end loop;
    if c.over then
      v_over := v_over + 1;
      v_names := v_names || case when v_names = '' then '' else ', ' end || c.name || case when c.diff_qty < 0 then ' thiếu ' else ' thừa ' end
                 || round(abs(c.diff_qty)) || ' ' || c.unit || case when c.estimated then ' (chưa cân, ước tính)' else '' end;
    end if;
  end loop;
  insert into day_end_weigh_parts (day_end_id, ingredient_id, item_id, state, box_id, box_label, tare_each, box_count, gross_qty, net_qty, item_qty, raw_qty, product_id, cups)
  select p_day_end, p.ingredient_id, p.item_id, p.state, p.box_id, p.box_label, p.tare_each, p.box_count, p.gross_qty, p.net_qty, p.item_qty, p.raw_qty, p.product_id, p.cups
    from public._weigh_parts(p_outlet, p_date, p_weighs) p
   where p.ingredient_id in (select ingredient_id from day_end_weighs where day_end_id = p_day_end)
     and (p.box_id is null or exists (select 1 from org_boxes b where b.id = p.box_id));
  v_cups := public._post_day_end_cups(p_outlet, p_date, p_day_end, p_lines, p_weighs); -- 0206
  if v_over > 0 or v_cups <> '' then
    v_names := concat_ws(', ', nullif(v_cups, ''), nullif(v_names, ''));
    perform public._notify(p_outlet, 'info', 'warn', 'Nguyên liệu lệch vượt mức ngày ' || to_char(p_date, 'DD/MM'), left(v_names, 300), '/bao-cao-ngay', 'weigh-over-' || p_day_end, 'managers');
  end if;

  -- Trả về bếp (0104): mặt hàng đã nấu có lô mới nhất đã hết hạn bán thì trả phần sẵn dùng và phần theo ly tươi vừa cân; cấp đông giữ lại
  for k in
    select lot.kitchen_id, jsonb_agg(jsonb_build_object('ingredient_id', p.item_id, 'qty', round(p.q, 1), 'cooked_on', lot.cooked_on)) as lines
      from (select dp.item_id, sum(dp.item_qty) q from day_end_weigh_parts dp join ingredients ci on ci.id = dp.item_id and ci.cooked_of is not null
             where dp.day_end_id = p_day_end and dp.state in ('san', 'ly_tuoi')
               and not exists (select 1 from day_end_weighs ew where ew.day_end_id = p_day_end and ew.ingredient_id = dp.ingredient_id and ew.estimated) group by dp.item_id having round(sum(dp.item_qty), 1) > 0
            union all select public._cup_item(dc.product_id, 'fresh'), dc.fresh from day_end_cups dc where dc.day_end_id = p_day_end and dc.fresh > 0) p
      cross join lateral public._cooked_last_lot(p_outlet, p.item_id) lot
     where lot.sell_until <= p_date
       and coalesce((select s.auto_return_expired from org_kitchen_settings s join outlets o on o.org_id = s.org_id where o.id = p_outlet), false) -- 0195
     group by lot.kitchen_id
  loop
    perform public.fn_send_transfer(jsonb_build_object('from_outlet', p_outlet, 'to_outlet', k.kitchen_id, 'kind', 'return_expired', 'day_end_id', p_day_end,
      'client_id', md5('tra-ve-' || p_day_end::text || '-' || k.kitchen_id::text)::uuid, 'lines', k.lines,
      'note', 'Hết hạn bán · ghi cuối ngày ' || to_char(p_date, 'DD/MM')));
  end loop;
end $function$;

-- Ghi cuối ngày
create or replace function public.fn_post_day_end(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_cash int := nullif(p->>'cash_counted_vnd', '')::int;
  v_tr int := nullif(p->>'transfer_counted_vnd', '')::int;
  v_id uuid; v_left int; v_waste int; v_ecash int; v_etr int; v_open int; v_dmg jsonb;
  v_topup int := coalesce(nullif(p->>'cash_topup_vnd', '')::int, 0); v_lack int; v_bg int; v_cut jsonb := '[]'::jsonb; d record; v_got int;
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
  -- 0137: ghi cuối ngày cho hôm nay mở từ day_end_open (Tùng 10/12 10:36); ghi bù ngày trước không chặn giờ
  if v_date = public.vn_today() and (now() at time zone 'Asia/Ho_Chi_Minh')::time < coalesce((public._att_settings(v_outlet)).day_end_open, '10:40') then
    raise exception 'Ghi cuối ngày mở từ %. Quay lại sau giờ đó.', to_char(coalesce((public._att_settings(v_outlet)).day_end_open, '10:40'), 'HH24:MI') using errcode = 'P0001';
  end if;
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
  -- 0205: phần đã bù ở lần bàn giao sau lúc kiểm tiền, không quá số thiếu
  v_bg := least(public._handover_topup(v_outlet, v_date, false),
    greatest(coalesce(v_open, 0) + public._cash_given(v_outlet, v_date, true) - public._cash_taken(v_outlet, v_date) - public._shift_expense(v_outlet, v_date) + v_ecash - coalesce(v_cash, 0), 0));
  -- 0201: tiền nhân viên bù (Tùng 23/12 10:04)
  if v_topup < 0 then raise exception 'Số tiền bù không được âm' using errcode = 'P0001'; end if;
  if v_topup > 0 then
    v_lack := coalesce(v_open, 0) + public._cash_given(v_outlet, v_date, true) - public._cash_taken(v_outlet, v_date) - public._shift_expense(v_outlet, v_date) + v_ecash - coalesce(v_cash, 0) - v_bg;
    if v_cash is null then raise exception 'Chưa ghi số tiền đếm được nên chưa ghi tiền bù được.' using errcode = 'P0001'; end if;
    if v_lack <= public._cash_ignore(v_outlet) then
      raise exception 'Két không còn thiếu nên không cần bù. Số trên app vừa đổi, mở lại bước Kiểm tiền để xem.' using errcode = 'P0001';
    end if;
    if v_topup > v_lack then
      raise exception 'Số bù (%) nhiều hơn số đang thiếu (%). Mở lại bước Kiểm tiền, sửa số bù.', public._vnd(v_topup), public._vnd(v_lack) using errcode = 'P0001';
    end if;
  end if;
  -- 0145: lệch tiền mặt quá mức bỏ qua thì bắt buộc lý do (Tùng 10/12 19:59)
  if v_cash is not null and abs(v_cash + v_topup + v_bg - coalesce(v_open, 0) - public._cash_given(v_outlet, v_date, true) + public._cash_taken(v_outlet, v_date) + public._shift_expense(v_outlet, v_date) - v_ecash) > public._cash_ignore(v_outlet)
     and btrim(coalesce(p->>'cash_diff_reason', '')) = '' then
    raise exception 'Tiền mặt lệch %. Chọn lý do lệch rồi lưu lại.', public._vnd(abs(v_cash + v_topup + v_bg - coalesce(v_open, 0) - public._cash_given(v_outlet, v_date, true) + public._cash_taken(v_outlet, v_date) + public._shift_expense(v_outlet, v_date) - v_ecash)) using errcode = 'P0001';
  end if;

  insert into day_ends (outlet_id, client_id, business_date, cash_counted_vnd, transfer_counted_vnd, cash_open_vnd, expected_cash_vnd, expected_transfer_vnd, money_note, cash_diff_reason, cash_topup_vnd)
  values (v_outlet, v_client, v_date, v_cash, v_tr, v_open, v_ecash, v_etr, nullif(btrim(coalesce(p->>'money_note', '')), ''), nullif(btrim(coalesce(p->>'cash_diff_reason', '')), ''), v_topup)
  returning id into v_id;
  insert into day_end_lines (day_end_id, product_id, left_qty, waste_qty)
  select v_id, (x->>'product_id')::uuid, coalesce((x->>'left_qty')::int, 0), coalesce((x->>'waste_qty')::int, 0)
    from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x
   where coalesce((x->>'left_qty')::int, 0) > 0 or coalesce((x->>'waste_qty')::int, 0) > 0;
  select coalesce(sum(left_qty), 0), coalesce(sum(waste_qty), 0) into v_left, v_waste from day_end_lines where day_end_id = v_id;
  update day_ends set left_total = v_left, waste_total = v_waste where id = v_id;

  -- 0206: chai hủy cũng lấy ly chia sẵn trước, như lúc bán
  for d in select product_id, waste_qty from day_end_lines where day_end_id = v_id and waste_qty > 0 loop
    v_got := public._take_cups(v_outlet, d.product_id, d.waste_qty, 'waste', 'day_ends', v_id, v_date);
    if v_got > 0 then v_cut := v_cut || jsonb_build_object('product', d.product_id, 'cups', v_got); end if;
  end loop;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select v_outlet, public._stock_item(v_outlet, n.ingredient_id), -sum(public._stock_qty(v_outlet, n.ingredient_id, n.qty)), 'waste', 'day_ends', v_id, v_date
    from (select x.ingredient_id, x.qty from day_end_lines dl, lateral public._parts_stock_need(dl.product_id, public.current_recipe(dl.product_id, v_date), 'chai', null, dl.waste_qty) x
           where dl.day_end_id = v_id and dl.waste_qty > 0
          union all
          select cn.raw_id, -cn.qty * (c->>'cups')::int from jsonb_array_elements(v_cut) c, lateral public._cup_need((c->>'product')::uuid, v_date) cn) n
   group by public._stock_item(v_outlet, n.ingredient_id) having round(sum(n.qty), 6) > 0;

  -- Hủy hàng hỏng (0074, 0082): có người hủy, người phụ trách
  v_dmg := public._post_day_end_damage(v_outlet, v_date, v_id, coalesce(p->'damage', '[]'::jsonb),
                                       nullif(p->>'damage_by', '')::uuid, nullif(p->>'damage_resp', '')::uuid);
  -- Cân nguyên liệu đã nấu và đối chiếu (0099): chỉ ở chi nhánh dùng bếp, sau khi chai hủy và hàng hỏng đã trừ kho
  perform public._post_day_end_leftovers(v_outlet, v_date, v_id, p);
  if coalesce(jsonb_array_length(p->'weighs'), 0) > 0 then update day_ends set weighed_at = public._weigh_at(v_date, p->>'weighed_at') where id = v_id; end if; -- 0196
  perform public._post_day_end_weighs(v_outlet, v_date, v_id, coalesce(p->'lines', '[]'::jsonb), coalesce(p->'weighs', '[]'::jsonb));
  -- 0206: chai tồn làm từ ly chia sẵn thì vẫn nằm trên sổ ly
  update day_end_lines dl set left_cups = case when exists (select 1 from day_end_cups dc where dc.day_end_id = v_id and dc.product_id = dl.product_id) then dl.left_qty
      else least(dl.left_qty, greatest(floor((select coalesce(sum(public._item_bal(v_outlet, i.id)), 0) from ingredients i where i.cup_of = dl.product_id)), 0))::int end
   where dl.day_end_id = v_id and dl.left_qty > 0;
  return jsonb_build_object('id', v_id, 'left_total', v_left, 'waste_total', v_waste, 'expected_cash_vnd', v_ecash, 'expected_transfer_vnd', v_etr,
                            'cash_open_vnd', v_open, 'damage', v_dmg);
end $function$;

-- Đơn bán trước giờ đong ghi sau khi lưu
create or replace function public.trg_sale_before_weigh()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_de uuid; v_at timestamptz; m record; q numeric; v_p uuid; c day_end_cups; v_e int;
begin
  select d.id, d.weighed_at into v_de, v_at from day_ends d
   where d.outlet_id = new.outlet_id and d.business_date = new.business_date and d.status = 'active' and d.weighed_at is not null;
  if v_de is null or coalesce(public._sale_at(new.ref_id), new.created_at) > v_at then return null; end if;
  -- 0206: đơn ghi, sửa, hủy sau khi đã đếm ly: sổ ly giữ đúng số đếm, chỉ sửa số thiếu, dư
  select cup_of into v_p from ingredients where id = new.ingredient_id;
  if v_p is not null then
    select * into c from day_end_cups dc where dc.day_end_id = v_de and dc.product_id = v_p;
    if c.id is null then return null; end if;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    values (new.outlet_id, new.ingredient_id, -new.qty_delta, 'count_adjust', 'day_ends', v_de, new.business_date);
    v_e := c.expected_qty + new.qty_delta::int;
    update day_end_cups dc set expected_qty = v_e, short_qty = greatest(v_e - (c.fresh + c.frozen + c.left_qty), 0),
           extra_qty = greatest(c.fresh + c.frozen + c.left_qty - greatest(v_e, 0), 0) where dc.id = c.id;
    return null;
  end if;
  select mp.raw_id, mp.factor into m from outlets o cross join lateral public._weigh_map(o.org_id) mp where o.id = new.outlet_id and mp.item_id = new.ingredient_id;
  if m.raw_id is null or not exists (select 1 from day_end_weighs w where w.day_end_id = v_de and w.ingredient_id = m.raw_id) then return null; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  values (new.outlet_id, new.ingredient_id, -new.qty_delta, 'count_adjust', 'day_ends', v_de, new.business_date);
  q := round(new.qty_delta * m.factor, 1);
  update day_end_weighs w set expected_qty = w.expected_qty + q, diff_qty = w.diff_qty - q, used_qty = greatest(w.used_qty - q, 0), over = abs(w.diff_qty - q) > w.limit_qty
   where w.day_end_id = v_de and w.ingredient_id = m.raw_id;
  return null;
end $function$;

-- Hoàn tác ghi cuối ngày
create or replace function public.fn_reverse_day_end(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v day_ends; w uuid; g uuid; tr stock_transfers;
begin
  select * into v from day_ends where id = p_id for update;
  if not found or auth.uid() is null or not public.can_access_outlet(v.outlet_id) then
    raise exception 'Không tìm thấy bản ghi cuối ngày' using errcode = '42501';
  end if;
  if v.status <> 'active' then raise exception 'Bản ghi này đã hoàn tác rồi' using errcode = 'P0001'; end if;
  if not public.can_manage_outlet(v.outlet_id) then
    select id into g from day_end_edit_grants where outlet_id = v.outlet_id and business_date = v.business_date and used_at is null order by created_at desc limit 1;
    if g is null then
      raise exception 'Báo cáo cuối ngày % đã gửi chủ nên nhân viên không sửa được. Nhờ chủ cơ sở bấm "Cho sửa báo cáo".', to_char(v.business_date, 'DD/MM') using errcode = '42501';
    end if;
    update day_end_edit_grants set used_at = now(), used_by = auth.uid(), used_day_end_id = p_id where id = g;
  end if;
  update day_ends set status = 'reversed', reversed_by = auth.uid(), reversed_at = now() where id = p_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select outlet_id, ingredient_id, -qty_delta, 'reversal', 'day_ends', p_id, business_date
    from stock_movements where ref_table = 'day_ends' and ref_id = p_id and reason in ('waste', 'count_adjust');
  for w in select id from waste_records where day_end_id = p_id and status = 'active' for update loop
    update waste_records set status = 'reversed', reversal_reason = 'Hoàn tác ghi cuối ngày', reversed_by = auth.uid(), reversed_at = now() where id = w;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    select outlet_id, ingredient_id, -qty_delta, 'reversal', 'waste_records', w, business_date
      from stock_movements where ref_table = 'waste_records' and ref_id = w and reason = 'waste';
  end loop;
  -- 0104: phiếu trả về bếp chưa được nhận thì hủy, kho chi nhánh cộng lại
  for tr in select * from stock_transfers where day_end_id = p_id for update loop
    if public._transfer_state(tr.id) = 'sent' then
      insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
      select m.outlet_id, m.ingredient_id, -m.qty_delta, 'reversal', 'stock_transfers', tr.id, public.vn_today(), auth.uid() from stock_movements m
       where m.ref_table = 'stock_transfers' and m.ref_id = tr.id and m.reason = 'transfer_out';
      insert into stock_transfer_events (transfer_id, kind, note, created_by) values (tr.id, 'cancelled', 'Hoàn tác ghi cuối ngày', auth.uid());
    end if;
  end loop;
  return jsonb_build_object('id', p_id, 'reversed', true);
end $function$;

-- Kiểm kho: thêm ly chia sẵn
create or replace function public.fn_post_count(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_mode text := coalesce(nullif(p->>'mode', ''), 'count');
  v_id uuid; v_date date := public.vn_today(); v_book numeric; v_n int := 0; r record; v_org uuid; v_base boolean; v_loss numeric := 0; v_weighs jsonb := coalesce(p->'weighs', '[]'::jsonb);
  v_cups jsonb := coalesce(p->'cups', '[]'::jsonb);
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_mode not in ('count', 'reset') then raise exception 'Cách ghi kiểm kho không đúng' using errcode = 'P0001'; end if;
  if v_mode = 'reset' and not public.can_manage_outlet(v_outlet) then
    raise exception 'Chỉ chủ cơ sở và admin được kiểm lại từ đầu, không ghi Hao hụt' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from stock_counts where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  select org_id into v_org from outlets where id = v_outlet;
  if exists (select 1 from jsonb_array_elements(v_weighs) e where coalesce((e->>'skip')::boolean, false)) then
    raise exception 'Kiểm kho không nhận số ước tính. Loại nào chưa cân thì để trống.' using errcode = 'P0001';
  end if;
  -- 0206: đếm ly chia sẵn, p.cups = [{product_id, fresh, frozen}]
  if exists (select 1 from jsonb_array_elements(v_cups) c cross join lateral (values (c->>'fresh'), (c->>'frozen')) z(q)
              where nullif(z.q, '') is not null and (z.q::numeric < 0 or z.q::numeric <> trunc(z.q::numeric))) then
    raise exception 'Số ly phải là số nguyên, từ 0' using errcode = 'P0001';
  end if;
  -- bếp cân đồ cấp đông thì ghi vào sổ cấp đông
  if (select model from outlets where id = v_outlet) = 'KITCHEN' then
    perform public._frozen_item(c.id) from ingredients c where c.cooked_of in (select (e->>'ingredient_id')::uuid from jsonb_array_elements(v_weighs) e
      where exists (select 1 from jsonb_array_elements(coalesce(e->'lines', '[]'::jsonb)) l where l->>'state' = 'dong'));
  end if;
  insert into stock_counts (outlet_id, client_id, business_date, reason, note, kind, guided)
  values (v_outlet, v_client, v_date, p->>'reason', p->>'note', v_mode, p ? 'mode') returning id into v_id;
  for r in
    select (x->>'ingredient_id')::uuid as ingredient_id, (x->>'qty_actual')::numeric as qty_actual, coalesce(nullif(x->>'reason', ''), p->>'reason') as reason
      from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x
    union all
    -- Nguyên liệu cân theo hộp: mọi sổ của loại đó (gốc, sơ chế, sẵn dùng, cấp đông) về đúng số vừa cân
    select m.item_id, coalesce(sum(pt.item_qty) filter (where pt.state <> 'het'), 0), p->>'reason'
      from public._weigh_map(v_org) m left join public._weigh_parts(v_outlet, v_date, v_weighs) pt on pt.item_id = m.item_id
     where m.raw_id in (select w.ingredient_id from public._weigh_parts(v_outlet, v_date, v_weighs) w)
     group by m.item_id, m.raw_id
    having m.item_id = m.raw_id or count(pt.item_id) > 0 or exists (select 1 from stock_movements sm where sm.outlet_id = v_outlet and sm.ingredient_id = m.item_id)
    union all
    select public._cup_item((c->>'product_id')::uuid, z.st), z.q::numeric, p->>'reason'
      from jsonb_array_elements(v_cups) c cross join lateral (values ('fresh', nullif(c->>'fresh', '')), ('frozen', nullif(c->>'frozen', ''))) z(st, q)
     where z.q is not null
       and (z.q::numeric <> 0 or exists (select 1 from ingredients i join stock_movements sm on sm.ingredient_id = i.id and sm.outlet_id = v_outlet
                                          where i.cup_of = (c->>'product_id')::uuid and i.cup_state = z.st))
  loop
    continue when r.qty_actual is null or r.qty_actual < 0;
    v_base := p ? 'mode' and not public._was_counted(v_outlet, r.ingredient_id, v_id) and not exists (select 1 from ingredients where id = r.ingredient_id and cup_of is not null);
    select coalesce(sum(qty_delta), 0) into v_book from stock_movements
     where outlet_id = v_outlet and ingredient_id = r.ingredient_id;
    insert into stock_count_lines (stock_count_id, ingredient_id, qty_book, qty_actual, reason, baseline)
    values (v_id, r.ingredient_id, v_book, r.qty_actual,
            case when r.reason in ('shrink','spoiled','purchase_missed','cook_wrong','other') then r.reason end, v_base);
    if r.qty_actual <> v_book then
      insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
      values (v_outlet, r.ingredient_id, r.qty_actual - v_book, 'count_adjust', 'stock_counts', v_id, v_date);
      if v_mode = 'count' and not v_base then v_loss := v_loss - (r.qty_actual - v_book) * coalesce(public._std_unit_cost(r.ingredient_id, v_date), 0); end if;
    end if;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Chưa nhập số thực tế nào' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', v_id, 'lines', v_n, 'loss_vnd', round(v_loss));
end $function$;

-- Xem lệch trước khi lưu kiểm kho
create or replace function public.fn_count_preview(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_org uuid; v_date date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = v_outlet;
  return coalesce((
    with pt as materialized (select * from public._weigh_parts(v_outlet, v_date, coalesce(p->'weighs', '[]'::jsonb))),
    mp as materialized (select * from public._weigh_map(v_org)),
    rows as (
      select z.id, z.actual, b.book, (z.actual - b.book) * coalesce(public._std_unit_cost(z.id, v_date), 0) money
        from (select (x->>'ingredient_id')::uuid id, (x->>'qty_actual')::numeric actual from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x) z
        cross join lateral (select coalesce(sum(sm.qty_delta), 0) book from stock_movements sm where sm.outlet_id = v_outlet and sm.ingredient_id = z.id) b
      union all
      -- nguyên liệu: cộng mọi trạng thái về gam gốc
      select q.raw_id, sum(q.actual * q.factor), sum(q.book * q.factor), sum((q.actual - q.book) * coalesce(public._std_unit_cost(q.item_id, v_date), 0))
        from (select m.raw_id, m.item_id, m.factor, coalesce((select sum(pt.item_qty) from pt where pt.item_id = m.item_id and pt.state <> 'het'), 0) actual,
                     coalesce((select sum(sm.qty_delta) from stock_movements sm where sm.outlet_id = v_outlet and sm.ingredient_id = m.item_id), 0) book
                from mp m where m.raw_id in (select pt.ingredient_id from pt)) q
       group by q.raw_id)
    select jsonb_agg(jsonb_build_object('ingredient_id', r.id, 'name', i.name, 'unit', i.unit, 'grp', i.grp, 'book', round(r.book, 1), 'actual', round(r.actual, 1),
             'money', round(r.money), 'priced', public._std_unit_cost(r.id, v_date) is not null, 'baseline', not public._was_counted(v_outlet, r.id)) order by i.grp desc, i.sort_order, i.name)
      from rows r join ingredients i on i.id = r.id), '[]'::jsonb)
    -- 0206: ly chia sẵn
    || coalesce((select jsonb_agg(jsonb_build_object('product_id', pr.id, 'cup_state', z.st, 'name', pr.name || case z.st when 'fresh' then ' (ly sẵn dùng)' else ' (ly cấp đông)' end,
             'unit', 'ly', 'grp', 'cup', 'book', b.book, 'actual', z.q::int, 'money', round((z.q::int - b.book) * coalesce(public._cup_unit_cost(pr.id, v_date), 0)),
             'priced', public._cup_unit_cost(pr.id, v_date) is not null, 'baseline', false) order by pr.sort_order, z.st)
      from jsonb_array_elements(coalesce(p->'cups', '[]'::jsonb)) c join products pr on pr.id = (c->>'product_id')::uuid
      cross join lateral (values ('fresh', nullif(c->>'fresh', '')), ('frozen', nullif(c->>'frozen', ''))) z(st, q)
      cross join lateral (select coalesce(sum(sm.qty_delta), 0)::int book from ingredients i join stock_movements sm on sm.ingredient_id = i.id and sm.outlet_id = v_outlet
                           where i.cup_of = pr.id and i.cup_state = z.st) b
     where z.q is not null and (z.q::int <> 0 or b.book <> 0)), '[]'::jsonb);
end $function$;

-- ===== 5. Phiếu giao, phiếu trả =====
-- Bếp giao hàng thì trừ lần lượt loại đang có rồi lùi về bước trước (R2). p_from: 'frozen' | 'ready' | 'soaked'. p_need: gam của loại đó.
create or replace function public._draw_down(p_t stock_transfers, p_line uuid, p_raw uuid, p_from text, p_need numeric) returns void
language plpgsql security definer set search_path = public as $$
declare r ingredients; v_y numeric; v_s numeric; v_left numeric := p_need; v_unit numeric; st text; v_item uuid; v_take numeric; v_can boolean;
begin
  select * into r from ingredients where id = p_raw;
  v_y := public._yield(p_raw); v_s := coalesce(nullif(r.soak_ratio, 0), 1);
  if p_from = 'soaked' then v_y := 1; end if;  -- p_need đang tính bằng gam sơ chế
  foreach st in array array['frozen', 'ready', 'soaked', 'raw'] loop
    exit when v_left <= 0.0005;
    v_can := case st when 'frozen' then p_from = 'frozen' when 'ready' then p_from in ('frozen', 'ready') when 'soaked' then p_from <> 'raw' else true end;
    continue when not v_can;
    v_item := case st when 'frozen' then (select f.id from ingredients f join ingredients c on c.id = f.frozen_of where c.cooked_of = p_raw)
                      when 'ready' then (select id from ingredients where cooked_of = p_raw order by created_at limit 1)
                      when 'soaked' then (select id from ingredients where soaked_of = p_raw order by created_at limit 1) else p_raw end;
    continue when v_item is null;
    -- 1 đơn vị của kho này thành bao nhiêu gam hàng giao
    v_unit := case st when 'soaked' then case when p_from = 'soaked' then 1 else v_y / v_s end when 'raw' then case when p_from = 'soaked' then v_s else v_y end else 1 end;
    v_take := case when st = 'raw' then v_left / v_unit else least(v_left / v_unit, greatest(public._item_bal(p_t.from_outlet, v_item), 0)) end;
    continue when v_take <= 0;
    v_left := v_left - v_take * v_unit;
    v_take := round(v_take, 3);
    continue when v_take <= 0;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
    values (p_t.from_outlet, v_item, -v_take, 'transfer_out', 'stock_transfers', p_t.id, p_t.business_date, auth.uid());
    insert into stock_transfer_draws (transfer_id, line_id, raw_id, need_qty, item_id, qty) values (p_t.id, p_line, p_raw, round(p_need, 3), v_item, v_take);
  end loop;
end $$;

-- Dòng phiếu: {ingredient_id, qty, cooked_on} hoặc ly {product_id, state: fresh|frozen, qty, cooked_on}
create or replace function public.fn_send_transfer(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_from uuid := (p->>'from_outlet')::uuid; v_to uuid := (p->>'to_outlet')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_lines jsonb := coalesce(p->'lines', '[]'::jsonb); v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_kind text := nullif(p->>'kind', ''); v_prefix text; t stock_transfers; it ingredients; v_line uuid; v_own numeric; v_raw uuid; n record;
  v_org uuid; v_id uuid; v_code text; v_n int; v_date date := public.vn_today(); x jsonb; v_i int := 0; v_cups int := 0; v_ing uuid; v_qty numeric; v_down boolean;
begin
  if auth.uid() is null or not public.can_access_outlet(v_from) then raise exception 'Bạn không có quyền lập phiếu ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id, code into v_id, v_code from stock_transfers where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'code', v_code, 'duplicate', true); end if;
  end if;
  select org_id into v_org from outlets where id = v_from;
  if v_to is null or v_to = v_from or not exists (select 1 from outlets where id = v_to and org_id = v_org) then raise exception 'Chọn nơi nhận là một cơ sở khác trong chuỗi'; end if;
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then raise exception 'Phiếu chưa có dòng hàng nào'; end if;
  if v_kind is null then
    v_kind := case when (select model from outlets where id = v_from) <> 'KITCHEN' and (select model from outlets where id = v_to) = 'KITCHEN' then 'return_other' else 'deliver' end;
  end if;
  if v_kind not in ('deliver', 'return_expired', 'return_other') then raise exception 'Loại phiếu không đúng'; end if;
  v_prefix := case when v_kind = 'deliver' then 'PG-' else 'TV-' end;
  v_down := v_kind = 'deliver' and (select model from outlets where id = v_from) = 'KITCHEN';

  perform pg_advisory_xact_lock(hashtext('transfer-' || v_from::text));
  select count(*) + 1 into v_n from stock_transfers where from_outlet = v_from and business_date = v_date and code like v_prefix || '%';
  v_code := v_prefix || to_char(v_date, 'DDMM') || '-' || lpad(v_n::text, 2, '0');
  insert into stock_transfers (org_id, code, from_outlet, to_outlet, business_date, note, client_id, created_by, kind, plan_id, day_end_id)
  values (v_org, v_code, v_from, v_to, v_date, left(v_note, 200), v_client, auth.uid(), v_kind, nullif(p->>'plan_id', '')::uuid, nullif(p->>'day_end_id', '')::uuid)
  returning * into t;
  v_id := t.id;

  for x in select * from jsonb_array_elements(v_lines) loop
    v_i := v_i + 1;
    v_qty := (x->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then raise exception 'Dòng % chưa có số lượng. Chỉ nhập số dương.', v_i; end if;
    if nullif(x->>'product_id', '') is not null then
      if not exists (select 1 from products where id = (x->>'product_id')::uuid and org_id = v_org) then raise exception 'Dòng % có món không thuộc danh mục', v_i; end if;
      v_ing := public._cup_item((x->>'product_id')::uuid, coalesce(x->>'state', 'fresh'));
    elsif nullif(x->>'raw_id', '') is not null then
      -- Hàng đã chế biến gọi theo hàng gốc: mặt hàng chưa từng có thì tạo
      if not exists (select 1 from ingredients where id = (x->>'raw_id')::uuid and org_id = v_org) then raise exception 'Dòng % có mặt hàng không thuộc danh mục', v_i; end if;
      v_ing := case x->>'state' when 'ngam' then public._soaked_item((x->>'raw_id')::uuid) when 'dong' then public._frozen_item(public._cooked_item((x->>'raw_id')::uuid))
                                when 'san' then public._cooked_item((x->>'raw_id')::uuid) else (x->>'raw_id')::uuid end;
    else v_ing := (x->>'ingredient_id')::uuid; end if;
    select * into it from ingredients where id = v_ing and org_id = v_org;
    if it.id is null then raise exception 'Dòng % có mặt hàng không thuộc danh mục', v_i; end if;
    if it.cup_of is not null then
      if v_qty <> trunc(v_qty) then raise exception 'Số ly phải là số nguyên (dòng %)', v_i; end if;
      v_cups := v_cups + v_qty::int;
    end if;
    insert into stock_transfer_lines (transfer_id, line_no, ingredient_id, qty, cooked_on) values (v_id, v_i, v_ing, v_qty, nullif(x->>'cooked_on', '')::date) returning id into v_line;

    if it.cup_of is not null then
      -- Ly có sẵn đúng loại thì trừ trước (vd ly chi nhánh trả về); phần còn thiếu trừ nguyên liệu theo công thức
      v_own := least(v_qty, floor(greatest(public._item_bal(v_from, v_ing), 0)));
      if v_own > 0 then
        insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
        values (v_from, v_ing, -v_own, 'transfer_out', 'stock_transfers', v_id, v_date, auth.uid());
        insert into stock_transfer_draws (transfer_id, line_id, item_id, qty) values (v_id, v_line, v_ing, v_own);
      end if;
      if v_qty > v_own then
        if not exists (select 1 from public._cup_need(it.cup_of, v_date)) then
          raise exception '% chưa có công thức nên chưa giao theo ly được. Giao theo từng nguyên liệu.', (select name from products where id = it.cup_of);
        end if;
        for n in select c.raw_id, c.qty * (v_qty - v_own) as need, i.cooked_at_kitchen from public._cup_need(it.cup_of, v_date) c join ingredients i on i.id = c.raw_id loop
          if v_down then perform public._draw_down(t, v_line, n.raw_id, case when not n.cooked_at_kitchen then 'raw' when it.cup_state = 'frozen' then 'frozen' else 'ready' end, n.need);
          else
            insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
            select v_from, lg.item_id, -round(lg.qty, 3), 'transfer_out', 'stock_transfers', v_id, v_date, auth.uid() from public._weigh_ledger(v_from, n.raw_id, n.need) lg;
            insert into stock_transfer_draws (transfer_id, line_id, raw_id, need_qty, item_id, qty)
            select v_id, v_line, n.raw_id, n.need, lg.item_id, round(lg.qty, 3) from public._weigh_ledger(v_from, n.raw_id, n.need) lg;
          end if;
        end loop;
      end if;
    elsif v_down and (it.cooked_of is not null or it.soaked_of is not null or it.frozen_of is not null) then
      v_raw := public._dry_of(v_ing);
      perform public._draw_down(t, v_line, v_raw, case when it.frozen_of is not null then 'frozen' when it.cooked_of is not null then 'ready' else 'soaked' end, v_qty);
    else
      insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
      values (v_from, v_ing, -v_qty, 'transfer_out', 'stock_transfers', v_id, v_date, auth.uid());
    end if;
  end loop;
  insert into stock_transfer_events (transfer_id, kind, note, created_by) values (v_id, 'sent', v_note, auth.uid());
  -- Phiếu trả lập từ việc chủ nhờ: việc đó coi như xong
  update stock_tasks k set status = 'done', transfer_id = v_id, done_by = auth.uid(), done_at = now(),
         done_qty = coalesce((select sum(l.qty) from stock_transfer_lines l where l.transfer_id = v_id and l.ingredient_id = k.item_id and l.cooked_on is not distinct from k.cooked_on), 0)
   where k.status = 'open' and k.outlet_id = v_from and k.action = 'return' and k.id in (select z::uuid from jsonb_array_elements_text(coalesce(p->'task_ids', '[]'::jsonb)) z);
  perform public._notify(v_to, 'info', 'info',
    (select name from outlets where id = v_from) || case when v_kind = 'deliver' then ' gửi hàng · ' else ' trả hàng về · ' end || v_code,
    case when v_cups > 0 then v_cups || ' ly · ' else '' end || v_i || ' dòng hàng · ' || public._person_label(auth.uid()) || ' lập · bấm để kiểm và nhận', '/giao-hang/' || v_id, 'transfer-sent-' || v_id, 'all');
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

-- Xem lại phiếu trước khi gửi (PG07): gửi thử trong một khối rồi hủy khối đó, nên không ghi gì; trả đúng dòng phiếu kèm bếp sẽ trừ kho nào
create or replace function public.fn_transfer_preview(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; r jsonb;
begin
  begin
    v := public.fn_send_transfer(p - 'client_id' - 'task_ids');
    r := public.fn_stock_transfers((p->>'from_outlet')::uuid, null, (v->>'id')::uuid)->0;
    raise exception 'xem thử' using errcode = 'BB001';
  exception when sqlstate 'BB001' then null;
  end;
  return r;
end $$;

-- Hàng về kho nào ở nơi nhận. p_dest: 'ready' | 'frozen', chỉ dùng khi bếp nhận hàng trả (R5).
drop function public._transfer_in_item(stock_transfers, uuid);
create function public._transfer_in_item(t stock_transfers, p_ing uuid, p_dest text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare i ingredients; v_kitchen boolean;
begin
  select * into i from ingredients where id = p_ing;
  v_kitchen := (select model from outlets where id = t.to_outlet) = 'KITCHEN';
  if t.kind <> 'deliver' and v_kitchen then
    -- khô vào kho gốc, ngâm vào sơ chế, hàng tươi sẵn dùng vào cấp đông trừ khi bếp chọn kho sẵn dùng; ly vẫn giữ theo ly
    if i.cup_of is not null then return public._cup_item(i.cup_of, case when p_dest = 'ready' then 'fresh' else 'frozen' end); end if;
    if i.cooked_of is not null then return case when p_dest = 'ready' then p_ing else public._frozen_item(p_ing) end; end if;
    if i.frozen_of is not null and p_dest = 'ready' then return i.frozen_of; end if;
    return p_ing;
  end if;
  -- 0129: bếp giao đồ cấp đông cho chi nhánh thì vào đồ đã nấu cùng loại
  if t.kind = 'deliver' and not v_kitchen and i.frozen_of is not null then return i.frozen_of; end if;
  return p_ing;
end $$;
revoke all on function public._transfer_in_item(stock_transfers, uuid, text) from public, anon, authenticated;


-- Hủy phiếu
create or replace function public.fn_cancel_transfer(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid := (p->>'transfer_id')::uuid; v_note text := btrim(coalesce(p->>'note', '')); t stock_transfers;
begin
  select * into t from stock_transfers where id = v_id for update;
  if t.id is null or auth.uid() is null or not (t.created_by = auth.uid() or public.can_manage_outlet(t.from_outlet)) then
    raise exception 'Chỉ người lập phiếu hoặc chủ cơ sở gửi mới hủy được phiếu' using errcode = '42501';
  end if;
  if public._transfer_state(v_id) <> 'sent' then raise exception 'Phiếu đã được nhận nên không hủy được. Cần trả hàng thì lập phiếu chiều ngược lại.'; end if;
  if v_note = '' then raise exception 'Cần ghi lý do hủy phiếu'; end if;
  -- 0206: đảo đúng những kho đã trừ lúc gửi (một dòng có thể trừ nhiều kho)
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  select m.outlet_id, m.ingredient_id, -m.qty_delta, 'reversal', 'stock_transfers', v_id, public.vn_today(), auth.uid()
    from stock_movements m where m.ref_table = 'stock_transfers' and m.ref_id = v_id and m.reason = 'transfer_out';
  update stock_tasks set status = 'open', transfer_id = null, done_qty = null, done_by = null, done_at = null where transfer_id = v_id and status = 'done';
  insert into stock_transfer_events (transfer_id, kind, note, created_by) values (v_id, 'cancelled', v_note, auth.uid());
  perform public._notify(t.to_outlet, 'info', 'info', 'Phiếu ' || t.code || ' đã hủy', public._person_label(auth.uid()) || ': "' || v_note || '"', '/giao-hang/' || v_id, 'transfer-cancel-' || v_id, 'all');
  return jsonb_build_object('id', v_id);
end $function$;

-- Nhận phiếu
create or replace function public.fn_receive_transfer(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid := (p->>'transfer_id')::uuid; t stock_transfers; l record; x jsonb; v_q numeric; v_diff int := 0; v_keep int; v_exp date; v_item uuid; v_dest text; v_cold boolean;
begin
  select * into t from stock_transfers where id = v_id for update;
  if t.id is null or auth.uid() is null or not public.can_access_outlet(t.to_outlet) then raise exception 'Chỉ người ở cơ sở nhận mới xác nhận được phiếu này' using errcode = '42501'; end if;
  if public._transfer_state(v_id) <> 'sent' then raise exception 'Phiếu này đã được nhận hoặc đã hủy'; end if;
  select coalesce((select cooked_sell_days from org_kitchen_settings where org_id = t.org_id), 2) into v_keep;
  for l in select * from stock_transfer_lines where transfer_id = v_id order by line_no loop
    -- 0206: bếp nhận hàng trả chọn kho sẵn dùng hay cấp đông cho từng dòng: p.dests = [{line_id, dest}]
    select d->>'dest' into v_dest from jsonb_array_elements(coalesce(p->'dests', '[]'::jsonb)) d where (d->>'line_id')::uuid = l.id limit 1;
    v_item := public._transfer_in_item(t, l.ingredient_id, v_dest);
    update stock_transfer_lines set received_item = v_item where id = l.id;
    select frozen_of is not null or cup_state is not distinct from 'frozen' into v_cold from ingredients where id = v_item;
    v_exp := case when l.cooked_on is not null and v_item = l.ingredient_id and not v_cold then l.cooked_on + v_keep
                   when t.kind = 'deliver' and exists (select 1 from ingredients fi where fi.id = l.ingredient_id and fi.frozen_of is not null) then public.vn_today() end;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, expires_at, created_by)
    values (t.to_outlet, v_item, l.qty, 'transfer_in', 'stock_transfers', v_id, public.vn_today(), v_exp, auth.uid());
  end loop;
  insert into stock_transfer_events (transfer_id, kind, note, created_by) values (v_id, 'received', nullif(btrim(coalesce(p->>'note', '')), ''), auth.uid());
  for x in select * from jsonb_array_elements(coalesce(p->'checks', '[]'::jsonb)) loop
    v_q := (x->>'qty')::numeric;
    select * into l from stock_transfer_lines where id = (x->>'line_id')::uuid and transfer_id = v_id;
    if l.id is null then raise exception 'Dòng cân lại không thuộc phiếu này'; end if;
    if v_q is null or v_q < 0 then raise exception 'Số cân lại phải là số dương'; end if;
    if v_q <> trunc(v_q) and exists (select 1 from ingredients where id = l.ingredient_id and cup_of is not null) then raise exception 'Số ly phải là số nguyên'; end if;
    if v_q <> l.qty then
      insert into stock_transfer_events (transfer_id, line_id, kind, qty, created_by) values (v_id, l.id, 'reweighed', v_q, auth.uid());
      v_diff := v_diff + 1;
    end if;
  end loop;
  perform public._notify(t.from_outlet, 'info', case when v_diff > 0 then 'warn' else 'ok' end,
    (select name from outlets where id = t.to_outlet) || ' đã nhận ' || t.code,
    public._person_label(auth.uid()) || case when v_diff > 0 then ' cân lại khác ' || v_diff || ' dòng · chờ chủ chốt' else ' xác nhận đủ' end,
    '/giao-hang/' || v_id, 'transfer-recv-' || v_id, 'all');
  if v_diff > 0 then
    perform public._notify(t.to_outlet, 'info', 'warn', 'Cần chốt khối lượng · ' || t.code,
      v_diff || ' dòng nơi nhận cân lại khác số trên phiếu · chọn số nào là chuẩn', '/giao-hang/' || v_id, 'transfer-dispute-' || v_id, 'managers');
  end if;
  return jsonb_build_object('id', v_id, 'reweighed', v_diff);
end $function$;

-- Chốt số khi nơi nhận đếm khác
create or replace function public.fn_resolve_transfer_line(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_line uuid := (p->>'line_id')::uuid; v_chosen text := p->>'chosen'; l stock_transfer_lines; t stock_transfers; w stock_transfer_events;
begin
  select * into l from stock_transfer_lines where id = v_line;
  select * into t from stock_transfers where id = l.transfer_id for update;
  if t.id is null or auth.uid() is null or not (public.can_manage_outlet(t.from_outlet) or public.can_manage_outlet(t.to_outlet)) then
    raise exception 'Chỉ chủ cơ sở chốt được khối lượng' using errcode = '42501';
  end if;
  if v_chosen is null or v_chosen not in ('sender', 'receiver') then raise exception 'Chọn lấy số trên phiếu hay số nơi nhận cân'; end if;
  select * into w from stock_transfer_events where line_id = v_line and kind = 'reweighed' order by seq desc limit 1;
  if w.id is null then raise exception 'Dòng này không có số cân lại nào để chốt'; end if;
  if exists (select 1 from stock_transfer_events where line_id = v_line and kind = 'resolved') then raise exception 'Dòng này đã chốt rồi'; end if;
  insert into stock_transfer_events (transfer_id, line_id, kind, qty, chosen, note, created_by)
  values (t.id, v_line, 'resolved', case when v_chosen = 'receiver' then w.qty else l.qty end, v_chosen, nullif(btrim(coalesce(p->>'note', '')), ''), auth.uid());
  if v_chosen = 'receiver' then
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
    values (t.to_outlet, coalesce(l.received_item, public._transfer_in_item(t, l.ingredient_id)), w.qty - l.qty, 'transfer_adjust', 'stock_transfers', t.id, public.vn_today(), auth.uid());
  end if;
  return jsonb_build_object('transfer_id', t.id, 'state', public._transfer_state(t.id));
end $function$;

-- Danh sách và chi tiết phiếu
create or replace function public.fn_stock_transfers(p_outlet uuid, p_since date DEFAULT NULL::date, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'code', t.code, 'kind', t.kind, 'business_date', t.business_date, 'note', t.note, 'created_at', t.created_at, 'created_by', public._person_label(t.created_by),
      'from_outlet', t.from_outlet, 'from_name', fo.name, 'from_model', fo.model, 'to_outlet', t.to_outlet, 'to_name', tt.name, 'to_model', tt.model,
      'direction', case when t.from_outlet = p_outlet then 'out' else 'in' end,
      'state', public._transfer_state(t.id),
      'received_at', (select min(e.created_at) from stock_transfer_events e where e.transfer_id = t.id and e.kind = 'received'),
      'can_resolve', public.can_manage_outlet(t.from_outlet) or public.can_manage_outlet(t.to_outlet),
      'can_cancel', t.created_by = auth.uid() or public.can_manage_outlet(t.from_outlet),
      'plan', case when t.plan_id is null then null else (select jsonb_build_object('id', dp.id, 'date', (dp.created_at at time zone 'Asia/Ho_Chi_Minh')::date,
                  'days', coalesce((select s.plan_days from org_kitchen_settings s where s.org_id = t.org_id), 3),
                  'products', coalesce((select jsonb_agg(jsonb_build_object('name', pr.short_name, 'cups', c.cups) order by pr.short_name)
                                from delivery_plan_cups c join products pr on pr.id = c.product_id where c.plan_id = dp.id and c.outlet_id = t.to_outlet), '[]'::jsonb),
                  'lines', coalesce((select jsonb_object_agg(l.ingredient_id, l.qty) from delivery_plan_lines l where l.plan_id = dp.id and l.outlet_id = t.to_outlet), '{}'::jsonb))
                from delivery_plans dp where dp.id = t.plan_id) end,
      'lines', (select jsonb_agg(jsonb_build_object('id', l.id, 'ingredient_id', l.ingredient_id, 'name', coalesce(pr.name, raw.name, i.name), 'unit', i.unit, 'grp', i.grp,
                  'cooked', i.cooked_of is not null,
                  -- 0206: ly chia sẵn, trạng thái của dòng, bếp đã trừ kho nào, nhận vào kho nào
                  'product_id', i.cup_of, 'cup_state', i.cup_state,
                  'state', case when i.cup_state = 'frozen' or i.frozen_of is not null then 'dong' when i.cup_state = 'fresh' or i.cooked_of is not null then 'san' when i.soaked_of is not null then 'ngam' else 'goc' end,
                  'label', case when i.soaked_of is not null then raw.prep_label when i.cooked_of is not null then raw.ready_label end,
                  'dest', case when l.received_item is null then null when exists (select 1 from ingredients ri where ri.id = l.received_item and (ri.frozen_of is not null or ri.cup_state = 'frozen')) then 'frozen'
                               when exists (select 1 from ingredients ri where ri.id = l.received_item and (ri.cooked_of is not null or ri.cup_state = 'fresh')) then 'ready' end,
                  'draws', coalesce((select jsonb_agg(jsonb_build_object('raw_id', dr.raw_id, 'name', coalesce(dp2.name, rw.name, di.name), 'unit', di.unit, 'need', dr.need_qty, 'qty', dr.qty,
                               'from', case when di.cup_of is not null then 'ly' when di.frozen_of is not null then 'dong' when di.cooked_of is not null then 'san' when di.soaked_of is not null then 'ngam' else 'goc' end,
                               'label', case when di.soaked_of is not null then rw.prep_label when di.cooked_of is not null then rw.ready_label else rw.raw_label end) order by rw.sort_order, rw.name, dr.created_at)
                             from stock_transfer_draws dr join ingredients di on di.id = dr.item_id left join ingredients rw on rw.id = dr.raw_id left join products dp2 on dp2.id = di.cup_of
                            where dr.line_id = l.id), '[]'::jsonb), 'qty', l.qty, 'cooked_on', l.cooked_on,
                  'reweighed', (select w.qty from stock_transfer_events w where w.line_id = l.id and w.kind = 'reweighed' order by w.seq desc limit 1),
                  'chosen', (select r.chosen from stock_transfer_events r where r.line_id = l.id and r.kind = 'resolved' limit 1),
                  'final_qty', coalesce((select r.qty from stock_transfer_events r where r.line_id = l.id and r.kind = 'resolved' limit 1), l.qty)) order by l.line_no)
                from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id left join ingredients raw on raw.id = public._dry_of(i.id) left join products pr on pr.id = i.cup_of where l.transfer_id = t.id),
      'events', (select jsonb_agg(jsonb_build_object('kind', e.kind, 'at', e.created_at, 'by', public._person_label(e.created_by), 'note', e.note, 'qty', e.qty, 'chosen', e.chosen,
                  'line', (select coalesce(pr.name, raw.name, i.name) from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id left join ingredients raw on raw.id = public._dry_of(i.id) left join products pr on pr.id = i.cup_of where l.id = e.line_id)) order by e.seq)
                from stock_transfer_events e where e.transfer_id = t.id)
    ) order by t.created_at desc)
    from stock_transfers t join outlets fo on fo.id = t.from_outlet join outlets tt on tt.id = t.to_outlet
    where (t.from_outlet = p_outlet or t.to_outlet = p_outlet)
      and (p_id is not null and t.id = p_id or p_id is null and not t.hidden and t.business_date >= coalesce(p_since, public.vn_today() - 30))), '[]'::jsonb);
end $function$;

drop function public.fn_transfer_cup_lines(jsonb);

-- ===== 7. Tồn kho: ly theo sổ, hàng còn thuộc đợt giao nào =====
create or replace function public._stock_lots(p_outlet uuid, p_item uuid) returns table (lot_date date, expires_at date, qty numeric)
language sql stable security definer set search_path = public as $$
  with bal as (select coalesce(sum(qty_delta), 0) as b from stock_movements where outlet_id = p_outlet and ingredient_id = p_item),
  ins as (
    select m.business_date as lot_date, max(m.expires_at) as expires_at, sum(m.qty_delta) as q
      from stock_movements m
     where m.outlet_id = p_outlet and m.ingredient_id = p_item and m.qty_delta > 0 and m.reason in ('batch_in', 'transfer_in', 'purchase', 'freeze_in')
     group by m.business_date),
  ord as (select i.*, coalesce(sum(i.q) over (order by i.lot_date desc rows between unbounded preceding and 1 preceding), 0) as before from ins i)
  select o.lot_date, o.expires_at, least(o.q, greatest(0, (select b from bal) - o.before))
    from ord o
   where (select b from bal) - o.before > 0
   order by o.lot_date desc
$$;

-- Giao trước bán trước: số đang còn xếp vào đợt giao mới nhất trước, dư thì lùi về đợt cũ hơn; dư nữa là không rõ ngày giao
create or replace function public._fresh_lots(p_outlet uuid, p_item uuid, p_qty numeric)
returns table (transfer_id uuid, code text, received_on date, cooked_on date, sell_until date, delivered numeric, qty numeric)
language sql stable security definer set search_path = public as $$
  with o as (select x.*, coalesce((select s.cooked_sell_days from org_kitchen_settings s where s.org_id = x.org_id), 2) keep from outlets x where x.id = p_outlet),
  ins as (
    select t.id, t.code, (rv.at at time zone 'Asia/Ho_Chi_Minh')::date rd, l.cooked_on co, l.cooked_on + o.keep su,
           sum(coalesce((select r.qty from stock_transfer_events r where r.line_id = l.id and r.kind = 'resolved' limit 1), l.qty)) q
      from o join stock_transfers t on t.to_outlet = o.id and (t.kind = 'deliver' or o.model = 'KITCHEN')
      join stock_transfer_lines l on l.transfer_id = t.id and l.cooked_on is not null and coalesce(l.received_item, l.ingredient_id) = p_item
      join lateral (select min(e.created_at) at from stock_transfer_events e where e.transfer_id = t.id and e.kind = 'received') rv on rv.at is not null
     where t.business_date > public.vn_today() - 60
     group by 1, 2, 3, 4, 5),
  ord as (select i.*, coalesce(sum(i.q) over (order by i.co desc, i.rd desc, i.code desc rows between unbounded preceding and 1 preceding), 0) as before from ins i where i.q > 0)
  select a.id, a.code, a.rd, a.co, a.su, a.q, least(a.q, p_qty - a.before) from ord a where p_qty - a.before > 0.05
  union all
  select null, null, null, null, null, null, p_qty - coalesce((select sum(q) from ins), 0) where p_qty - coalesce((select sum(q) from ins), 0) > 0.05
$$;
create or replace function public._lots_json(p_outlet uuid, p_item uuid, p_qty numeric) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('transfer_id', l.transfer_id, 'code', l.code, 'received_on', l.received_on, 'cooked_on', l.cooked_on, 'sell_until', l.sell_until,
           'delivered', l.delivered, 'qty', round(l.qty, 1)) order by l.cooked_on nulls first, l.received_on, l.code), '[]'::jsonb)
    from public._fresh_lots(p_outlet, p_item, p_qty) l where p_item is not null and p_qty > 0.05
$$;

create or replace function public.fn_stock_overview(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o outlets; v_today date := public.vn_today(); w day_ends; l day_ends; v_cups jsonb;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into o from outlets where id = p_outlet;
  -- w: lần kiểm nguyên liệu gần nhất; l: lần ghi cuối ngày gần nhất (chai tồn)
  select d.* into w from day_ends d where d.outlet_id = p_outlet and d.status = 'active' and exists (select 1 from day_end_weighs x where x.day_end_id = d.id) order by d.business_date desc limit 1;
  select d.* into l from day_ends d where d.outlet_id = p_outlet and d.status = 'active' order by d.business_date desc limit 1;
  -- 0206: ly lấy thẳng từ sổ kho, trừ phần đang nằm trong chai tồn chưa bán (bán sau lần ghi thì trừ chai tồn trước)
  with b as (
    select i.cup_of pid, sum(m.qty_delta) filter (where i.cup_state = 'fresh') f, sum(m.qty_delta) filter (where i.cup_state = 'frozen') z
      from ingredients i join stock_movements m on m.ingredient_id = i.id and m.outlet_id = p_outlet where i.cup_of is not null and i.org_id = o.org_id group by i.cup_of),
  h as (
    select b.pid, coalesce(b.f, 0) f, coalesce(b.z, 0) z, coalesce((select greatest(dl.left_cups - coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
             where od.outlet_id = p_outlet and od.status = 'active' and ol.product_id = dl.product_id and od.placed_at > coalesce(l.weighed_at, l.created_at)), 0), 0)
             from day_end_lines dl where dl.day_end_id = l.id and dl.product_id = b.pid), 0) held from b),
  s as (select pid, held, greatest(f - held, 0) f, greatest(z - greatest(held - greatest(f, 0), 0), 0) z from h)
  select coalesce(jsonb_agg(jsonb_build_object('product_id', s.pid, 'name', p.name, 'fresh', s.f::int, 'frozen', s.z::int, 'held', s.held,
           'fresh_id', fi.id, 'frozen_id', zi.id, 'lots', public._lots_json(p_outlet, fi.id, s.f),
           'frozen_since', case when s.z > 0 then (select min(sl.lot_date) from public._stock_lots(p_outlet, zi.id) sl) end) order by p.sort_order), '[]'::jsonb) into v_cups
    from s join products p on p.id = s.pid left join ingredients fi on fi.cup_of = s.pid and fi.cup_state = 'fresh' left join ingredients zi on zi.cup_of = s.pid and zi.cup_state = 'frozen'
   where s.f + s.z > 0;
  return jsonb_build_object(
    'kitchen', o.model = 'KITCHEN',
    'weighed', case when w.id is null then null else jsonb_build_object('date', w.business_date, 'at', coalesce(w.weighed_at, w.created_at)) end,
    'schedule', (select to_jsonb(s) from public._weigh_schedule(p_outlet, v_today) s),
    'cups', v_cups,
    -- vật tư, bột: đã đếm thật lần nào chưa
    'counted', coalesce((select jsonb_agg(i.id) from ingredients i where i.org_id = o.org_id and i.status = 'active' and i.grp <> 'main' and public._was_counted(p_outlet, i.id)), '[]'::jsonb),
    'items', coalesce((
      with mp as materialized (select * from public._weigh_map(o.org_id)),
      bk as materialized (
        select m.item_id, sum(sm.qty_delta) q, min(sm.business_date) d0,
               coalesce(sum(-sm.qty_delta) filter (where sm.reason in ('sale_packaging', 'batch_use', 'transfer_out') and (sm.reason = 'sale_packaging' or o.model = 'KITCHEN')
                 and sm.business_date > v_today - 14), 0) * m.factor used
          from mp m join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id group by m.item_id, m.factor),
      -- phần để chung nằm trong chai tồn chưa bán (phần làm từ ly đã trừ ở sổ ly)
      held as (
        select lg.item_id, sum(lg.qty) q from (
            select dl.product_id, greatest(dl.left_qty - s.sold, 0) - greatest(dl.left_cups - s.sold, 0) n
              from day_end_lines dl cross join lateral (select coalesce(sum(ol.qty), 0) sold from orders od join order_lines ol on ol.order_id = od.id
                     where od.outlet_id = p_outlet and od.status = 'active' and ol.product_id = dl.product_id and od.placed_at > coalesce(l.weighed_at, l.created_at)) s
             where dl.day_end_id = l.id) h
          cross join lateral public._cup_need(h.product_id, v_today) nd
          join ingredients ni on ni.id = nd.raw_id and ni.grp = 'main'
          cross join lateral public._weigh_ledger(p_outlet, nd.raw_id, nd.qty * h.n) lg
         where h.n > 0 and o.model <> 'KITCHEN' group by lg.item_id),
      -- nguyên liệu nằm trong ly chia sẵn: chỉ để tính đủ bán mấy ngày
      cup_g as (
        select lg.item_id, sum(lg.qty) q from jsonb_array_elements(v_cups) c
          cross join lateral public._cup_need((c->>'product_id')::uuid, v_today) nd
          cross join lateral public._weigh_ledger(p_outlet, nd.raw_id, nd.qty * ((c->>'fresh')::int + (c->>'frozen')::int)) lg group by lg.item_id),
      cup_u as (
        select nd.raw_id, sum(-sm.qty_delta * nd.qty / public._yield(nd.raw_id)) used, min(sm.business_date) d0
          from ingredients ci join stock_movements sm on sm.ingredient_id = ci.id and sm.outlet_id = p_outlet and sm.reason = 'sale_packaging' and sm.business_date > v_today - 14
          cross join lateral public._cup_need(ci.cup_of, v_today) nd where ci.cup_of is not null and ci.org_id = o.org_id group by nd.raw_id),
      -- Sẵn dùng và cấp đông của chi nhánh chung một sổ: phần cấp đông lấy theo lần kiểm, bán trừ sẵn dùng trước
      fz as (select p.item_id, sum(p.item_qty) q from day_end_weigh_parts p where p.day_end_id = w.id and p.state = 'dong' group by p.item_id),
      x as (
        select mp.raw_id, mp.kind, mp.factor, bk.d0, coalesce(bk.used, 0) used, coalesce(bk.q, 0) - coalesce(held.q, 0) q, coalesce(cup_g.q, 0) cup_q,
               case when mp.kind = 'san' and o.model <> 'KITCHEN' then least(coalesce(fz.q, 0), greatest(coalesce(bk.q, 0) - coalesce(held.q, 0), 0)) else 0 end fq
          from mp left join bk on bk.item_id = mp.item_id left join held on held.item_id = mp.item_id left join cup_g on cup_g.item_id = mp.item_id left join fz on fz.item_id = mp.item_id
         where bk.item_id is not null or cup_g.item_id is not null),
      a0 as (
        select raw_id, min(d0) d0, sum(used) used, sum((q + cup_q) * factor) total,
               sum(q) filter (where kind = 'goc') dry, sum(q) filter (where kind = 'ngam') soaked, sum(q - fq) filter (where kind = 'san') ready,
               sum(case when kind = 'dong' then q else fq end) frozen from x group by raw_id),
      -- bán trừ sẵn dùng trước, hết thì tới phần cấp đông: sổ sẵn dùng âm thì bù từ cấp đông
      a as (
        select a0.raw_id, least(a0.d0, cup_u.d0) d0, a0.used + coalesce(cup_u.used, 0) used, a0.total, a0.dry, a0.soaked,
               case when o.model <> 'KITCHEN' and a0.ready < 0 and a0.frozen > 0 then least(a0.ready + a0.frozen, 0) else a0.ready end ready,
               case when o.model <> 'KITCHEN' and a0.ready < 0 and a0.frozen > 0 then greatest(a0.ready + a0.frozen, 0) else a0.frozen end frozen
          from a0 left join cup_u on cup_u.raw_id = a0.raw_id)
      select jsonb_agg(jsonb_build_object('ingredient_id', r.id, 'name', r.name, 'unit', r.unit, 'raw_label', r.raw_label, 'prep_label', r.prep_label, 'prep_next', r.prep_next, 'ready_label', r.ready_label,
               'has_ready', z.has, 'cooked_at_kitchen', r.cooked_at_kitchen,
               'soaked_id', (select s.id from ingredients s where s.soaked_of = r.id), 'ready_id', z.ready_id,
               'frozen_id', (select f.id from ingredients f join ingredients c on c.id = f.frozen_of where c.cooked_of = r.id),
               'dry', round(case when o.model <> 'KITCHEN' and not z.san then coalesce(a.dry, 0) + coalesce(a.ready, 0) / public._yield(r.id) else coalesce(a.dry, 0) end, 1),
               'soaked', round(coalesce(a.soaked, 0), 1),
               'ready', case when o.model = 'KITCHEN' or z.san then round(coalesce(a.ready, 0), 1) end,
               'frozen', round(coalesce(a.frozen, 0), 1),
               'lots', case when o.model <> 'KITCHEN' and z.san then public._lots_json(p_outlet, z.ready_id, coalesce(a.ready, 0)) else '[]'::jsonb end,
               'ratio', public._yield(r.id), 'total_raw', round(coalesce(a.total, 0), 1), 'use_raw', round(coalesce(a.used, 0) / greatest(1, least(14, v_today - coalesce(a.d0, v_today) + 1)), 2),
               -- Tùng 22/12 15:00: hạt ở chi nhánh sắp thiếu khi mọi trạng thái cộng lại không đủ bán 2 ngày
               'low', o.model <> 'KITCHEN' and coalesce(a.used, 0) > 0 and coalesce(a.total, 0) < 2 * a.used / greatest(1, least(14, v_today - coalesce(a.d0, v_today) + 1)))
             order by r.sort_order, r.name)
        from ingredients r left join a on a.raw_id = r.id
        cross join lateral (select 'san' = any (coalesce(r.weigh_states, array['goc'])) san, 'san' = any (coalesce(r.weigh_states, array['goc'])) or (o.model = 'KITCHEN' and r.cooked_at_kitchen) has,
                                   (select c.id from ingredients c where c.cooked_of = r.id) ready_id) z
       where r.org_id = o.org_id and r.status = 'active' and r.grp = 'main' and r.unit = 'g' and r.cooked_of is null and r.soaked_of is null and r.frozen_of is null), '[]'::jsonb));
end $$;

-- Hàng tươi đã tới hoặc quá hạn bán ở một chi nhánh, theo từng đợt giao; done: đã có việc chủ nhờ hôm nay
create or replace function public._due_stock(p_outlet uuid) returns table (item_id uuid, product_id uuid, name text, unit text, qty numeric, cooked_on date, sell_until date, code text, asked boolean)
language sql stable security definer set search_path = public as $$
  with o as (select public.fn_stock_overview(p_outlet) j
              where exists (select 1 from stock_transfers t join stock_transfer_lines l on l.transfer_id = t.id and l.cooked_on is not null and l.cooked_on < public.vn_today()
                             where t.to_outlet = p_outlet and t.kind = 'deliver' and t.business_date > public.vn_today() - 60)),
  s as (
    select (c->>'fresh_id')::uuid item, (c->>'product_id')::uuid pid, c->>'name' nm, 'ly' un, c->'lots' lots from o, jsonb_array_elements(o.j->'cups') c
    union all select (i->>'ready_id')::uuid, null, i->>'name', i->>'unit', i->'lots' from o, jsonb_array_elements(o.j->'items') i)
  select s.item, s.pid, s.nm, s.un, (z->>'qty')::numeric, (z->>'cooked_on')::date, (z->>'sell_until')::date, z->>'code',
         exists (select 1 from stock_tasks k where k.outlet_id = p_outlet and k.item_id = s.item and k.cooked_on is not distinct from (z->>'cooked_on')::date and k.status <> 'cancelled'
                    and (k.status = 'open' or k.business_date = public.vn_today()))
    from s, jsonb_array_elements(s.lots) z where (z->>'sell_until')::date <= public.vn_today()
$$;

create or replace function public.fn_due_stock(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(d) order by d.product_id is null, d.name, d.cooked_on) from public._due_stock(p_outlet) d), '[]'::jsonb);
end $$;

-- Một mặt hàng tươi (ly hoặc đồ đã chế biến): còn của đợt giao nào, vì sao ra số đó (PG14)
create or replace function public.fn_stock_item_lots(p_outlet uuid, p_item uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare i ingredients; o jsonb; v_qty numeric; v_lots jsonb; v_since date; v_frozen boolean; v_book numeric; v_mv jsonb;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into i from ingredients where id = p_item and (cup_of is not null or cooked_of is not null) and org_id = (select org_id from outlets where id = p_outlet);
  if i.id is null then raise exception 'Không tìm thấy mặt hàng này' using errcode = 'P0001'; end if;
  o := public.fn_stock_overview(p_outlet);
  v_frozen := i.cup_state = 'frozen';
  if i.cup_of is not null then
    select case when v_frozen then (c->>'frozen')::numeric else (c->>'fresh')::numeric end, case when v_frozen then '[]'::jsonb else c->'lots' end into v_qty, v_lots
      from jsonb_array_elements(o->'cups') c where (c->>'product_id')::uuid = i.cup_of;
  else
    select (c->>'ready')::numeric, c->'lots' into v_qty, v_lots from jsonb_array_elements(o->'items') c where (c->>'ready_id')::uuid = p_item;
  end if;
  v_qty := coalesce(v_qty, 0); v_lots := coalesce(v_lots, '[]'::jsonb);
  select min((l->>'received_on')::date) into v_since from jsonb_array_elements(v_lots) l;
  v_since := coalesce(v_since, public.vn_today() - 6);
  v_book := public._item_bal(p_outlet, p_item);
  select jsonb_build_object(
      'opening', coalesce(sum(m.qty_delta) filter (where m.business_date < v_since), 0),
      'got', coalesce(sum(m.qty_delta) filter (where m.business_date >= v_since and m.reason in ('transfer_in', 'transfer_adjust')), 0),
      'sold', coalesce(-sum(m.qty_delta) filter (where m.business_date >= v_since and m.ref_table = 'orders'), 0),
      'orders', count(distinct m.ref_id) filter (where m.business_date >= v_since and m.reason = 'sale_packaging' and exists (select 1 from orders d where d.id = m.ref_id and d.status = 'active')),
      'wasted', coalesce(-sum(m.qty_delta) filter (where m.business_date >= v_since and (m.ref_table = 'waste_records' or (m.ref_table = 'day_ends' and m.reason = 'waste'))), 0),
      'counted', coalesce(sum(m.qty_delta) filter (where m.business_date >= v_since and (m.reason = 'count_adjust' or (m.reason = 'reversal' and m.ref_table = 'day_ends'))), 0),
      'frozen', coalesce(sum(m.qty_delta) filter (where m.business_date >= v_since and m.ref_table in ('stock_freezes', 'thaws')), 0),
      'returned', coalesce(-sum(m.qty_delta) filter (where m.business_date >= v_since and m.ref_table = 'stock_transfers' and m.reason in ('transfer_out', 'reversal')), 0))
    into v_mv from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = p_item;
  return jsonb_build_object('item_id', p_item, 'product_id', i.cup_of, 'name', case when i.cup_of is not null then (select name from products where id = i.cup_of) else (select name from ingredients where id = i.cooked_of) end,
    'label', (select r.ready_label from ingredients r where r.id = i.cooked_of), 'unit', i.unit, 'frozen', coalesce(v_frozen, false), 'qty', v_qty, 'book', v_book, 'lots', v_lots, 'since', v_since, 'moves', v_mv,
    'frozen_since', case when v_frozen then (select min(sl.lot_date) from public._stock_lots(p_outlet, p_item) sl) end,
    'in', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'at', m.created_at, 'date', m.business_date, 'qty', m.qty_delta) order by m.created_at)
             from stock_movements m join stock_transfers t on t.id = m.ref_id where m.outlet_id = p_outlet and m.ingredient_id = p_item and m.reason = 'transfer_in' and m.business_date >= v_since), '[]'::jsonb),
    'freezes', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'at', f.created_at, 'qty', f.qty, 'by', public._person_label(f.created_by)) order by f.created_at desc)
             from stock_freezes f where f.outlet_id = p_outlet and p_item in (f.from_item, f.to_item) and f.status = 'active' and f.business_date = public.vn_today()), '[]'::jsonb));
end $$;

-- ===== 8. Cất đông ở chi nhánh, việc chủ nhờ làm (R4, R6) =====
create or replace function public._freeze(p_outlet uuid, p_item uuid, p_qty numeric, p_client uuid, p_task uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare i ingredients; v_to uuid; v_id uuid; v_bal numeric;
begin
  if p_client is not null then
    select id into v_id from stock_freezes where client_id = p_client;
    if v_id is not null then return v_id; end if;
  end if;
  select * into i from ingredients where id = p_item;
  if i.cup_state = 'fresh' then v_to := public._cup_item(i.cup_of, 'frozen');
  elsif i.cooked_of is not null then v_to := public._frozen_item(i.id);
  else raise exception 'Chỉ cất đông được ly chia sẵn hoặc hàng sẵn dùng' using errcode = 'P0001'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Số cất đông phải lớn hơn 0' using errcode = 'P0001'; end if;
  if i.cup_of is not null and p_qty <> trunc(p_qty) then raise exception 'Số ly phải là số nguyên' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('freeze-' || p_outlet::text));
  v_bal := public._item_bal(p_outlet, p_item);
  if p_qty > v_bal + 0.5 then
    raise exception 'Kho chỉ còn % % sẵn dùng. Sửa lại số cất đông.', to_char(greatest(floor(v_bal), 0), 'FM999999990'), i.unit using errcode = 'P0001';
  end if;
  insert into stock_freezes (outlet_id, from_item, to_item, qty, client_id, task_id) values (p_outlet, p_item, v_to, p_qty, p_client, p_task) returning id into v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (p_outlet, p_item, -p_qty, 'freeze_out', 'stock_freezes', v_id, public.vn_today(), auth.uid()),
         (p_outlet, v_to, p_qty, 'freeze_in', 'stock_freezes', v_id, public.vn_today(), auth.uid());
  return v_id;
end $$;

create or replace function public.fn_post_freeze(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet((p->>'outlet_id')::uuid) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return jsonb_build_object('id', public._freeze((p->>'outlet_id')::uuid, (p->>'item_id')::uuid, (p->>'qty')::numeric, nullif(p->>'client_id', '')::uuid, null));
end $$;

create or replace function public.fn_reverse_freeze(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f stock_freezes;
begin
  select * into f from stock_freezes where id = p_id for update;
  if f.id is null or auth.uid() is null or not public.can_access_outlet(f.outlet_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if f.status <> 'active' then raise exception 'Lần cất đông này đã hoàn tác rồi' using errcode = 'P0001'; end if;
  if not public.can_manage_outlet(f.outlet_id) and (f.created_by is distinct from auth.uid() or f.business_date <> public.vn_today()) then
    raise exception 'Nhân viên chỉ hoàn tác lần cất đông của mình trong ngày. Ngày khác thì nhờ chủ cơ sở.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'Cần ghi lý do hoàn tác' using errcode = 'P0001'; end if;
  update stock_freezes set status = 'reversed', reversal_reason = left(btrim(p_reason), 200), reversed_by = auth.uid(), reversed_at = now() where id = p_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (f.outlet_id, f.from_item, f.qty, 'reversal', 'stock_freezes', f.id, public.vn_today(), auth.uid()),
         (f.outlet_id, f.to_item, -f.qty, 'reversal', 'stock_freezes', f.id, public.vn_today(), auth.uid());
  return jsonb_build_object('id', p_id, 'reversed', true);
end $$;

-- Chủ gửi yêu cầu: {outlet_id, client_id, note, items: [{item_id, action, qty, cooked_on}]}
create or replace function public.fn_post_stock_tasks(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; x jsonb; i ingredients; v_n int := 0; v_txt text := '';
begin
  if auth.uid() is null or not public.can_manage_outlet(v_outlet) then raise exception 'Chỉ chủ cơ sở gửi được yêu cầu này' using errcode = '42501'; end if;
  if v_client is not null and exists (select 1 from stock_tasks where client_id = v_client) then return jsonb_build_object('duplicate', true); end if;
  for x in select * from jsonb_array_elements(coalesce(p->'items', '[]'::jsonb)) loop
    select * into i from ingredients where id = (x->>'item_id')::uuid and org_id = (select org_id from outlets where id = v_outlet);
    if i.id is null or (i.cup_state is distinct from 'fresh' and i.cooked_of is null) then raise exception 'Chỉ xử lý được ly chia sẵn hoặc hàng sẵn dùng' using errcode = 'P0001'; end if;
    if coalesce(x->>'action', '') not in ('sell', 'freeze', 'return') then raise exception 'Chọn bán nốt, cấp đông hoặc mang về bếp' using errcode = 'P0001'; end if;
    -- gửi lại cho cùng một đợt hàng thì bản cũ thôi hiệu lực
    update stock_tasks set status = 'cancelled', done_by = auth.uid(), done_at = now()
     where outlet_id = v_outlet and item_id = i.id and cooked_on is not distinct from nullif(x->>'cooked_on', '')::date and status = 'open';
    insert into stock_tasks (outlet_id, item_id, action, qty, cooked_on, note, client_id)
    values (v_outlet, i.id, x->>'action', (x->>'qty')::numeric, nullif(x->>'cooked_on', '')::date, left(nullif(btrim(coalesce(p->>'note', '')), ''), 200), v_client);
    v_n := v_n + 1;
    v_txt := v_txt || case when v_txt = '' then '' else ', ' end || case x->>'action' when 'sell' then 'bán nốt ' when 'freeze' then 'cấp đông ' else 'mang về bếp ' end
             || trim(to_char((x->>'qty')::numeric, 'FM999999990')) || ' ' || i.unit || ' ' || coalesce((select r.name from ingredients r where r.id = i.cooked_of), (select r.name from products r where r.id = i.cup_of));
  end loop;
  if v_n = 0 then raise exception 'Chưa chọn việc nào' using errcode = 'P0001'; end if;
  perform public._notify(v_outlet, 'info', 'info', 'Chủ nhờ làm ' || v_n || ' việc với hàng sắp hết hạn', left(upper(left(v_txt, 1)) || substr(v_txt, 2), 300), '/kho/viec-nho', 'stock-tasks-' || coalesce(v_client, gen_random_uuid()), 'all');
  return jsonb_build_object('count', v_n);
end $$;

-- Nhân viên xác nhận: cấp đông thì chuyển kho đúng số thật; bán nốt thì chỉ ghi đã biết. Mang về bếp xong khi gửi phiếu trả.
create or replace function public.fn_finish_stock_task(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k stock_tasks; v_q numeric := nullif(p->>'qty', '')::numeric;
begin
  select * into k from stock_tasks where id = (p->>'task_id')::uuid for update;
  if k.id is null or auth.uid() is null or not public.can_access_outlet(k.outlet_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if k.status = 'done' then return jsonb_build_object('id', k.id, 'duplicate', true); end if;
  if k.status <> 'open' then raise exception 'Chủ đã rút việc này' using errcode = 'P0001'; end if;
  if k.action = 'freeze' then
    if v_q is null or v_q < 0 then raise exception 'Ghi số đã cất đông' using errcode = 'P0001'; end if;
    if v_q > 0 then perform public._freeze(k.outlet_id, k.item_id, v_q, null, k.id); end if;
  elsif k.action = 'return' and coalesce(v_q, -1) <> 0 then
    raise exception 'Việc này xong khi gửi phiếu trả về bếp' using errcode = 'P0001';
  end if;
  update stock_tasks set status = 'done', done_qty = coalesce(v_q, qty), done_by = auth.uid(), done_at = now() where id = k.id;
  if k.action <> 'sell' and coalesce(v_q, k.qty) < k.qty then
    perform public._notify(k.outlet_id, 'info', 'warn', 'Hàng sắp hết hạn: làm ít hơn số đã nhờ',
      public._person_label(auth.uid()) || ' ghi ' || trim(to_char(coalesce(v_q, 0), 'FM999999990')) || ', bạn nhờ ' || trim(to_char(k.qty, 'FM999999990')) || ' ' || (select unit from ingredients where id = k.item_id),
      '/kho/viec-nho', 'stock-task-short-' || k.id, 'managers');
  end if;
  return jsonb_build_object('id', k.id);
end $$;

create or replace function public.fn_cancel_stock_task(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k stock_tasks;
begin
  select * into k from stock_tasks where id = p_id for update;
  if k.id is null or auth.uid() is null or not public.can_manage_outlet(k.outlet_id) then raise exception 'Chỉ chủ cơ sở rút được yêu cầu này' using errcode = '42501'; end if;
  if k.status <> 'open' then raise exception 'Việc này đã xong hoặc đã rút' using errcode = 'P0001'; end if;
  update stock_tasks set status = 'cancelled', done_by = auth.uid(), done_at = now() where id = p_id;
  return jsonb_build_object('id', p_id);
end $$;

create or replace function public.fn_stock_tasks(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'item_id', k.item_id, 'product_id', i.cup_of, 'name', coalesce(pr.name, r.name), 'label', r.ready_label, 'unit', i.unit,
             'action', k.action, 'qty', k.qty, 'cooked_on', k.cooked_on, 'note', k.note, 'status', k.status, 'done_qty', k.done_qty, 'transfer_id', k.transfer_id,
             'by', public._person_label(k.created_by), 'at', k.created_at, 'done_by', case when k.done_by is not null then public._person_label(k.done_by) end, 'done_at', k.done_at,
             'on_hand', public._item_bal(p_outlet, k.item_id)) order by k.status <> 'open', k.created_at desc)
    from stock_tasks k join ingredients i on i.id = k.item_id left join products pr on pr.id = i.cup_of left join ingredients r on r.id = i.cooked_of
   where k.outlet_id = p_outlet and k.status <> 'cancelled' and (k.status = 'open' or k.business_date >= public.vn_today() - 1)), '[]'::jsonb);
end $$;


-- Giá một ly chia sẵn để màn Hủy hàng hỏng hiện tiền ước tính
create or replace function public.fn_waste_unit_costs(p_outlet uuid, p_date date)
returns table (ingredient_id uuid, unit_cost numeric)
language plpgsql stable security definer set search_path to 'public' as $fn$
declare v_org uuid;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then
    raise exception 'Bạn không có quyền xem cơ sở này' using errcode = '42501';
  end if;
  select org_id into v_org from outlets where id = p_outlet;
  return query select i.id, public._waste_unit_cost(v_org, i.id, coalesce(p_date, public.vn_today()))
    from ingredients i where i.org_id = v_org and (i.status = 'active' or i.cup_of is not null);
end $fn$;
-- ===== 9. Chỗ khác dùng số tồn, số gam =====
-- Kế hoạch giao: nguyên liệu nằm trong ly chi nhánh đang có cũng tính là còn
create or replace function public.fn_delivery_plan(p_kitchen uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
                   where o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id and ri.ingredient_id = raw.id);
  return jsonb_build_object(
    'cups_per_day', v_cups, 'days', v_days,
    -- Nước đường (0120): công thức mẻ syrup đang dùng; bếp chọn giao syrup đã nấu hay nguyên liệu cho từng chi nhánh
    'syrup', (select jsonb_build_object('ingredient_id', s.id, 'name', s.name, 'output_qty', br.output_qty,
                'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = s.id), 0),
                'items', (select jsonb_agg(jsonb_build_object('ingredient_id', i.id, 'name', i.name, 'unit', i.unit, 'qty', bi.qty,
                            'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = i.id), 0)) order by bi.qty desc)
                          from batch_recipe_items bi join ingredients i on i.id = bi.ingredient_id where bi.batch_recipe_id = br.id))
                from ingredients s join batch_recipes br on br.output_ingredient_id = s.id and br.status = 'approved'
               where s.org_id = k.org_id and s.code = 'syrup' order by br.version desc limit 1),
    'extras', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', a.id, 'name', a.name, 'unit', a.unit, 'fresh', a.plan_fresh,
        'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = a.id), 0)) order by a.sort_order, a.name)
      from ingredients a where a.org_id = k.org_id and (a.grp = 'additive' or a.plan_fresh) and a.status = 'active'
       and exists (select 1 from outlets o join outlet_menu om on om.outlet_id = o.id and om.enabled
                     join recipe_items ri on ri.recipe_id = public.current_recipe(om.product_id, v_today)
                    where o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id and ri.ingredient_id = a.id)), '[]'::jsonb),
    'active_plan', (select jsonb_build_object('id', dp.id, 'created_at', dp.created_at, 'by', public._person_label(dp.created_by)) from delivery_plans dp
                     where dp.kitchen_id = p_kitchen and dp.status = 'active' order by dp.created_at desc limit 1),
    'ingredients', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', c.id, 'raw_id', raw.id, 'name', raw.name, 'unit', c.unit, 'cook_ratio', raw.cook_ratio, 'needs_soak', raw.needs_soak, 'soak_ratio', raw.soak_ratio,
        'kitchen_soaked', coalesce((select sum(m.qty_delta) from stock_movements m join ingredients sk on sk.id = m.ingredient_id and sk.soaked_of = raw.id where m.outlet_id = p_kitchen), 0),
        'kitchen_cooked', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = c.id), 0),
        'kitchen_raw', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = raw.id), 0)) order by raw.sort_order, raw.name)
      from ingredients c join ingredients raw on raw.id = c.cooked_of where c.org_id = k.org_id and raw.cooked_at_kitchen), '[]'::jsonb),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
        'pack', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', a.id, 'name', a.name, 'unit', a.unit,
                    'on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = o.id and m.ingredient_id = a.id), 0),
                    'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = a.id), 0)) order by a.sort_order, a.name)
                  from ingredients a where a.org_id = k.org_id and a.grp = 'packaging' and a.status = 'active'), '[]'::jsonb),
        'stock', coalesce((select jsonb_object_agg(c.id, s.q + coalesce(cg.q, 0)) from ingredients c
                    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = o.id and m.ingredient_id = c.id) s
                    left join (select g.item_id, sum(g.qty) q from public._cup_grams(o.id, v_today) g group by g.item_id) cg on cg.item_id = c.id
                   where c.org_id = k.org_id and (c.cooked_of is not null or c.grp = 'additive' or c.plan_fresh or c.code = 'syrup')), '{}'::jsonb),
        'products', coalesce((select jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.short_name, 'syrup_ml', p.cost_syrup_ml,
              'sold_bottles_7', coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
                                        where od.outlet_id = o.id and od.status = 'active' and od.business_date between v_today - 7 and v_today - 1 and ol.product_id = p.id and coalesce(ol.container, 'chai') = 'chai'), 0),
              'sold_cups_7', coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
                                        where od.outlet_id = o.id and od.status = 'active' and od.business_date between v_today - 7 and v_today - 1 and ol.product_id = p.id and ol.container = 'coc'), 0),
              'bottles_left', (select coalesce((select l.left_qty from day_end_lines l where l.day_end_id = d.id and l.product_id = p.id), 0)
                                 from day_ends d where d.outlet_id = o.id and d.status = 'active' order by d.business_date desc, d.id desc limit 1),
              'sold_recent', coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
                                        where od.outlet_id = o.id and od.status = 'active' and od.business_date >= v_today - v_days and ol.product_id = p.id), 0),
              'items', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', c.id, 'qty', ri.qty))
                          from recipe_items ri join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
                          join ingredients c on c.cooked_of = raw.id
                         where ri.recipe_id = public.current_recipe(p.id, v_today)), '[]'::jsonb),
              -- bột chuyển kho không nấu (thiết kế BC03)
              'extras', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', a.id, 'qty', round(ri.qty / public._yield(a.id), 1), 'ready_qty', ri.qty))
                          from recipe_items ri join ingredients a on a.id = ri.ingredient_id and (a.grp = 'additive' or a.plan_fresh)
                         where ri.recipe_id = public.current_recipe(p.id, v_today)), '[]'::jsonb)) order by om.sort_order, p.short_name)
            from outlet_menu om join products p on p.id = om.product_id
           where om.outlet_id = o.id and om.enabled
             and exists (select 1 from recipe_items ri join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
                          where ri.recipe_id = public.current_recipe(p.id, v_today))), '[]'::jsonb)) order by o.name)
      from outlets o where o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id), '[]'::jsonb));
end $function$;

-- Chốt kế hoạch giao
create or replace function public.fn_lock_delivery_plan(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  if nullif(p->>'edit_of', '') is not null then
    if not exists (select 1 from delivery_plans e where e.id = (p->>'edit_of')::uuid and e.kitchen_id = v_kitchen and e.status <> 'deleted') then
      raise exception 'Không tìm thấy kế hoạch cần sửa ở bếp này';
    end if;
    update delivery_plans set edit_of = (p->>'edit_of')::uuid where id = v_id;
    update cook_batches set plan_id = v_id where plan_id = (p->>'edit_of')::uuid;
    update stock_transfers set plan_id = v_id where plan_id = (p->>'edit_of')::uuid;
  end if;
  insert into delivery_plan_cups (plan_id, outlet_id, product_id, cups)
  select v_id, o.id, om.product_id, sum((x->>'cups')::int)
    from jsonb_array_elements(coalesce(p->'cups', '[]'::jsonb)) x
    join outlets o on o.id = (x->>'outlet_id')::uuid and o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id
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
            join ingredients raw on raw.id = ri.ingredient_id and (raw.cooked_at_kitchen or raw.grp = 'additive' or raw.plan_fresh)
           where c.plan_id = v_id
             and not (raw.plan_fresh and exists (select 1 from jsonb_array_elements(coalesce(p->'skip', '[]'::jsonb)) sk
                                                  where (sk->>'outlet_id')::uuid = c.outlet_id and (sk->>'ingredient_id')::uuid = raw.id))
           group by c.outlet_id, case when raw.cooked_at_kitchen then public._cooked_item(raw.id) else raw.id end) n
    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = n.outlet_id and m.ingredient_id = n.ing) sb
    cross join lateral (select sb.q + coalesce((select sum(g.qty) from public._cup_grams(n.outlet_id, v_today) g where g.item_id = n.ing), 0) as q) st
   where round(n.need - greatest(0, st.q)) > 0;

  -- Nước đường (0120): p.syrup = [{outlet_id, ml, mode}]; mode 'syrup' giao syrup đã nấu, 'raw' giao nguyên liệu theo công thức mẻ đang dùng
  if exists (select 1 from jsonb_array_elements(coalesce(p->'syrup', '[]'::jsonb)) x where coalesce((x->>'ml')::numeric, 0) < 0) then raise exception 'Số ml nước đường không được âm'; end if;
  insert into delivery_plan_lines (plan_id, outlet_id, ingredient_id, qty)
  select v_id, z.outlet_id, z.ing, sum(z.q)
    from (select o.id as outlet_id, s.id as ing, (x->>'ml')::numeric as q
            from jsonb_array_elements(coalesce(p->'syrup', '[]'::jsonb)) x
            join outlets o on o.id = (x->>'outlet_id')::uuid and o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id
            join ingredients s on s.org_id = k.org_id and s.code = 'syrup'
           where coalesce(x->>'mode', 'raw') = 'syrup' and coalesce((x->>'ml')::numeric, 0) > 0
          union all
          select o.id, bi.ingredient_id, round(bi.qty * (x->>'ml')::numeric / br.output_qty)
            from jsonb_array_elements(coalesce(p->'syrup', '[]'::jsonb)) x
            join outlets o on o.id = (x->>'outlet_id')::uuid and o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id
            join ingredients s on s.org_id = k.org_id and s.code = 'syrup'
            join lateral (select * from batch_recipes b where b.output_ingredient_id = s.id and b.status = 'approved' order by b.version desc limit 1) br on true
            join batch_recipe_items bi on bi.batch_recipe_id = br.id
           where coalesce(x->>'mode', 'raw') = 'raw' and coalesce((x->>'ml')::numeric, 0) > 0) z
   where z.q > 0
   group by z.outlet_id, z.ing
  on conflict (plan_id, outlet_id, ingredient_id) do update set qty = delivery_plan_lines.qty + excluded.qty;

  -- Cần nấu: tổng cần giao trừ đồ đã nấu bếp đang có lúc chốt
  -- 0136: vật tư bếp gõ tay cho từng chi nhánh (Tùng 10/12 09:4x), chốt cùng kế hoạch, Chia hàng điền sẵn vào phiếu giao
  if exists (select 1 from jsonb_array_elements(coalesce(p->'pack', '[]'::jsonb)) x where coalesce((x->>'qty')::numeric, 0) < 0) then raise exception 'Số vật tư không được âm'; end if;
  insert into delivery_plan_lines (plan_id, outlet_id, ingredient_id, qty)
  select v_id, o.id, a.id, sum((x->>'qty')::numeric)
    from jsonb_array_elements(coalesce(p->'pack', '[]'::jsonb)) x
    join outlets o on o.id = (x->>'outlet_id')::uuid and o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id
    join ingredients a on a.id = (x->>'ingredient_id')::uuid and a.org_id = k.org_id and a.grp = 'packaging'
   where coalesce((x->>'qty')::numeric, 0) > 0
   group by o.id, a.id
  on conflict (plan_id, outlet_id, ingredient_id) do update set qty = delivery_plan_lines.qty + excluded.qty;

  insert into delivery_plan_cook (plan_id, raw_ingredient_id, cooked_ingredient_id, deliver_qty, need_qty)
  select v_id, c.cooked_of, c.id, t.q, greatest(0, round(t.q - greatest(0, st.q)))
    from (select ingredient_id, sum(qty) as q from delivery_plan_lines where plan_id = v_id group by ingredient_id) t
    join ingredients c on c.id = t.ingredient_id and c.cooked_of is not null
    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = v_kitchen and m.ingredient_id = c.id) st;
  update cook_batches b set plan_id = v_id
   where b.outlet_id = v_kitchen and b.status = 'active'
     and b.plan_id in (select d.id from delivery_plans d where d.kitchen_id = v_kitchen and d.status = 'deleted')
     and b.raw_ingredient_id in (select c.raw_ingredient_id from delivery_plan_cook c where c.plan_id = v_id);
  return jsonb_build_object('id', v_id);
end $function$;

-- Giá trị hàng tồn: nhóm ly chia sẵn
create or replace function public.fn_stock_value(p_date date DEFAULT NULL::date, p_scope uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_date date := coalesce(p_date, public.vn_today()); v_ids uuid[];
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  select array_agg(x.id) into v_ids from outlets x where x.id = any(public._scope_ids(p_scope));
  return (
    with bal as (
      select m.outlet_id, m.ingredient_id, sum(m.qty_delta) as qty from stock_movements m
       where m.outlet_id = any(coalesce(v_ids, '{}')) and m.business_date <= v_date group by 1, 2 having sum(m.qty_delta) > 0),
    transit as (
      select null::uuid as outlet_id, l.ingredient_id, sum(l.qty) as qty from stock_transfers t join stock_transfer_lines l on l.transfer_id = t.id
       where (t.from_outlet = any(coalesce(v_ids, '{}')) or t.to_outlet = any(coalesce(v_ids, '{}'))) and t.business_date <= v_date
         and public._transfer_state(t.id) in ('sent', 'disputed') group by 2),
    items as (
      select x.outlet_id, x.ingredient_id, x.qty, i.name, i.unit,
             case when i.cup_of is not null then 'cup' when i.frozen_of is not null then 'frozen' when i.cooked_of is not null then 'cooked'
                  when i.grp = 'packaging' then 'packaging' when i.grp = 'main' then 'raw' else 'additive' end as grp,
             round(x.qty * coalesce(public._std_unit_cost(i.id, v_date), 0)) as vnd,
             coalesce(raw.name, i.name) as base_name
        from (select * from bal union all select * from transit) x join ingredients i on i.id = x.ingredient_id
        left join ingredients ck on ck.id = i.frozen_of left join ingredients raw on raw.id = coalesce(i.cooked_of, ck.cooked_of))
    select jsonb_build_object('date', v_date, 'total', coalesce((select sum(vnd) from items), 0),
      'places', coalesce((select jsonb_agg(jsonb_build_object('id', p.outlet_id, 'name', coalesce(o.name, 'Đang giao, chưa ai nhận'), 'vnd', p.v) order by p.outlet_id is null, p.v desc)
                 from (select outlet_id, sum(vnd) v from items group by 1) p left join outlets o on o.id = p.outlet_id), '[]'::jsonb),
      'groups', coalesce((select jsonb_agg(jsonb_build_object('grp', g.grp, 'vnd', g.v) order by g.v desc) from (select grp, sum(vnd) v from items group by 1) g), '[]'::jsonb),
      'items', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', it.outlet_id, 'grp', it.grp,
                 'name', case when it.grp = 'cooked' then it.base_name || ' đã nấu' when it.grp = 'frozen' then it.base_name || ' cấp đông' else it.name end,
                 'qty', it.qty, 'unit', it.unit, 'vnd', it.vnd) order by it.vnd desc) from items it), '[]'::jsonb),
      'no_price', (select count(*) from items where vnd = 0)));
end $function$;

-- Báo cáo ngày của bếp
create or replace function public.fn_kitchen_day_report(p_kitchen uuid, p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k outlets;
begin
  if auth.uid() is null or not public.can_access_outlet(p_kitchen) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into k from outlets where id = p_kitchen;
  return jsonb_build_object('date', p_date, 'name', k.name,
    -- Phiếu trả về bếp đã nhận trong ngày
    'returns', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'from_name', o.name, 'kind', t.kind,
          'grams', (select coalesce(sum(public._line_grams(l.ingredient_id, l.qty, t.business_date)), 0) from stock_transfer_lines l where l.transfer_id = t.id)) order by e.created_at)
        from stock_transfers t join outlets o on o.id = t.from_outlet
        join stock_transfer_events e on e.transfer_id = t.id and e.kind = 'received' and (e.created_at at time zone 'Asia/Ho_Chi_Minh')::date = p_date
       where t.to_outlet = p_kitchen), '[]'::jsonb),
    'frozen_in', (select coalesce(sum(m.qty_delta), 0) from stock_movements m join ingredients f on f.id = m.ingredient_id and f.frozen_of is not null
                   where m.outlet_id = p_kitchen and m.business_date = p_date and m.reason in ('transfer_in', 'transfer_adjust')),
    -- Mẻ nấu trong ngày
    'cook', (select jsonb_build_object('batches', count(*), 'kinds', count(distinct raw_ingredient_id), 'raw', coalesce(sum(raw_qty), 0),
              'cooked', coalesce(sum(cooked_qty), 0), 'cooking', count(*) filter (where cooked_qty is null))
             from cook_batches where outlet_id = p_kitchen and cooked_on = p_date and status = 'active'),
    -- Phiếu giao lập trong ngày
    'deliveries', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'to_name', o.name, 'state', public._transfer_state(t.id),
          'lines', (select count(*) from stock_transfer_lines l where l.transfer_id = t.id),
          'grams', (select coalesce(sum(public._line_grams(l.ingredient_id, l.qty, t.business_date)), 0) from stock_transfer_lines l where l.transfer_id = t.id)) order by t.created_at)
        from stock_transfers t join outlets o on o.id = t.to_outlet
       where t.from_outlet = p_kitchen and t.business_date = p_date and t.kind = 'deliver' and public._transfer_state(t.id) <> 'cancelled'), '[]'::jsonb),
    -- Kho bếp cuối ngày (số trên sổ tới hết ngày)
    'stock', (select jsonb_build_object(
        'cooked', coalesce(sum(m.qty_delta) filter (where i.cooked_of is not null), 0),
        'frozen', coalesce(sum(m.qty_delta) filter (where i.frozen_of is not null), 0),
        'raw', coalesce(sum(m.qty_delta) filter (where i.cooked_of is null and i.frozen_of is null and i.grp = 'main' and i.unit = 'g'), 0))
      from stock_movements m join ingredients i on i.id = m.ingredient_id where m.outlet_id = p_kitchen and m.business_date <= p_date),
    'purchases', (select jsonb_build_object('count', count(*), 'total', coalesce(sum(total_vnd), 0)) from purchases where outlet_id = p_kitchen and business_date = p_date),
    'waste', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(raw.name, i.name) || case when i.cooked_of is not null then ' đã nấu' else '' end, 'unit', i.unit, 'qty', -x.q))
        from (select ingredient_id, sum(qty_delta) as q from stock_movements where outlet_id = p_kitchen and business_date = p_date and reason = 'waste' group by ingredient_id having sum(qty_delta) < 0) x
        join ingredients i on i.id = x.ingredient_id left join ingredients raw on raw.id = i.cooked_of), '[]'::jsonb));
end $function$;

-- Đối chiếu kho: thêm dòng ly
create or replace function public.fn_stock_check(p_outlet uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or not public.can_manage_outlet(p_outlet) then raise exception 'Chỉ chủ cơ sở xem được đối chiếu kho' using errcode = '42501'; end if;
  return jsonb_build_object(
    -- Từng dòng cân trong kỳ (dùng cho bảng ngày và để cộng dồn ở máy)
    'rows', coalesce((select jsonb_agg(jsonb_build_object('date', d.business_date, 'ingredient_id', w.ingredient_id, 'name', coalesce(raw.name, i.name), 'unit', i.unit,
              'expected', w.expected_qty, 'net', w.net_qty, 'diff', w.diff_qty, 'used', w.used_qty, 'limit', w.limit_qty, 'over', w.over,
              'reason', w.reason, 'note', w.note, 'by', public._person_label(d.created_by),
              'money', round(w.diff_qty * coalesce(public._std_unit_cost(w.ingredient_id, d.business_date), 0)))
              order by d.business_date desc, abs(w.diff_qty) desc)
            from day_end_weighs w join day_ends d on d.id = w.day_end_id and d.status = 'active'
            join ingredients i on i.id = w.ingredient_id left join ingredients raw on raw.id = i.cooked_of
           where d.outlet_id = p_outlet and d.business_date between p_from and p_to), '[]'::jsonb)
      -- 0206: ly chia sẵn đếm lúc ghi cuối ngày; ly dư là chi nhánh tự chia thêm nên không tính lệch
      || coalesce((select jsonb_agg(jsonb_build_object('date', d.business_date, 'ingredient_id', dc.product_id, 'cup', true, 'name', p.name, 'unit', 'ly',
              'expected', dc.expected_qty, 'net', dc.fresh + dc.frozen + dc.left_qty, 'diff', -dc.short_qty, 'extra', dc.extra_qty, 'used', 0, 'limit', 0, 'over', dc.short_qty > 0,
              'reason', dc.reason, 'note', null, 'by', public._person_label(d.created_by), 'money', round(-dc.short_qty * coalesce(public._cup_unit_cost(p.id, d.business_date), 0)))
              order by d.business_date desc, dc.short_qty desc, p.sort_order)
            from day_end_cups dc join day_ends d on d.id = dc.day_end_id and d.status = 'active' join products p on p.id = dc.product_id
           where d.outlet_id = p_outlet and d.business_date between p_from and p_to), '[]'::jsonb),
    -- Ngày có bán và ngày đã ghi cuối ngày trong kỳ
    'sell_days', (select count(distinct business_date) from orders where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to),
    'end_days', (select count(*) from day_ends where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to),
    'late_end_days', (select count(*) from day_ends where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to
                       and (created_at at time zone 'Asia/Ho_Chi_Minh')::date > business_date),
    -- Giá vốn hàng đã bán trong kỳ, để tính lệch bằng mấy phần trăm giá vốn
    'cogs', (select coalesce(sum(l.qty * coalesce(l.unit_cost_vnd, 0)), 0) from order_lines l join orders o on o.id = l.order_id
              where o.outlet_id = p_outlet and o.status = 'active' and o.business_date between p_from and p_to),
    -- Đi kèm (BK04): phiếu trả về lập từ cuối ngày trong kỳ, hàng đang giao tới
    'returns', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'state', public._transfer_state(t.id),
              'grams', (select coalesce(sum(public._line_grams(l.ingredient_id, l.qty, t.business_date)), 0) from stock_transfer_lines l where l.transfer_id = t.id)))
            from stock_transfers t where t.from_outlet = p_outlet and not t.hidden and t.kind = 'return_expired' and t.business_date between p_from and p_to), '[]'::jsonb),
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'from_name', o.name))
            from stock_transfers t join outlets o on o.id = t.from_outlet where t.to_outlet = p_outlet and public._transfer_state(t.id) = 'sent'), '[]'::jsonb));
end $function$;

-- Hạn dùng
create or replace function public.fn_expiry_board(p_date date DEFAULT NULL::date, p_scope uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_date date := coalesce(p_date, public.vn_today());
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  return jsonb_build_object('date', v_date,
    'due', coalesce((select jsonb_agg(x order by x->>'name') from (
        select jsonb_build_object('outlet_id', o.id, 'name', o.name, 'cooked_on', min(lot.cooked_on), 'sell_until', min(lot.sell_until),
                 'items', count(distinct c.id), 'grams', sum(public._line_grams(c.id, lot.qty, v_date)), 'cups', coalesce(sum(lot.qty) filter (where c.cup_of is not null), 0)) as x
          from outlets o join ingredients c on c.org_id = o.org_id and (c.cooked_of is not null or c.cup_state = 'fresh')
          cross join lateral (select coalesce(sum(qty_delta), 0) as q from stock_movements where outlet_id = o.id and ingredient_id = c.id) b
          cross join lateral public._fresh_lots(o.id, c.id, b.q) lot -- 0206: theo từng đợt giao
         where o.sells_cooked and o.id = any(public._scope_ids(p_scope)) and lot.sell_until <= v_date and b.q > 0
         group by o.id, o.name) s), '[]'::jsonb),
    'frozen', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', k.id, 'name', k.name,
                 'grams', (select coalesce(sum(public._line_grams(f.id, m.qty_delta, v_date)), 0) from stock_movements m join ingredients f on f.id = m.ingredient_id and (f.frozen_of is not null or f.cup_state = 'frozen') where m.outlet_id = k.id),
                 'oldest', (select min(l.lot_date) from ingredients f cross join lateral public._stock_lots(k.id, f.id) l where f.org_id = k.org_id and (f.frozen_of is not null or f.cup_state = 'frozen'))))
            from outlets k where k.model = 'KITCHEN' and k.id = any(public._scope_ids(p_scope))), '[]'::jsonb),
    -- Tỷ lệ trả về: mỗi phiếu giao đã nhận có ngày nấu, so với số trả về vì hết hạn của cùng ngày nấu đó
    'return_rates', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', o.id, 'name', o.name, 'rates', r.rates) order by o.name)
            from outlets o cross join lateral (
              select coalesce(jsonb_agg(jsonb_build_object('code', g.code, 'delivered', g.delivered, 'returned', g.returned,
                       'pct', case when g.delivered > 0 then round(g.returned / g.delivered * 100) end) order by g.created_at desc), '[]'::jsonb) as rates
                from (select t.code, t.created_at,
                             (select coalesce(sum(public._line_grams(l.ingredient_id, l.qty, t.business_date)), 0) from stock_transfer_lines l where l.transfer_id = t.id and l.cooked_on is not null) as delivered,
                             (select coalesce(sum(public._line_grams(rl.ingredient_id, rl.qty, t.business_date)), 0) from stock_transfers rt join stock_transfer_lines rl on rl.transfer_id = rt.id
                               where rt.from_outlet = o.id and rt.kind = 'return_expired' and (rt.hidden or public._transfer_state(rt.id) <> 'cancelled')
                                 and rl.cooked_on in (select l2.cooked_on from stock_transfer_lines l2 where l2.transfer_id = t.id)) as returned
                        from stock_transfers t where t.to_outlet = o.id and t.kind = 'deliver' and public._transfer_state(t.id) in ('received', 'disputed')
                         and exists (select 1 from stock_transfer_lines l where l.transfer_id = t.id and l.cooked_on is not null and l.cooked_on + coalesce((select cooked_sell_days from org_kitchen_settings where org_id = o.org_id), 2) < v_date)
                       order by t.created_at desc limit 3) g) r
           where o.sells_cooked and o.id = any(public._scope_ids(p_scope))), '[]'::jsonb));
end $function$;

-- Cần xử lý
create or replace function public.fn_attention(p_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_date date := coalesce(p_date, public.vn_today()); v_out jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  with mine as (select o.id, o.name, o.org_id from outlets o where public.can_access_outlet(o.id)),
  items as (
    -- 0146: tiền chủ giao chưa nhận từ hôm trước, hoặc nhận khác số
    select 'tien' as kind, 2 as level, m.id as outlet_id, m.name as outlet,
           m.name || ': ' || case when s.state = 'pending' then 'tiền chủ giao ' || public._vnd(g.amount_vnd) || ' chưa xác nhận nhận'
                                  else 'nhận tiền chủ giao ' || case when s.state = 'short' then 'thiếu ' else 'thừa ' end || public._vnd(abs(g.amount_vnd - s.received_vnd)) end as title,
           'Phiếu ngày ' || to_char(g.business_date, 'DD/MM') || coalesce(' · lý do: ' || s.reason, '') as sub, '/giao-tien' as link, g.created_at as at
      from mine m join cash_gives g on g.outlet_id = m.id, lateral public._cash_give_state(g.id) s
     where (s.state = 'pending' and g.business_date < public.vn_today() and g.business_date >= v_date - 7)
        or (s.state in ('short', 'over') and g.business_date = v_date)
    union all
    -- Két lệch (cùng cách tính với màn Ghi cuối ngày)
    select 'tien' as kind, 3 as level, m.id as outlet_id, m.name as outlet,
           m.name || ': két ' || case when x.diff <> x.d0 then 'lệch đổi sau khi sửa · ' else '' end
             || case when x.diff < 0 then 'thiếu ' || public._vnd(abs(x.diff)::int) when x.diff > 0 then 'thừa ' || public._vnd(x.diff::int) else 'khớp' end as title,
           case when x.diff <> x.d0 then 'Trước khi sửa ' || case when x.d0 < 0 then 'thiếu ' || public._vnd(abs(x.d0)::int) when x.d0 > 0 then 'thừa ' || public._vnd(x.d0::int) else 'khớp' end || ' · ' else '' end || case when public._cash_bu(d.id) > 0 then 'Nhân viên đã bù ' || public._vnd(public._cash_bu(d.id)) || ' · ' else '' end || coalesce('Lý do lúc đếm: ' || d.cash_diff_reason || coalesce(' · "' || d.money_note || '"', ''), '"' || d.money_note || '"', public._person_label(d.created_by) || ' ghi cuối ngày') as sub,
           '/bao-cao-ngay?o=' || m.id || '&d=' || d.business_date as link, d.created_at as at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      cross join lateral (select coalesce(d.cash_counted_vnd, 0) + public._cash_bu(d.id) - coalesce(d.cash_open_vnd, 0) - coalesce(d.cash_given_vnd, 0) + coalesce(d.cash_taken_vnd, 0) + coalesce(d.shift_expense_vnd, 0) - coalesce(d.expected_cash_vnd, 0) as d0, public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd) + public._cash_bu(d.id) as diff) x
     where d.cash_counted_vnd is not null and (abs(x.diff) > public._cash_ignore(m.id) or abs(x.diff - x.d0) > public._cash_ignore(m.id))
       and not (x.diff <> x.d0 and (public._cash_fix(d.outlet_id, d.business_date)->>'note') is not null)
    union all
    -- 0205: lúc bàn giao thiếu thêm so với lúc kiểm tiền, chưa bù (Tùng 23/12 14:11)
    select 'tien', 3, m.id, m.name,
           m.name || ': bàn giao thiếu ' || case when h.known_short_vnd > 0 then 'thêm ' else '' end || public._vnd(h.expected_vnd - h.box_vnd - h.known_short_vnd),
           'Lẽ ra ' || public._vnd(h.expected_vnd) || ', đếm được ' || public._vnd(h.counted_vnd) || case when h.topup_vnd > 0 then ', bù ' || public._vnd(h.topup_vnd) else '' end
             || coalesce(' · lý do: ' || h.short_reason, '') || coalesce(' · "' || h.note || '"', '') || ' · ' || public._person_label(h.created_by),
           '/bao-cao-ngay?o=' || m.id || '&d=' || h.business_date, h.created_at
      from mine m cross join lateral (select x.* from cash_handovers x where x.outlet_id = m.id and x.business_date = v_date and not x.in_shift and x.counted_vnd is not null
             and public._cash_handover_state(x.id) <> 'cancelled' order by x.created_at desc limit 1) h
     where h.expected_vnd - h.box_vnd - h.known_short_vnd > public._cash_ignore(m.id)
    union all
    -- 0171: tiền mặt đổi sau lúc đếm, chưa có lần bàn giao nào sau đó (Tùng 12/12 20:25)
    select 'tien', 2, m.id, m.name,
           m.name || ': tiền mặt sau khi đếm chưa đếm · ' || case when (y.ac->>'pending_vnd')::int > 0 then '+' else '−' end || public._vnd(abs((y.ac->>'pending_vnd')::int)),
           'Đếm lúc ' || to_char(d.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || ' · kiểm ở lần bàn giao tới hoặc Đếm lại',
           '/bao-cao-ngay?o=' || m.id || '&d=' || d.business_date, d.created_at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      cross join lateral (select public._cash_after_count(m.id, d.business_date) as ac) y
     where d.cash_counted_vnd is not null and abs((y.ac->>'pending_vnd')::int) > public._cash_ignore(m.id)
    union all
    -- 0155: bàn giao nhiều hơn tiền lẽ ra trong két (Tùng 11/12 10:44)
    select 'tien', 3, m.id, m.name,
           m.name || ': bàn giao ' || public._vnd(h.box_vnd) || ', nhiều hơn két ' || public._vnd(h.box_vnd - public._handover_avail(h.id)),
           public._person_label(h.created_by) || ' bàn giao · két lẽ ra còn ' || public._vnd(public._handover_avail(h.id)),
           '/bao-cao-ngay?o=' || m.id || '&d=' || h.business_date, h.created_at
      from mine m join cash_handovers h on h.outlet_id = m.id and h.business_date = v_date
     where h.handback and h.box_avail_vnd is not null and h.box_vnd > public._handover_avail(h.id)
       and public._cash_handover_state(h.id) <> 'cancelled'
    union all
    -- 0157: tiền nhân viên bàn giao chờ chủ nhận (chỉ chủ thấy)
    select 'tien', 2, m.id, m.name,
           'Tiền chờ nhận · ' || public._vnd(h.declared_vnd),
           public._person_label(h.created_by) || ' · ' || to_char(h.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI')
             || case when h.handback then ' · đưa bạn ' || public._vnd(h.box_vnd) || case when h.topup_vnd > 0 then ' (gồm bù ' || public._vnd(h.topup_vnd) || ')' else '' end || ', bạn đưa lại ' || public._vnd(h.keep_vnd) else ' · giao chủ' end,
           '/tien-mat', h.created_at
      from mine m join cash_handovers h on h.outlet_id = m.id and h.business_date <= v_date
     where public.can_manage_outlet(m.id) and h.declared_vnd > 0
       and public._cash_handover_state(h.id) in ('pending', 'unreceived')
    union all
    -- 0157: tiền chủ giao cho chi nhánh chờ xác nhận (người ở chi nhánh thấy, trừ người lập phiếu)
    select 'tien', 2, m.id, m.name,
           'Chủ giao tiền chờ bạn xác nhận · ' || public._vnd(g.amount_vnd),
           public._person_label(g.created_by) || ' · ' || to_char(g.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || coalesce(' · ' || g.note, ''),
           '/tien-mat', g.created_at
      from mine m join cash_gives g on g.outlet_id = m.id and g.business_date <= v_date
     where g.created_by is distinct from auth.uid()
       and (public._cash_give_state(g.id)).state = 'pending'
    union all
    -- Nguyên liệu lệch vượt mức khi cân cuối ngày
    -- 0155: bàn giao nhiều hơn tiền lẽ ra trong két (Tùng 11/12 10:44)
    select 'tien', 3, m.id, m.name,
           m.name || ': bàn giao ' || public._vnd(h.box_vnd) || ', nhiều hơn két ' || public._vnd(h.box_vnd - public._handover_avail(h.id)),
           public._person_label(h.created_by) || ' bàn giao · két lẽ ra còn ' || public._vnd(public._handover_avail(h.id)),
           '/bao-cao-ngay?o=' || m.id || '&d=' || h.business_date, h.created_at
      from mine m join cash_handovers h on h.outlet_id = m.id and h.business_date = v_date
     where h.handback and h.box_avail_vnd is not null and h.box_vnd > public._handover_avail(h.id)
       and public._cash_handover_state(h.id) <> 'cancelled'
    union all
    -- 0157: tiền nhân viên bàn giao chờ chủ nhận (chỉ chủ thấy)
    select 'tien', 2, m.id, m.name,
           'Tiền chờ nhận · ' || public._vnd(h.declared_vnd),
           public._person_label(h.created_by) || ' · ' || to_char(h.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI')
             || case when h.handback then ' · đưa bạn ' || public._vnd(h.box_vnd) || case when h.topup_vnd > 0 then ' (gồm bù ' || public._vnd(h.topup_vnd) || ')' else '' end || ', bạn đưa lại ' || public._vnd(h.keep_vnd) else ' · giao chủ' end,
           '/tien-mat', h.created_at
      from mine m join cash_handovers h on h.outlet_id = m.id and h.business_date <= v_date
     where public.can_manage_outlet(m.id) and h.declared_vnd > 0
       and public._cash_handover_state(h.id) in ('pending', 'unreceived')
    union all
    -- 0157: tiền chủ giao cho chi nhánh chờ xác nhận (người ở chi nhánh thấy, trừ người lập phiếu)
    select 'tien', 2, m.id, m.name,
           'Chủ giao tiền chờ bạn xác nhận · ' || public._vnd(g.amount_vnd),
           public._person_label(g.created_by) || ' · ' || to_char(g.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || coalesce(' · ' || g.note, ''),
           '/tien-mat', g.created_at
      from mine m join cash_gives g on g.outlet_id = m.id and g.business_date <= v_date
     where g.created_by is distinct from auth.uid()
       and (public._cash_give_state(g.id)).state = 'pending'
    union all
    -- Nguyên liệu lệch vượt mức khi cân cuối ngày: gom một dòng cho mỗi cơ sở mỗi ngày (Tùng 09/12 18:01)
    select 'kho', 3, m.id, m.name,
           m.name || ': ' || case when count(*) = 1
             then min(coalesce(raw.name, i.name) || case when w.diff_qty < 0 then ' thiếu ' else ' thừa ' end || round(abs(w.diff_qty)) || ' g')
             else count(*) || ' nguyên liệu lệch quá mức khi cân' end,
           string_agg(coalesce(raw.name, i.name) || case when w.diff_qty < 0 then ' thiếu ' else ' thừa ' end || round(abs(w.diff_qty)) || ' g', ', '
                      order by abs(w.diff_qty) * coalesce(public._std_unit_cost(w.ingredient_id, v_date), 0) desc)
             || ' · ' || public._vnd(round(sum(abs(w.diff_qty) * coalesce(public._std_unit_cost(w.ingredient_id, v_date), 0)))::int) || ' đ',
           '/bao-cao/doi-chieu-kho?o=' || m.id || '&d=' || v_date, max(d.created_at)
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      join day_end_weighs w on w.day_end_id = d.id and w.over
      join ingredients i on i.id = w.ingredient_id left join ingredients raw on raw.id = i.cooked_of
     group by m.id, m.name
    union all
    -- 0206: thiếu ly chia sẵn khi kiểm cuối ngày
    select 'kho', 3, m.id, m.name,
           m.name || ': thiếu ' || sum(dc.short_qty) || ' ly chia sẵn khi kiểm',
           string_agg(p.name || ' ' || dc.short_qty || ' ly', ', ' order by dc.short_qty desc) || ' · ' || public._vnd(round(sum(dc.short_qty * coalesce(public._cup_unit_cost(p.id, v_date), 0)))::int) || ' đ',
           '/bao-cao/doi-chieu-kho?o=' || m.id || '&d=' || v_date, max(d.created_at)
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      join day_end_cups dc on dc.day_end_id = d.id and dc.short_qty > 0 join products p on p.id = dc.product_id
     group by m.id, m.name
    union all
    -- 0206: hàng tươi tới hạn bán hôm nay, chưa chọn cách xử lý (R4)
    select 'han', 2, m.id, m.name,
           m.name || ': ' || count(distinct s.item_id) || ' loại hàng tươi ' || case when min(s.sell_until) < v_date then 'quá hạn bán' else 'hết hạn hôm nay' end,
           string_agg(s.name || ' ' || round(s.qty) || ' ' || s.unit, ', ' order by s.product_id is null, s.name), '/kho/het-han', (v_date::timestamp at time zone 'Asia/Ho_Chi_Minh')
      from mine m join outlets o on o.id = m.id and o.model <> 'KITCHEN' cross join lateral public._due_stock(m.id) s
     where v_date = public.vn_today() and not s.asked
     group by m.id, m.name
    union all
    -- Bán khi sổ báo hết, hoặc bán khi còn phiếu giao chưa nhận
    -- 0193: lệch trên mức khi kiểm lúc nấu nước đường (Tùng 22/12 14:54)
    select 'kho', 3, m.id, m.name,
           m.name || ': ' || case when k.is_syrup then 'nước đường' else lower(left(i.name, 1)) || substr(i.name, 2) end
             || case when k.diff_qty < 0 then ' thiếu ' else ' thừa ' end || public._vnd(round(abs(k.diff_qty))::int) || ' ' || i.unit || case when k.is_syrup then ' khi nấu' else ' khi nấu nước đường' end,
           'Lẽ ra còn ' || public._vnd(round(k.expected_qty)::int) || ' ' || i.unit || ', kiểm được ' || public._vnd(round(k.net_qty)::int) || ' ' || i.unit
             || case when k.used_qty > 0 then ' · lệch ' || round(abs(k.diff_qty) / k.used_qty * 100) || '% lượng dùng' else '' end
             || ' · ' || public._person_label(c.finished_by) || coalesce(': "' || c.note || '"', ''),
           '/nuoc-duong/lich-su?o=' || m.id || '&id=' || c.batch_id, c.finished_at
      from mine m join syrup_cooks c on c.outlet_id = m.id and c.business_date = v_date and c.status = 'done'
      join syrup_cook_checks k on k.cook_id = c.id and k.over join ingredients i on i.id = k.ingredient_id
    union all
    select 'kho', 2, m.id, m.name,
           m.name || ': ' || case when s.kind = 'not_received' then 'bán khi chưa nhận hàng' else 'bán ' || coalesce(p.short_name, 'món') || ' khi sổ báo hết' end,
           to_char(s.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || ' · ' || public._person_label(s.created_by) || ': "' || s.reason || '"',
           '/bao-cao-ngay?o=' || m.id || '&d=' || v_date, s.created_at
      from mine m join stock_out_sales s on s.outlet_id = m.id and s.business_date = v_date left join products p on p.id = s.product_id
    union all
    -- Phiếu chờ nhận hoặc chờ chốt khối lượng (tính cả phiếu cũ còn treo)
    select 'kho', case when public._transfer_state(t.id) = 'disputed' then 3 else 2 end, m.id, m.name,
           tt.name || ': ' || case when public._transfer_state(t.id) = 'disputed' then 'chờ chốt khối lượng ' || t.code
                                  when t.kind = 'deliver' then 'phiếu giao ' || t.code || ' chờ nhận'
                                  else 'phiếu trả về ' || t.code || ' chờ nhận' end,
           f.name || ' → ' || tt.name || ' · lập ' || to_char(t.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM'),
           '/giao-hang/' || t.id, t.created_at
      from stock_transfers t join outlets f on f.id = t.from_outlet join outlets tt on tt.id = t.to_outlet
      -- Người quản lý nơi nhận thấy; nếu không quản lý nơi nhận thì người quản lý nơi gửi thấy (một dòng cho mỗi phiếu)
      join mine m on m.id = t.to_outlet or (m.id = t.from_outlet and not exists (select 1 from mine m2 where m2.id = t.to_outlet))
     where public._transfer_state(t.id) in ('sent', 'disputed') and t.business_date <= v_date
    union all
    -- Chấm vào trễ
    -- 0167: ghi cuối ngày sớm hơn mốc day_end_target (Tùng 11/12 15:14)
    select 'cong', 2, m.id, m.name,
           m.name || ': ghi cuối ngày sớm ' || to_char(d.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'),
           'Nên ghi lúc ' || to_char(s.day_end_target, 'HH24:MI') || ' · ' || public._person_label(d.created_by),
           '/bao-cao-ngay?o=' || m.id || '&d=' || d.business_date, d.created_at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      join org_attendance_settings s on s.org_id = m.org_id
     where v_date >= date '2026-12-12'
       and (d.created_at at time zone 'Asia/Ho_Chi_Minh')::date = d.business_date
       and (d.created_at at time zone 'Asia/Ho_Chi_Minh')::time < s.day_end_target
    union all
    select 'cong', 1, m.id, m.name,
           m.name || ': ' || public._person_label(e.user_id) || ' chấm vào trễ ' || to_char(e.at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'),
           coalesce('"' || e.note || '"', 'Hạn chấm vào ' || to_char(s.checkin_deadline, 'HH24:MI')),
           '/bang-cong?o=' || m.id, e.at
      from mine m join attendance_events e on e.outlet_id = m.id and e.business_date = v_date and e.kind = 'in'
      join org_attendance_settings s on s.org_id = m.org_id
     where (e.at at time zone 'Asia/Ho_Chi_Minh')::time > public.att_minute_end(s.checkin_deadline)
    union all
    -- Chụp ảnh cơ sở trễ (sau 07:15) hoặc tới giờ mà chưa chụp (0118, Tùng 09/12 15:25)
    select 'anh', 2, m.id, m.name,
           m.name || ': ' || case when pc.id is null then 'chưa chụp ảnh cơ sở' else 'chụp ảnh cơ sở trễ ' || to_char(pc.done_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') end,
           'Chụp từ ' || to_char(s.photo_from, 'HH24:MI') || ' đến ' || to_char(s.photo_until, 'HH24:MI') || coalesce(' · ' || public._person_label(pc.created_by), ''),
           '/chup-anh?d=' || v_date, coalesce(pc.done_at, (v_date + s.photo_until) at time zone 'Asia/Ho_Chi_Minh')
      from mine m join outlets o on o.id = m.id and o.model <> 'KITCHEN'
      join org_attendance_settings s on s.org_id = m.org_id
      left join outlet_photo_checks pc on pc.outlet_id = m.id and pc.business_date = v_date
     where v_date >= date '2026-12-10'  -- bước Chụp ảnh có từ 10/12; trước đó không báo
       and exists (select 1 from attendance_events e where e.outlet_id = m.id and e.business_date = v_date and e.kind = 'in')
       and ((pc.done_at is null and (v_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.photo_until))
            or (pc.done_at at time zone 'Asia/Ho_Chi_Minh')::time > s.photo_until)
    union all
    -- Đồ cấp đông để quá frozen_alert_days ngày (Tùng 09/12 16:36)
    select 'han', 2, m.id, m.name,
           m.name || ': ' || f.name || ' cấp đông quá ' || ks.frozen_alert_days || ' ngày',
           round(l.qty)::text || ' ' || f.unit || ' · cấp đông ' || to_char(l.lot_date, 'DD/MM') || ' (' || (v_date - l.lot_date) || ' ngày)',
           '/kho', (l.lot_date::timestamp at time zone 'Asia/Ho_Chi_Minh')
      from mine m join outlets o on o.id = m.id -- 0206: cả chi nhánh, cả ly cấp đông
      join org_kitchen_settings ks on ks.org_id = m.org_id
      join ingredients f on f.org_id = m.org_id and (f.frozen_of is not null or f.cup_state = 'frozen')
      cross join lateral public._stock_lots(m.id, f.id) l
     where l.qty > 0 and l.lot_date <= v_date - ks.frozen_alert_days
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'level', i.level, 'outlet_id', i.outlet_id, 'outlet', i.outlet, 'title', i.title, 'sub', i.sub, 'link', i.link, 'at', i.at,
             'key', k.key, 'seen', coalesce(s.seen, false), 'seen_by', case when s.seen then public._person_label(s.created_by) end, 'seen_at', case when s.seen then s.created_at end)
           order by coalesce(s.seen, false), i.level desc, i.at), '[]'::jsonb) into v_out
    from items i
    cross join lateral (select md5(i.kind || '|' || i.outlet_id || '|' || i.title || '|' || coalesce(i.link, '')) as key) k
    left join lateral (select e.seen, e.created_by, e.created_at from attention_seen_events e where e.item_key = k.key order by e.id desc limit 1) s on true;
  return jsonb_build_object('date', v_date, 'items', v_out);
end $function$;

-- Lịch sử bản ghi: thêm cất đông
create or replace function public.fn_history(p_outlet uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb;
begin
  if auth.uid() is null or not public.can_manage_outlet(p_outlet) then
    raise exception 'Lịch sử bản ghi chỉ chủ cơ sở xem được' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception 'Khoảng ngày không hợp lệ (tối đa 62 ngày)'; end if;
  with x as (
    -- Đơn, chi phí ghi tay, kiểm kho, ghi cuối ngày, đối chiếu cũ, nấu cũ: lấy như v_activity
    select a.kind, a.ref_id as id, a.at, a.business_date as d, a.title, a.detail, a.amount_vnd as amount, a.status, a.actor_id
      from v_activity a where a.outlet_id = p_outlet and a.business_date between p_from and p_to and a.kind in ('order', 'expense', 'count', 'close', 'cook')
    union all
    select 'purchase', pu.id, pu.purchased_at, pu.business_date, 'Nhập hàng' || coalesce(' từ ' || s.name, ''),
      (select string_agg(i.name || ' ' || trim(to_char(l.qty, 'FM999G999D0')) || ' ' || i.unit, ' · ') from purchase_lines l join ingredients i on i.id = l.ingredient_id where l.purchase_id = pu.id)
        || coalesce(' · ' || pu.reversal_reason, ''),
      case when pu.status = 'reversal' then -pu.total_vnd else pu.total_vnd end, pu.status, pu.created_by
      from purchases pu left join suppliers s on s.id = pu.supplier_id where pu.outlet_id = p_outlet and pu.business_date between p_from and p_to
    union all
    select 'waste', w.id, w.created_at, w.business_date, 'Hủy hàng hỏng',
      coalesce(w.note, '') || coalesce(' · ' || w.reversal_reason, ''), w.total_vnd, w.status, w.created_by
      from waste_records w where w.outlet_id = p_outlet and w.business_date between p_from and p_to and w.day_end_id is null
    union all
    select 'batch', b.id, b.produced_at, b.business_date, coalesce(br.name, 'Mẻ'),
      case when b.output_qty is not null then trim(to_char(b.output_qty, 'FM999G999D0')) || ' ra' else b.batch_count || ' mẻ' end || coalesce(' · ' || b.reversal_reason, ''),
      null::int, coalesce(b.status, 'active'), b.created_by
      from production_batches b left join batch_recipes br on br.id = b.batch_recipe_id where b.outlet_id = p_outlet and b.business_date between p_from and p_to
    union all
    select 'label', l.id, l.created_at, l.business_date,
      case when l.edit_of is not null then 'Dán tem (đã sửa)' else 'Dán tem' end,
      l.cups || ' ly · ' || l.bottles || ' chai' || coalesce(' · ' || rv.reason, ''), null::int,
      case when ed.id is not null then 'edited' when rv.id is not null then 'reversed' else 'active' end, l.created_by
      from label_logs l
      left join label_logs rv on rv.reversal_of = l.id
      left join label_logs ed on ed.edit_of = l.id
     where l.outlet_id = p_outlet and l.business_date between p_from and p_to and l.reversal_of is null
    union all
    select 'photo', ph.id, ph.created_at, c.business_date,
      'Ảnh ' || case ph.kind when 'quay' then 'quầy' when 'bang_hieu' then 'bảng hiệu' else 'card xanh, card trắng' end,
      coalesce(case when rm.replaced_by is not null then 'Đã thay: ' else 'Đã gỡ: ' end || rm.reason, ''), null::int, case when rm.replaced_by is not null then 'edited' when rm.id is not null then 'removed' else 'active' end, ph.created_by
      from outlet_photos ph join outlet_photo_checks c on c.id = ph.check_id
      left join outlet_photo_removals rm on rm.photo_id = ph.id
     where c.outlet_id = p_outlet and c.business_date between p_from and p_to
    union all
    select 'cash_open', co.id, co.created_at, co.business_date, 'Tiền đầu ngày', co.note, co.amount_vnd,
      case when exists (select 1 from cash_opens n where n.edit_of = co.id) then 'edited' when exists (select 1 from cash_opens n where n.outlet_id = co.outlet_id and n.business_date = co.business_date and n.created_at > co.created_at) then 'superseded' else 'active' end,
      co.created_by
      from cash_opens co where co.outlet_id = p_outlet and co.business_date between p_from and p_to
    union all
    select 'attendance', ae.id, ae.at, ae.business_date, case ae.kind when 'in' then 'Chấm công vào' when 'out' then 'Chấm ra' else 'Chấm công' end,
      ae.note, null::int, 'active', ae.user_id
      from attendance_events ae where ae.outlet_id = p_outlet and ae.business_date between p_from and p_to
    union all
    select 'handover', h.id, h.created_at, h.business_date,
      case when h.handback then 'Bàn giao tiền' when h.in_shift then 'Giao tiền cho chủ (giữa ca)' else 'Giao tiền cho chủ' end,
      concat_ws(' · ', case when h.topup_vnd > 0 then 'gồm nhân viên bù ' || public._vnd(h.topup_vnd) end, h.short_reason, h.note), h.declared_vnd, case when exists (select 1 from cash_handovers n where n.edit_of = h.id) then 'edited' when public._cash_handover_state(h.id) = 'cancelled' then 'reversed' else 'active' end, h.created_by
      from cash_handovers h where h.outlet_id = p_outlet and h.business_date between p_from and p_to
    union all
    select 'cash_give', g.id, g.created_at, g.business_date, 'Chủ giao tiền mặt', g.note, g.amount_vnd, case when exists (select 1 from cash_gives n where n.edit_of = g.id) then 'edited' when (public._cash_give_state(g.id)).state = 'cancelled' then 'reversed' else 'active' end, g.created_by
      from cash_gives g where g.outlet_id = p_outlet and g.business_date between p_from and p_to
    union all
    select 'transfer', t.id, t.created_at, t.business_date,
      'Phiếu ' || t.code || case when t.from_outlet = p_outlet then ' gửi ' || (select name from outlets where id = t.to_outlet) else ' nhận từ ' || (select name from outlets where id = t.from_outlet) end,
      t.note, null::int, 'active', t.created_by
      from stock_transfers t where not t.hidden and (t.from_outlet = p_outlet or t.to_outlet = p_outlet) and t.business_date between p_from and p_to
    union all
    select 'thaw', th.id, th.created_at, th.business_date, 'Rã đông ' || (select name from ingredients where id = th.frozen_ingredient_id),
      trim(to_char(th.qty, 'FM999G999D0')) || coalesce(' · ' || th.reverse_reason, ''), null::int, th.status, th.created_by
      from thaws th where th.outlet_id = p_outlet and th.business_date between p_from and p_to
    union all
    select 'freeze', fz.id, fz.created_at, fz.business_date, 'Cất đông ' || (select name from ingredients where id = fz.from_item),
      replace(trim_scale(round(fz.qty, 1))::text, '.', ',') || ' ' || (select unit from ingredients where id = fz.from_item) || coalesce(' · ' || fz.reversal_reason, ''), null::int, fz.status, fz.created_by
      from stock_freezes fz where fz.outlet_id = p_outlet and fz.business_date between p_from and p_to
    union all
    select 'soak', sb.id, sb.created_at, sb.soaked_on, case sb.method when 'luoc' then 'Luộc ' else 'Ngâm ' end || (select name from ingredients where id = sb.raw_ingredient_id),
      trim(to_char(sb.raw_qty, 'FM999G999D0')) || coalesce(' · ' || sb.reverse_reason, ''), null::int, sb.status, sb.created_by
      from soak_batches sb where sb.outlet_id = p_outlet and sb.soaked_on between p_from and p_to
    union all
    select 'cook_batch', cb.id, cb.created_at, cb.cooked_on, 'Nấu ' || (select name from ingredients where id = cb.raw_ingredient_id),
      trim(to_char(cb.raw_qty, 'FM999G999D0')) || coalesce(' → ' || trim(to_char(cb.cooked_qty, 'FM999G999D0')), '') || coalesce(' · ' || cb.reverse_reason, ''),
      null::int, cb.status, cb.created_by
      from cook_batches cb where cb.outlet_id = p_outlet and cb.cooked_on between p_from and p_to
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'id', x.id, 'at', x.at, 'date', x.d, 'title', x.title, 'detail', nullif(x.detail, ''),
           'amount', x.amount, 'status', x.status, 'by', case when x.actor_id is not null then public._person_label(x.actor_id) end)
           order by x.at desc nulls last), '[]'::jsonb)
    into r from x;
  return r;
end $function$;

-- Xem đầy đủ một lần cất đông
create or replace function public.fn_history_detail(p_kind text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_outlet uuid; r jsonb; v_refs uuid[] := array[p_id];
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  case p_kind
  when 'expense' then
    select e.outlet_id, jsonb_build_object(
      'date', e.spent_on, 'at', e.created_at, 'by', public._person_label(e.created_by), 'status', e.status,
      'total', e.amount_vnd, 'note', e.note, 'source', e.source,
      'category', coalesce(c.name, case e.category when 'nhap_hang' then 'Nhập hàng' when 'mat_bang' then 'Mặt bằng' when 'luong' then 'Lương'
                    when 'dien_nuoc' then 'Điện nước, internet' else 'Khác' end),
      'item', e.item_name, 'qty', e.qty, 'qty_unit', i.purchase_unit, 'ingredient', i.name,
      'cash_source', e.cash_source, 'fund_place', e.fund_place, 'fund_skip', e.fund_skip, 'in_till', public.in_till(e), 'period_from', e.period_from, 'period_to', e.period_to,
      'purchase_id', e.purchase_id, 'reversal_of', e.reversal_of, 'reason', e.reversal_reason,
      'reversed', (select jsonb_build_object('at', x.created_at, 'by', public._person_label(x.created_by), 'reason', x.reversal_reason) from expenses x where x.reversal_of = e.id limit 1),
      'replaces', e.replaces_id, 'move', public.expense_move(e), 'moved_from_id', e.moved_from_id,
      'moved_into', (select x.id from expenses x where x.moved_from_id = e.id and x.replaces_id is null order by x.moved_at limit 1),
      'replaced_by', (select x.id from expenses x where x.replaces_id = e.id limit 1))
      into v_outlet, r
      from expenses e left join expense_categories c on c.id = e.category_id left join ingredients i on i.id = e.ingredient_id
     where e.id = p_id;
  when 'purchase' then
    select pu.outlet_id, jsonb_build_object(
      'date', pu.business_date, 'at', pu.purchased_at, 'by', public._person_label(pu.created_by), 'status', pu.status,
      'total', pu.total_vnd, 'note', pu.note, 'supplier', s.name, 'cash_source', pu.cash_source, 'fund_place', pu.fund_place, 'fund_skip', pu.fund_skip, 'receipt_url', pu.receipt_url,
      'reversal_of', pu.reversal_of, 'reason', pu.reversal_reason, 'edit_of', pu.edit_of,
      'edited_into', (select x.id from purchases x where x.edit_of = pu.id limit 1),
      'reversed', (select jsonb_build_object('at', x.created_at, 'by', public._person_label(x.created_by), 'reason', x.reversal_reason) from purchases x where x.reversal_of = pu.id limit 1),
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'qty', l.qty, 'unit_cost', l.unit_cost_vnd,
                 'amount', round(l.qty * l.unit_cost_vnd), 'expires_at', l.expires_at) order by i.sort_order, i.name), '[]')
                  from purchase_lines l join ingredients i on i.id = l.ingredient_id where l.purchase_id = coalesce(pu.reversal_of, pu.id)))
      into v_outlet, r
      from purchases pu left join suppliers s on s.id = pu.supplier_id where pu.id = p_id;
    v_refs := v_refs || array(select x.id from purchases x where x.reversal_of = p_id);
  when 'waste' then
    select w.outlet_id, jsonb_build_object(
      'date', w.business_date, 'at', w.created_at, 'by', public._person_label(w.created_by), 'status', w.status,
      'total', w.total_vnd, 'note', w.note, 'reason_code', w.reason_code,
      'destroyed_by', case when w.destroyed_by is not null then public._person_label(w.destroyed_by) end,
      'responsible', case when w.responsible_id is not null then public._person_label(w.responsible_id) end,
      'reversed', case when w.status = 'reversed' then jsonb_build_object('at', w.reversed_at, 'by', case when w.reversed_by is not null then public._person_label(w.reversed_by) end, 'reason', w.reversal_reason) end,
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'qty', l.qty, 'unit_cost', l.unit_cost, 'amount', l.amount_vnd,
                 'reason_code', l.reason_code, 'cooked', l.cooked, 'note', l.note) order by i.sort_order, i.name), '[]')
                  from waste_record_lines l join ingredients i on i.id = l.ingredient_id where l.waste_id = w.id))
      into v_outlet, r
      from waste_records w where w.id = p_id;
  when 'count' then
    select sc.outlet_id, jsonb_build_object(
      'date', sc.business_date, 'at', sc.counted_at, 'by', case when sc.counted_by is not null then public._person_label(sc.counted_by) end, 'status', 'active',
      'count_kind', sc.kind, 'reason', sc.reason, 'note', sc.note,
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'book', l.qty_book, 'actual', l.qty_actual,
                 'diff', l.qty_actual - l.qty_book, 'baseline', l.baseline, 'reason', l.reason,
                 'amount', (select round(sum(m.qty_delta * m.unit_cost_vnd)) from stock_movements m where m.ref_id = sc.id and m.ingredient_id = l.ingredient_id))
                 order by (l.qty_actual = l.qty_book), i.sort_order, i.name), '[]')
                  from stock_count_lines l join ingredients i on i.id = l.ingredient_id where l.stock_count_id = sc.id))
      into v_outlet, r
      from stock_counts sc where sc.id = p_id;
  when 'batch' then
    select b.outlet_id, jsonb_build_object(
      'date', b.business_date, 'at', b.produced_at, 'by', public._person_label(b.created_by), 'status', coalesce(b.status, 'active'),
      'recipe', br.name, 'batch_count', b.batch_count, 'output_qty', b.output_qty, 'output_unit', oi.unit, 'output_name', oi.name,
      'expires_at', b.expires_at, 'reason', b.reversal_reason)
      into v_outlet, r
      from production_batches b left join batch_recipes br on br.id = b.batch_recipe_id left join ingredients oi on oi.id = br.output_ingredient_id
     where b.id = p_id;
  when 'cook' then
    select c.outlet_id, jsonb_build_object(
      'date', c.business_date, 'at', c.cooked_at, 'by', public._person_label(c.created_by), 'status', c.status, 'note', c.note, 'reason', c.reversal_reason,
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'unit', 'chai', 'qty', l.qty) order by p.sort_order), '[]')
                  from cook_run_lines l join products p on p.id = l.product_id where l.cook_run_id = c.id))
      into v_outlet, r
      from cook_runs c where c.id = p_id;
  when 'soak' then
    select sb.outlet_id, jsonb_build_object(
      'date', sb.soaked_on, 'at', sb.created_at, 'by', public._person_label(sb.created_by), 'status', sb.status, 'note', sb.note,
      'method', coalesce(sb.method, 'ngam'), 'raw', ri.name, 'raw_unit', ri.unit, 'raw_qty', sb.raw_qty, 'out', si.name, 'out_qty', sb.soaked_qty,
      'finished_at', sb.finished_at, 'finished_by', case when sb.finished_by is not null then public._person_label(sb.finished_by) end,
      'plan', sb.plan_id is not null,
      'reversed', case when sb.status = 'reversed' then jsonb_build_object('at', sb.reversed_at, 'by', case when sb.reversed_by is not null then public._person_label(sb.reversed_by) end, 'reason', sb.reverse_reason) end)
      into v_outlet, r
      from soak_batches sb left join ingredients ri on ri.id = sb.raw_ingredient_id left join ingredients si on si.id = sb.soaked_ingredient_id
     where sb.id = p_id;
  when 'cook_batch' then
    select cb.outlet_id, jsonb_build_object(
      'date', cb.cooked_on, 'at', cb.created_at, 'by', public._person_label(cb.created_by), 'status', cb.status, 'note', cb.note,
      'raw', coalesce(src.name, ri.name), 'raw_unit', coalesce(src.unit, ri.unit), 'raw_qty', cb.raw_qty, 'out', ci.name, 'out_qty', cb.cooked_qty,
      'finished_at', cb.finished_at, 'finished_by', case when cb.finished_by is not null then public._person_label(cb.finished_by) end,
      'plan', cb.plan_id is not null,
      'reversed', case when cb.status = 'reversed' then jsonb_build_object('at', cb.reversed_at, 'by', case when cb.reversed_by is not null then public._person_label(cb.reversed_by) end, 'reason', cb.reverse_reason) end)
      into v_outlet, r
      from cook_batches cb left join ingredients ri on ri.id = cb.raw_ingredient_id left join ingredients src on src.id = cb.source_ingredient_id
      left join ingredients ci on ci.id = cb.cooked_ingredient_id
     where cb.id = p_id;
  when 'thaw' then
    select th.outlet_id, jsonb_build_object(
      'date', th.business_date, 'at', th.created_at, 'by', public._person_label(th.created_by), 'status', th.status,
      'raw', fi.name, 'raw_unit', fi.unit, 'raw_qty', th.qty, 'out', ci.name, 'out_qty', th.qty,
      'reversed', case when th.status = 'reversed' then jsonb_build_object('at', th.reversed_at, 'by', case when th.reversed_by is not null then public._person_label(th.reversed_by) end, 'reason', th.reverse_reason) end)
      into v_outlet, r
      from thaws th left join ingredients fi on fi.id = th.frozen_ingredient_id left join ingredients ci on ci.id = th.cooked_ingredient_id
     where th.id = p_id;
  when 'freeze' then
    select fz.outlet_id, jsonb_build_object(
      'date', fz.business_date, 'at', fz.created_at, 'by', public._person_label(fz.created_by), 'status', fz.status,
      'raw', fi.name, 'raw_unit', fi.unit, 'raw_qty', fz.qty, 'out', ci.name, 'out_qty', fz.qty,
      'reversed', case when fz.status = 'reversed' then jsonb_build_object('at', fz.reversed_at, 'by', case when fz.reversed_by is not null then public._person_label(fz.reversed_by) end, 'reason', fz.reversal_reason) end)
      into v_outlet, r
      from stock_freezes fz join ingredients fi on fi.id = fz.from_item join ingredients ci on ci.id = fz.to_item
     where fz.id = p_id;
  else
    raise exception 'Loại bản ghi % chưa có màn xem chi tiết', p_kind;
  end case;
  if v_outlet is null then raise exception 'Không tìm thấy bản ghi này. Có thể bản ghi thuộc cơ sở khác.' using errcode = 'P0002'; end if;
  if not public.can_manage_outlet(v_outlet) then
    raise exception 'Lịch sử bản ghi chỉ chủ cơ sở xem được' using errcode = '42501';
  end if;
  return r || jsonb_build_object('kind', p_kind, 'id', p_id, 'outlet_id', v_outlet,
    'moves', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'unit', x.unit, 'reason', x.reason, 'ref', x.ref_table, 'qty', x.q, 'amount', x.a)
                 order by x.reason, x.name), '[]')
                from (select i.name, i.unit, m.reason, m.ref_table, sum(m.qty_delta) q, round(sum(m.qty_delta * m.unit_cost_vnd)) a
                        from stock_movements m join ingredients i on i.id = m.ingredient_id
                       where m.ref_id = any(v_refs) and m.outlet_id = v_outlet
                       group by i.name, i.unit, m.reason, m.ref_table) x));
end $function$;

-- ===== 10. Quyền gọi hàm =====
revoke all on function public._cup_item(uuid, text) from public, anon, authenticated;
revoke all on function public._item_bal(uuid, uuid) from public, anon, authenticated;
revoke all on function public._cup_need(uuid, date) from public, anon, authenticated;
revoke all on function public._cup_unit_cost(uuid, date) from public, anon, authenticated;
revoke all on function public._take_cups(uuid, uuid, int, text, text, uuid, date) from public, anon, authenticated;
revoke all on function public._cup_grams(uuid, date) from public, anon, authenticated;
revoke all on function public._line_grams(uuid, numeric, date) from public, anon, authenticated;
revoke all on function public._cup_calc(uuid, date, jsonb, jsonb, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public._post_day_end_cups(uuid, date, uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public._draw_down(stock_transfers, uuid, uuid, text, numeric) from public, anon, authenticated;
revoke all on function public._fresh_lots(uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public._lots_json(uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public._due_stock(uuid) from public, anon, authenticated;
revoke all on function public._freeze(uuid, uuid, numeric, uuid, uuid) from public, anon, authenticated;
revoke all on function public.fn_day_end_cup_check(jsonb) from public, anon;
grant execute on function public.fn_day_end_cup_check(jsonb) to authenticated;
revoke all on function public.fn_due_stock(uuid) from public, anon;
grant execute on function public.fn_due_stock(uuid) to authenticated;
revoke all on function public.fn_stock_item_lots(uuid, uuid) from public, anon;
grant execute on function public.fn_stock_item_lots(uuid, uuid) to authenticated;
revoke all on function public.fn_post_freeze(jsonb) from public, anon;
grant execute on function public.fn_post_freeze(jsonb) to authenticated;
revoke all on function public.fn_reverse_freeze(uuid, text) from public, anon;
grant execute on function public.fn_reverse_freeze(uuid, text) to authenticated;
revoke all on function public.fn_post_stock_tasks(jsonb) from public, anon;
grant execute on function public.fn_post_stock_tasks(jsonb) to authenticated;
revoke all on function public.fn_finish_stock_task(jsonb) from public, anon;
grant execute on function public.fn_finish_stock_task(jsonb) to authenticated;
revoke all on function public.fn_cancel_stock_task(uuid) from public, anon;
grant execute on function public.fn_cancel_stock_task(uuid) to authenticated;
revoke all on function public.fn_stock_tasks(uuid) from public, anon;
grant execute on function public.fn_stock_tasks(uuid) to authenticated;
revoke all on function public.fn_transfer_preview(jsonb) from public, anon;
grant execute on function public.fn_transfer_preview(jsonb) to authenticated;
