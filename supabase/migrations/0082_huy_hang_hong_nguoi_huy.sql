-- 0082 · Hủy hàng hỏng: người hủy, người phụ trách; màn riêng chỉ chủ cơ sở, có vật tư (Tùng 08/12/2026, thiết kế HH01–HH06)
-- Người hủy = người làm hỏng hoặc phát hiện; Người phụ trách = người chịu trách nhiệm ca/cơ sở.
-- Danh sách chọn = nhân viên và chủ cơ sở của cơ sở đó. Điền sẵn: người hủy = người đang dùng máy, phụ trách = chủ cơ sở.
-- Màn riêng (fn_post_ingredient_waste) chỉ chủ cơ sở hoặc admin; hủy trong vòng 7 ngày (giữ như cũ); có thêm vật tư.
-- Ghi cuối ngày (fn_post_day_end) nhận thêm damage_by, damage_resp.

alter table public.waste_records add column if not exists destroyed_by uuid references public.profiles(id);
alter table public.waste_records add column if not exists responsible_id uuid references public.profiles(id);
comment on column public.waste_records.destroyed_by is 'Người hủy: người làm hỏng hoặc phát hiện hàng hỏng (0082)';
comment on column public.waste_records.responsible_id is 'Người phụ trách ca/cơ sở lúc hủy (0082)';

-- Người chọn được ở một cơ sở: nhân viên, chủ cơ sở đang hoạt động; admin của tổ chức cũng được ghi tên mình
create or replace function public._is_outlet_person(p_outlet uuid, p_user uuid)
returns boolean language sql stable security definer set search_path to 'public' as $fn$
  select exists (select 1 from memberships m where m.outlet_id = p_outlet and m.user_id = p_user and m.status = 'active')
      or exists (select 1 from org_memberships om join outlets o on o.org_id = om.org_id where o.id = p_outlet and om.user_id = p_user);
$fn$;
revoke all on function public._is_outlet_person(uuid, uuid) from public, anon, authenticated;

create or replace function public.fn_outlet_people(p_outlet uuid)
returns table (user_id uuid, name text, role text)
language plpgsql stable security definer set search_path to 'public' as $fn$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then
    raise exception 'Bạn không có quyền xem cơ sở này' using errcode = '42501';
  end if;
  return query
  select m.user_id, coalesce(nullif(btrim(pr.full_name), ''), split_part(pr.email, '@', 1)), m.role
    from memberships m join profiles pr on pr.id = m.user_id
   where m.outlet_id = p_outlet and m.status = 'active' and m.user_id is not null
   order by case m.role when 'owner' then 0 else 1 end, 2;
end $fn$;
revoke all on function public.fn_outlet_people(uuid) from public, anon;
grant execute on function public.fn_outlet_people(uuid) to authenticated;

-- Giá chuẩn từng nguyên liệu, vật tư ở một ngày, để màn hủy hiện tiền ước tính (cùng giá với phiếu hủy, mục Hao hụt)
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
    from ingredients i where i.org_id = v_org and i.status = 'active';
end $fn$;
revoke all on function public.fn_waste_unit_costs(uuid, date) from public, anon;
grant execute on function public.fn_waste_unit_costs(uuid, date) to authenticated;

create or replace function public._waste_people_error(p_outlet uuid, p_by uuid, p_resp uuid)
returns text language plpgsql stable security definer set search_path to 'public' as $fn$
begin
  if p_by is not null and not public._is_outlet_person(p_outlet, p_by) then return 'Người hủy không thuộc cơ sở này'; end if;
  if p_resp is not null and not public._is_outlet_person(p_outlet, p_resp) then return 'Người phụ trách không thuộc cơ sở này'; end if;
  return null;
end $fn$;
revoke all on function public._waste_people_error(uuid, uuid, uuid) from public, anon, authenticated;

-- Hàng hỏng của Ghi cuối ngày, có người hủy, người phụ trách
create or replace function public._post_day_end_damage(p_outlet uuid, p_date date, p_day_end uuid, p_lines jsonb, p_by uuid, p_resp uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare v_org uuid; v_id uuid; v_total int; v_err text;
begin
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then return null; end if;
  select org_id into v_org from outlets where id = p_outlet;
  v_err := public._waste_lines_error(v_org, p_lines, true);
  if v_err is not null then raise exception 'Hàng hỏng: %', v_err using errcode = 'P0001'; end if;
  v_err := public._waste_people_error(p_outlet, p_by, p_resp);
  if v_err is not null then raise exception 'Hàng hỏng: %', v_err using errcode = 'P0001'; end if;
  insert into waste_records (outlet_id, business_date, reason_code, note, day_end_id, destroyed_by, responsible_id)
  values (p_outlet, p_date, 'khac', 'Ghi cuối ngày', p_day_end, coalesce(p_by, auth.uid()), p_resp) returning id into v_id;
  v_total := public._insert_waste_lines(v_id, p_outlet, v_org, p_date, p_lines);
  return jsonb_build_object('id', v_id, 'total_vnd', v_total, 'lines', (select count(*) from waste_record_lines where waste_id = v_id));
end $fn$;
revoke all on function public._post_day_end_damage(uuid, date, uuid, jsonb, uuid, uuid) from public, anon, authenticated;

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
  if v_date <> public.vn_today() and not public.can_manage_outlet(v_outlet) then
    raise exception 'Nhân viên chỉ ghi cuối ngày cho hôm nay. Ngày khác thì nhờ chủ cơ sở.' using errcode = '42501';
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
  select v_outlet, n.ingredient_id, -sum(n.qty), 'waste', 'day_ends', v_id, v_date
    from day_end_lines l, lateral public._parts_stock_need(l.product_id, public.current_recipe(l.product_id, v_date), 'chai', null, l.waste_qty) n
   where l.day_end_id = v_id and l.waste_qty > 0
   group by n.ingredient_id having sum(n.qty) > 0;

  -- Hủy hàng hỏng (0074, 0082): có người hủy, người phụ trách
  v_dmg := public._post_day_end_damage(v_outlet, v_date, v_id, coalesce(p->'damage', '[]'::jsonb),
                                       nullif(p->>'damage_by', '')::uuid, nullif(p->>'damage_resp', '')::uuid);
  return jsonb_build_object('id', v_id, 'left_total', v_left, 'waste_total', v_waste, 'expected_cash_vnd', v_ecash, 'expected_transfer_vnd', v_etr,
                            'cash_open_vnd', v_open, 'damage', v_dmg);
end $fn$;

-- Màn Hủy hàng hỏng riêng: chỉ chủ cơ sở hoặc admin; nhận cả vật tư; người hủy, người phụ trách
create or replace function public.fn_post_ingredient_waste(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_lines jsonb := coalesce(p->'lines', '[]'::jsonb);
  v_by uuid := coalesce(nullif(p->>'destroyed_by', '')::uuid, auth.uid());
  v_resp uuid := nullif(p->>'responsible_id', '')::uuid;
  v_org uuid; v_id uuid; v_total int; v_err text;
begin
  if auth.uid() is null or not public.can_manage_outlet(v_outlet) then
    raise exception 'Chỉ chủ cơ sở ghi được ở màn Hủy hàng hỏng. Nhân viên ghi hàng hỏng ở Ghi cuối ngày.' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from waste_records where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_date > public.vn_today() then raise exception 'Không ghi hủy cho ngày chưa tới' using errcode = 'P0001'; end if;
  if v_date < public.vn_today() - 6 then raise exception 'Chỉ ghi hủy trong 7 ngày gần nhất' using errcode = 'P0001'; end if;
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then raise exception 'Chưa chọn mục nào để hủy' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(v_lines) x where nullif(x->>'reason_code', '') is null) then
    raise exception 'Chọn lý do cho từng mục' using errcode = 'P0001';
  end if;

  select org_id into v_org from outlets where id = v_outlet;
  v_err := public._waste_lines_error(v_org, v_lines, true);
  if v_err is not null then raise exception '%', v_err using errcode = 'P0001'; end if;
  v_err := public._waste_people_error(v_outlet, v_by, v_resp);
  if v_err is not null then raise exception '%', v_err using errcode = 'P0001'; end if;

  insert into waste_records (outlet_id, client_id, business_date, reason_code, note, destroyed_by, responsible_id)
  values (v_outlet, v_client, v_date, 'khac', left(v_note, 200), v_by, v_resp) returning id into v_id;
  v_total := public._insert_waste_lines(v_id, v_outlet, v_org, v_date, v_lines);
  return jsonb_build_object('id', v_id, 'total_vnd', v_total,
    'no_cost', (select count(*) from waste_record_lines where waste_id = v_id and unit_cost is null));
end $fn$;
revoke all on function public.fn_post_ingredient_waste(jsonb) from public, anon;
grant execute on function public.fn_post_ingredient_waste(jsonb) to authenticated;
