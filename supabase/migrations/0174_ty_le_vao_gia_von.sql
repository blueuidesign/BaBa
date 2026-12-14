-- 0174 · Tỷ lệ sẵn dùng/gốc vào giá vốn, trừ kho hàng tươi, giá đồ sẵn dùng; tính lại giá vốn đơn từ 01/11/2026
-- Vì sao: Tùng 14/12/2026 10:31 "Tôi muốn tỷ lệ quy đổi trên áp dụng cho các đơn từ tháng 11 luôn";
--   10:37 "Tôi duyệt 5 giả định T1 - T5" (docs/Thong_tin_cung_cap.md). Tỷ lệ Tùng duyệt 14/12 08:58–10:19,
--   đã ghi vào ingredients.cook_ratio 14/12 ~10:2x (soak_ratio = 1 mọi loại, nên cook_ratio là tỷ lệ sẵn dùng/gốc cả chuỗi).
-- Công thức món ghi gam SẴN DÙNG; giá chuẩn (ingredient_std_costs) là giá hàng GỐC lúc mua (đ/g).
--   Giá 1 g sẵn dùng = giá gốc ÷ tỷ lệ. Ví dụ đậu đỏ 62 đ/g khô, tỷ lệ 2,2 → 28,2 đ/g đã nấu.
-- Thay đổi:
--   1) Thanh long đỏ: cook_ratio = 0,65 (ruột sống / trái, Tùng 14/12). Thiết lập cho admin sửa tỷ lệ hàng tươi (plan_fresh).
--   2) fn_unit_cost_detail, _custom_unit_cost (Buffet): tiền nguyên liệu = gam × giá gốc ÷ tỷ lệ (T2: một tỷ lệ ở Thiết lập,
--      đơn đã lưu giữ giá vốn đã chụp).
--   3) _std_unit_cost, _waste_unit_cost: mặt hàng đã nấu, cấp đông định giá = giá gốc ÷ tỷ lệ (Đối chiếu kho, Hao hụt,
--      Giá trị hàng tồn, Thẻ kho, Báo cáo bếp, Cần xử lý, hủy hàng hỏng). Đã ngâm = giá khô ÷ tỷ lệ ngâm (đang 1).
--   4) T4: bán, hủy chai, sữa lẻ hủy mà trừ thẳng hàng gốc (không đổi sang đồ đã nấu) thì trừ gam ÷ tỷ lệ
--      (_stock_qty). Hiện chỉ đổi thanh long: 60 g ruột → 92,3 g trái. Đồ đã nấu vẫn trừ đúng gam công thức.
--   5) fn_delivery_plan: hàng tươi, bột trong kế hoạch giao tính theo gam gốc = gam công thức ÷ tỷ lệ.
--   6) T1: order_lines.unit_cost_before_0174 giữ giá vốn cũ; đơn từ 01/11/2026 tính lại giá vốn = giá cũ + phần chênh
--      do tỷ lệ (chỉ phần nguyên liệu; syrup, bao bì, túi giữ nguyên). Đơn 29–31/10 giữ nguyên.
--   T3: không sửa sổ kho cũ (mọi chi nhánh đã đặt lại tồn 09–10/12). T5: bắp, đậu phộng, matcha, cacao tỷ lệ 1.
-- Tương thích ngược: thêm cột, không đổi nghĩa cột cũ. Tỷ lệ = 1 cho mọi số như cũ.
-- Kiểm thử: tests/db/t_79_ty_le_gia_von.sql

-- 1) Thanh long 0,65
do $$
declare r record;
begin
  for r in select i.id, i.org_id, i.cook_ratio from ingredients i where i.code = 'thanh_long' and i.cook_ratio = 1 loop
    update ingredients set cook_ratio = 0.65 where id = r.id;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by)
    select r.org_id, 'cook_ratio:' || r.id, r.cook_ratio::text, '0.65', u.id
      from auth.users u where u.email = 'mr.tungvx@gmail.com';
  end loop;
end $$;

-- Tỷ lệ sẵn dùng/gốc của một nguyên liệu gốc (> 0, mặc định 1)
create or replace function public._yield(p_ing uuid) returns numeric
language sql stable security definer set search_path to 'public' as $fn$
  select coalesce((select nullif(cook_ratio, 0) from ingredients where id = p_ing), 1)
$fn$;

-- Gam trừ kho: trừ thẳng hàng gốc thì gam công thức (sẵn dùng) ÷ tỷ lệ; đổi sang đồ đã nấu thì giữ nguyên
create or replace function public._stock_qty(p_outlet uuid, p_ing uuid, p_qty numeric) returns numeric
language sql stable security definer set search_path to 'public' as $fn$
  select case when public._stock_item(p_outlet, p_ing) = p_ing then p_qty / public._yield(p_ing) else p_qty end
$fn$;

-- 2) Giá vốn món
create or replace function public.fn_unit_cost_detail(p_product uuid, p_container text, p_date date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $fn$
declare
  v_org uuid; v_ml numeric; v_recipe uuid; v_items jsonb; v_missing int; v_nl numeric;
  v_syr numeric; v_pack int; v_pack_bd jsonb;
begin
  select org_id, cost_syrup_ml into v_org, v_ml from products where id = p_product;
  if v_org is null then return null; end if;
  select r.id into v_recipe from recipes r
   where r.product_id = p_product and r.status = 'approved' and r.valid_from <= p_date and (r.valid_to is null or r.valid_to > p_date)
   order by r.valid_from desc limit 1;
  if v_recipe is null then
    select r.id into v_recipe from recipes r where r.product_id = p_product and r.status = 'approved' order by r.valid_from desc limit 1;
  end if;
  if v_recipe is null then return jsonb_build_object('total', null, 'reason', 'no_recipe'); end if;
  -- 0174: gam công thức là gam sẵn dùng; giá 1 g sẵn dùng = giá gốc ÷ tỷ lệ
  select jsonb_agg(jsonb_build_object('ingredient_id', i.id, 'name', i.name, 'qty', ri.qty, 'unit', i.unit, 'cost_per_unit', c.cost_per_unit,
                                      'ratio', public._yield(i.id), 'raw_qty', round(ri.qty / public._yield(i.id), 1),
                                      'cost', round(ri.qty * c.cost_per_unit / public._yield(i.id))) order by i.sort_order),
         count(*) filter (where c.cost_per_unit is null), sum(ri.qty * c.cost_per_unit / public._yield(i.id))
    into v_items, v_missing, v_nl
    from recipe_items ri join ingredients i on i.id = ri.ingredient_id
    left join lateral (select s.cost_per_unit from ingredient_std_costs s
                        where s.org_id = v_org and s.ingredient_id = ri.ingredient_id and s.valid_from <= p_date
                        order by s.valid_from desc limit 1) c on true
   where ri.recipe_id = v_recipe;
  select s.cost_per_unit into v_syr from ingredient_std_costs s join ingredients i on i.id = s.ingredient_id
   where s.org_id = v_org and i.code = 'syrup' and s.valid_from <= p_date order by s.valid_from desc limit 1;
  select k.cost_vnd, k.breakdown into v_pack, v_pack_bd from container_std_costs k
   where k.org_id = v_org and k.container = coalesce(p_container, 'chai') and k.valid_from <= p_date order by k.valid_from desc limit 1;
  if coalesce(v_missing, 0) > 0 or v_items is null or v_pack is null or (v_ml > 0 and v_syr is null) then
    return jsonb_build_object('total', null, 'reason', 'missing_cost', 'items', v_items);
  end if;
  return jsonb_build_object(
    'total', round(v_nl + v_ml * coalesce(v_syr, 0) + v_pack)::int,
    'ingredients', round(v_nl)::int, 'syrup', round(v_ml * coalesce(v_syr, 0))::int, 'syrup_ml', v_ml,
    'packaging', v_pack, 'packaging_breakdown', v_pack_bd, 'items', v_items, 'recipe_id', v_recipe);
end $fn$;

create or replace function public._custom_unit_cost(p_line uuid, p_date date)
returns integer language plpgsql stable security definer set search_path to 'public' as $fn$
declare l order_lines; v_org uuid; v_ml numeric; v_nl numeric; v_missing int; v_syr numeric; v_pack int;
begin
  select * into l from order_lines where id = p_line;
  select pd.org_id, case when l.sugar = 'less' then least(pd.cost_syrup_ml, 20) else pd.cost_syrup_ml end
    into v_org, v_ml from products pd where pd.id = l.product_id;
  -- 0174: gam sẵn dùng × giá gốc ÷ tỷ lệ
  select sum(i.qty * c.cost_per_unit / public._yield(i.ingredient_id)), count(*) filter (where c.cost_per_unit is null) into v_nl, v_missing
    from order_line_items i
    left join lateral (select s.cost_per_unit from ingredient_std_costs s
                        where s.org_id = v_org and s.ingredient_id = i.ingredient_id and s.valid_from <= p_date
                        order by s.valid_from desc limit 1) c on true
   where i.order_line_id = p_line;
  select s.cost_per_unit into v_syr from ingredient_std_costs s join ingredients g on g.id = s.ingredient_id
   where s.org_id = v_org and g.code = 'syrup' and s.valid_from <= p_date order by s.valid_from desc limit 1;
  select k.cost_vnd into v_pack from container_std_costs k
   where k.org_id = v_org and k.container = coalesce(l.container, 'chai') and k.valid_from <= p_date order by k.valid_from desc limit 1;
  if coalesce(v_missing, 0) > 0 or v_nl is null or v_pack is null or (v_ml > 0 and v_syr is null) then return null; end if;
  return round(v_nl + v_ml * coalesce(v_syr, 0) + v_pack)::int;
end $fn$;

-- 3) Giá mặt hàng trong kho
create or replace function public._std_unit_cost(p_ing uuid, p_date date)
returns numeric language sql stable security definer set search_path to 'public' as $fn$
  with base as (
    select coalesce(raw2.id, raw1.id, i.id) as id,
           -- 0174: đã nấu, cấp đông = giá gốc ÷ tỷ lệ sẵn dùng/gốc
           case when coalesce(raw2.id, raw1.id) is not null then public._yield(coalesce(raw2.id, raw1.id)) else 1 end as r
      from ingredients i
      left join ingredients raw1 on raw1.id = i.cooked_of
      left join ingredients c on c.id = i.frozen_of left join ingredients raw2 on raw2.id = c.cooked_of
     where i.id = p_ing)
  select s.cost_per_unit / base.r from ingredient_std_costs s, base
   where s.ingredient_id = base.id and s.valid_from <= p_date order by s.valid_from desc limit 1
$fn$;

create or replace function public._waste_unit_cost(p_org uuid, p_ing uuid, p_date date)
returns numeric language plpgsql stable security definer set search_path to 'public' as $fn$
declare v numeric; v_name text; c text; v_dry uuid; v_r numeric;
begin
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
end $fn$;

-- 4) T4, 5) kế hoạch giao, Thiết lập: vá thân hàm đang chạy (cách làm như 0151)
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public._apply_sale_stock(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$select public._stock_item(v.outlet_id, y.ingredient_id) as item_id, y.qty$a$,
                          $a$select public._stock_item(v.outlet_id, y.ingredient_id) as item_id, public._stock_qty(v.outlet_id, y.ingredient_id, y.qty) as qty$a$);
  if v_new = v_def then raise exception '0174: không vá được _apply_sale_stock'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_post_day_end(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$select v_outlet, public._stock_item(v_outlet, n.ingredient_id), -sum(n.qty), 'waste', 'day_ends', v_id, v_date$a$,
                          $a$select v_outlet, public._stock_item(v_outlet, n.ingredient_id), -sum(public._stock_qty(v_outlet, n.ingredient_id, n.qty)), 'waste', 'day_ends', v_id, v_date$a$);
  if v_new = v_def then raise exception '0174: không vá được fn_post_day_end'; end if;
  execute v_new;

  select pg_get_functiondef('public._post_day_end_leftovers(uuid, date, uuid, jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$select p_outlet, public._stock_item(p_outlet, n.ingredient_id), -sum(n.qty), 'waste', 'day_ends', p_id, p_date$a$,
                          $a$select p_outlet, public._stock_item(p_outlet, n.ingredient_id), -sum(public._stock_qty(p_outlet, n.ingredient_id, n.qty)), 'waste', 'day_ends', p_id, p_date$a$);
  if v_new = v_def then raise exception '0174: không vá được _post_day_end_leftovers'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_delivery_plan(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$jsonb_build_object('ingredient_id', a.id, 'qty', ri.qty))$a$,
                          $a$jsonb_build_object('ingredient_id', a.id, 'qty', round(ri.qty / public._yield(a.id), 1), 'ready_qty', ri.qty))$a$);
  if v_new = v_def then raise exception '0174: không vá được fn_delivery_plan'; end if;
  execute v_new;

  -- Thiết lập: admin sửa được tỷ lệ của hàng tươi (thanh long…), danh sách trả ở 'fresh_items'
  select pg_get_functiondef('public.fn_set_org_setting(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$if not exists (select 1 from ingredients where id = v_target and org_id = v_org and cooked_at_kitchen) then raise exception 'Chọn một loại hạt bếp nấu'; end if;$a$,
                          $a$if not exists (select 1 from ingredients where id = v_target and org_id = v_org and (cooked_at_kitchen or plan_fresh)) then raise exception 'Chọn một loại hạt bếp nấu hoặc hàng tươi'; end if;$a$);
  if v_new = v_def then raise exception '0174: không vá được fn_set_org_setting'; end if;
  v_new := replace(v_new, $a$'Tỷ lệ phải là số từ 0,1 đến 5 (gam đã nấu ra từ 1 g gốc)'$a$, $a$'Tỷ lệ phải là số từ 0,1 đến 5 (gam sẵn dùng ra từ 1 g gốc)'$a$);
  execute v_new;

  select pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$    'buffet_items', coalesce(($a$,
    $a$    'fresh_items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'cook_ratio', i.cook_ratio) order by i.sort_order, i.name)
                from ingredients i where i.org_id = v_org and i.plan_fresh and not i.cooked_at_kitchen and i.status = 'active'), '[]'::jsonb),
    'buffet_items', coalesce(($a$);
  if v_new = v_def then raise exception '0174: không vá được fn_org_settings'; end if;
  execute v_new;
end $$;

-- 6) T1: tính lại giá vốn đơn từ 01/11/2026, giữ số cũ
alter table public.order_lines add column if not exists unit_cost_before_0174 integer;
comment on column public.order_lines.unit_cost_before_0174 is
  '0174: giá vốn đã chụp trước khi áp tỷ lệ sẵn dùng/gốc (Tùng 14/12/2026). Null = dòng không tính lại.';

with l as (
  select l.id, l.unit_cost_vnd, o.business_date d, pd.org_id,
         case when exists (select 1 from order_line_items x where x.order_line_id = l.id) then null
              else coalesce(l.recipe_id, (public.fn_unit_cost_detail(l.product_id, coalesce(l.container, 'chai'), o.business_date)->>'recipe_id')::uuid) end as recipe_id
    from order_lines l join orders o on o.id = l.order_id join products pd on pd.id = l.product_id
   where o.business_date >= date '2026-11-01' and l.unit_cost_vnd is not null and l.unit_cost_before_0174 is null
), parts as (
  select l.id, x.ingredient_id, x.qty from l join order_line_items x on x.order_line_id = l.id where l.recipe_id is null
  union all
  select l.id, ri.ingredient_id, ri.qty from l join recipe_items ri on ri.recipe_id = l.recipe_id
), delta as (
  select p.id, sum(p.qty * c.cost_per_unit * (1 / public._yield(p.ingredient_id) - 1)) dv
    from parts p join l on l.id = p.id
    cross join lateral (select s.cost_per_unit from ingredient_std_costs s
                         where s.org_id = l.org_id and s.ingredient_id = p.ingredient_id and s.valid_from <= l.d
                         order by s.valid_from desc limit 1) c
   group by p.id
)
update public.order_lines t
   set unit_cost_before_0174 = t.unit_cost_vnd,
       unit_cost_vnd = round(t.unit_cost_vnd + d.dv)::int
  from delta d
 where t.id = d.id and round(d.dv) <> 0;
