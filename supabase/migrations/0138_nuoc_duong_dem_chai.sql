-- 0138 (Tùng 10/12/2026 10:38, 10:39; trả lời 10:4x): đếm nước đường lúc ghi cuối ngày ở chi nhánh dùng bếp.
-- "1 chai nước đường là 330ml. Chai dư thì cho cân lên, trừ vỏ 19.9g, còn lại sẽ quy đổi ra ml. Tạm lấy tỷ lệ 100ml -> 110g."
-- "cho phép nhập chai nguyên cộng với chai không đầy, chai không đầy thì cân lên" (thay cách nhập 1/5–4/5).
-- Syrup thành một dòng của bước Cân nguyên liệu: app quy ra ml (chai nguyên × 330 + (cân − 19,9 × số chai dở) × 100 ÷ 110) rồi gửi như số cân.
-- Sổ syrup chỉnh về số đếm, lệch vào hao hụt như cân nguyên liệu (Tùng chọn). Ba số nằm ở Thiết lập, Tùng cập nhật tỷ lệ sau.

alter table public.org_kitchen_settings add column if not exists syrup_bottle_ml numeric not null default 330;
alter table public.org_kitchen_settings add column if not exists syrup_bottle_tare_g numeric not null default 19.9;
alter table public.org_kitchen_settings add column if not exists syrup_g_per_100ml numeric not null default 110;

-- Mặt hàng phải cân lúc ghi cuối ngày: đồ đã nấu như 0099, thêm syrup ở chi nhánh dùng bếp khi có sổ hoặc có phát sinh trong ngày
create or replace function public._weigh_items(p_outlet uuid, p_date date) returns table (ingredient_id uuid, name text, unit text, sort_order int)
language sql stable security definer set search_path = public as $$
  select c.id, raw.name, c.unit, c.sort_order
    from outlets o join ingredients c on c.org_id = o.org_id and c.cooked_of is not null and c.status = 'active'
    join ingredients raw on raw.id = c.cooked_of
   where o.id = p_outlet and o.sells_cooked
     and exists (select 1 from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id and m.reason = 'transfer_in')
     and (coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id), 0) <> 0
          or exists (select 1 from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id and m.business_date = p_date))
  union all
  select s.id, s.name, s.unit, s.sort_order
    from outlets o join ingredients s on s.org_id = o.org_id and s.code = 'syrup' and s.status = 'active'
   where o.id = p_outlet and o.sells_cooked
     and (coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = s.id), 0) <> 0
          or exists (select 1 from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = s.id and m.business_date = p_date))
$$;
revoke all on function public._weigh_items(uuid, date) from public, anon, authenticated;

do $$
declare v_def text; v_new text;
begin
  -- Lẽ ra còn của syrup trừ phần nằm trong chai tồn (theo công thức, như đồ đã nấu)
  select pg_get_functiondef('public._weigh_calc(uuid,date,jsonb,jsonb,boolean)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$      join ingredients raw on raw.id = n.ingredient_id and raw.cooked_at_kitchen
      join ingredients c on c.cooked_of = raw.id$a$,
    $a$      join ingredients raw on raw.id = n.ingredient_id and (raw.cooked_at_kitchen or raw.code = 'syrup')
      join ingredients c on (raw.cooked_at_kitchen and c.cooked_of = raw.id) or (not raw.cooked_at_kitchen and raw.code = 'syrup' and c.id = raw.id)$a$);
  if v_new = v_def then raise exception 'không vá được _weigh_calc'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$'frozen_alert_days', k.frozen_alert_days),$a$,
    $a$'frozen_alert_days', k.frozen_alert_days, 'syrup_bottle_ml', k.syrup_bottle_ml, 'syrup_bottle_tare_g', k.syrup_bottle_tare_g, 'syrup_g_per_100ml', k.syrup_g_per_100ml),$a$);
  if v_new = v_def then raise exception 'không vá được fn_org_settings'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_set_org_setting(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$('kitchen.frozen_alert_days', 'org_kitchen_settings', 'frozen_alert_days', 'int', 1, 365),$a$,
    $a$('kitchen.frozen_alert_days', 'org_kitchen_settings', 'frozen_alert_days', 'int', 1, 365),
    ('kitchen.syrup_bottle_ml', 'org_kitchen_settings', 'syrup_bottle_ml', 'num', 1, 5000),
    ('kitchen.syrup_bottle_tare_g', 'org_kitchen_settings', 'syrup_bottle_tare_g', 'num', 0, 1000),
    ('kitchen.syrup_g_per_100ml', 'org_kitchen_settings', 'syrup_g_per_100ml', 'num', 50, 300),$a$);
  if v_new = v_def then raise exception 'không vá được fn_set_org_setting'; end if;
  execute v_new;
end $$;
