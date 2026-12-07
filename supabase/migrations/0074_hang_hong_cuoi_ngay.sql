-- 0074 · Hàng hỏng trong Ghi cuối ngày (Tùng duyệt Z12–Z14, 07/12/2026)
-- Bước 4 "Hàng hỏng" của Ghi cuối ngày: vật tư hỏng khi chưa đựng sữa (chai, ly, túi…) và nguyên liệu hỏng (tươi, hạt, bột).
-- Dùng lại phiếu hủy của 0071:
--   1) waste_records.day_end_id: phiếu ghi kèm bản cuối ngày; hoàn tác (hoặc sửa) cuối ngày thì hoàn tác phiếu này.
--   2) waste_record_lines.reason_code: lý do theo từng dòng (vật tư: vỡ/nứt, móp/méo, bẩn, ướt, nắp hỏng; nguyên liệu: như 0071).
--      Phiếu từ cuối ngày có reason_code chung = 'khac', ghi chú "Ghi cuối ngày"; lý do thật nằm ở từng dòng.
--   3) Phiếu cuối ngày nhận cả vật tư (grp packaging). fn_post_ingredient_waste (màn Hủy nguyên liệu) giữ nguyên.
--   4) Đơn giá vật tư: giá chuẩn nguyên liệu; chưa có thì lấy giá trong bảng bao bì chuẩn (container_std_costs) theo đúng tên.
-- Chỉ thêm cột và hàm, không xóa dữ liệu.

alter table public.waste_records add column if not exists day_end_id uuid references public.day_ends(id);
create index if not exists waste_records_day_end on public.waste_records (day_end_id) where day_end_id is not null;
comment on column public.waste_records.day_end_id is 'Phiếu ghi ở bước Hàng hỏng của Ghi cuối ngày (0074); hoàn tác cuối ngày thì hoàn tác phiếu';

alter table public.waste_record_lines add column if not exists reason_code text
  check (reason_code is null or reason_code in ('heo_dap', 'thoi_hong', 'moc', 'mot_sau', 'am', 'qua_han', 'roi_vai', 'khac',
                                                 'vo_nut', 'mop_meo', 'ban', 'uot', 'nap_hong'));
comment on column public.waste_record_lines.reason_code is 'Lý do của từng dòng (0074). Null = dùng lý do chung của phiếu';

-- Đơn giá một đơn vị kho để tính tiền hủy: giá chuẩn; vật tư chưa có giá chuẩn thì lấy theo tên trong bao bì chuẩn
create or replace function public._waste_unit_cost(p_org uuid, p_ing uuid, p_date date)
returns numeric language plpgsql stable security definer set search_path to 'public' as $fn$
declare v numeric; v_name text; c text;
begin
  select s.cost_per_unit into v from ingredient_std_costs s
   where s.org_id = p_org and s.ingredient_id = p_ing and s.valid_from <= p_date order by s.valid_from desc limit 1;
  if v is not null then return v; end if;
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
revoke all on function public._waste_unit_cost(uuid, uuid, date) from public, anon, authenticated;

-- Ghi phiếu hàng hỏng gắn với bản cuối ngày. Gọi từ fn_post_day_end (đã kiểm quyền).
create or replace function public._post_day_end_damage(p_outlet uuid, p_date date, p_day_end uuid, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare v_org uuid; v_id uuid; v_total int; v_bad text;
begin
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then return null; end if;
  if exists (select 1 from jsonb_array_elements(p_lines) x where coalesce((x->>'qty')::numeric, 0) <= 0) then
    raise exception 'Hàng hỏng: số lượng phải lớn hơn 0' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) x where nullif(x->>'reason_code', '') is null) then
    raise exception 'Hàng hỏng: mỗi dòng cần chọn một lý do' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) x where x->>'reason_code' not in
             ('heo_dap', 'thoi_hong', 'moc', 'mot_sau', 'am', 'qua_han', 'roi_vai', 'khac', 'vo_nut', 'mop_meo', 'ban', 'uot', 'nap_hong')) then
    raise exception 'Hàng hỏng: lý do không hợp lệ' using errcode = 'P0001';
  end if;
  select org_id into v_org from outlets where id = p_outlet;
  select string_agg(coalesce(i.name, 'không rõ'), ', ') into v_bad
    from jsonb_array_elements(p_lines) x left join ingredients i on i.id = (x->>'ingredient_id')::uuid and i.org_id = v_org
   where i.id is null or i.grp not in ('main', 'additive', 'made', 'packaging');
  if v_bad is not null then raise exception 'Hàng hỏng: không ghi được %', v_bad using errcode = 'P0001'; end if;

  insert into waste_records (outlet_id, business_date, reason_code, note, day_end_id)
  values (p_outlet, p_date, 'khac', 'Ghi cuối ngày', p_day_end) returning id into v_id;
  insert into waste_record_lines (waste_id, ingredient_id, qty, unit_cost, amount_vnd, reason_code)
  select v_id, x.ing, x.q, c.u, round(x.q * coalesce(c.u, 0))::int, x.r
    from (select (e->>'ingredient_id')::uuid ing, e->>'reason_code' r, sum((e->>'qty')::numeric) q
            from jsonb_array_elements(p_lines) e group by 1, 2) x
    cross join lateral (select public._waste_unit_cost(v_org, x.ing, p_date) u) c;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select p_outlet, ingredient_id, -sum(qty), 'waste', 'waste_records', v_id, p_date from waste_record_lines where waste_id = v_id group by ingredient_id;
  select coalesce(sum(amount_vnd), 0) into v_total from waste_record_lines where waste_id = v_id;
  update waste_records set total_vnd = v_total where id = v_id;
  return jsonb_build_object('id', v_id, 'total_vnd', v_total, 'lines', (select count(*) from waste_record_lines where waste_id = v_id));
end $fn$;
revoke all on function public._post_day_end_damage(uuid, date, uuid, jsonb) from public, anon, authenticated;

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

  -- Chai hủy: đã nấu, không bán được, nên trừ nguyên liệu, syrup và bao bì chai theo công thức đang dùng
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select v_outlet, n.ingredient_id, -sum(n.qty), 'waste', 'day_ends', v_id, v_date
    from day_end_lines l, lateral public._parts_stock_need(l.product_id, public.current_recipe(l.product_id, v_date), 'chai', null, l.waste_qty) n
   where l.day_end_id = v_id and l.waste_qty > 0
   group by n.ingredient_id having sum(n.qty) > 0;

  -- Hàng hỏng (0074): vật tư, nguyên liệu bỏ đi; phiếu hủy gắn với bản cuối ngày
  v_dmg := public._post_day_end_damage(v_outlet, v_date, v_id, coalesce(p->'damage', '[]'::jsonb));
  return jsonb_build_object('id', v_id, 'left_total', v_left, 'waste_total', v_waste, 'expected_cash_vnd', v_ecash, 'expected_transfer_vnd', v_etr,
                            'cash_open_vnd', v_open, 'damage', v_dmg);
end $fn$;

create or replace function public.fn_reverse_day_end(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v day_ends; w uuid;
begin
  select * into v from day_ends where id = p_id for update;
  if not found or auth.uid() is null or not public.can_access_outlet(v.outlet_id) then
    raise exception 'Không tìm thấy bản ghi cuối ngày' using errcode = '42501';
  end if;
  if v.business_date <> public.vn_today() and not public.can_manage_outlet(v.outlet_id) then
    raise exception 'Nhân viên chỉ sửa được bản ghi cuối ngày của hôm nay. Ngày khác thì nhờ chủ cơ sở.' using errcode = '42501';
  end if;
  if v.status <> 'active' then raise exception 'Bản ghi này đã hoàn tác rồi' using errcode = 'P0001'; end if;
  update day_ends set status = 'reversed', reversed_by = auth.uid(), reversed_at = now() where id = p_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select outlet_id, ingredient_id, -qty_delta, 'reversal', 'day_ends', p_id, business_date
    from stock_movements where ref_table = 'day_ends' and ref_id = p_id and reason = 'waste';
  -- Hàng hỏng ghi kèm (0074): hoàn tác cùng
  for w in select id from waste_records where day_end_id = p_id and status = 'active' for update loop
    update waste_records set status = 'reversed', reversal_reason = 'Hoàn tác ghi cuối ngày', reversed_by = auth.uid(), reversed_at = now() where id = w;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    select outlet_id, ingredient_id, -qty_delta, 'reversal', 'waste_records', w, business_date
      from stock_movements where ref_table = 'waste_records' and ref_id = w and reason = 'waste';
  end loop;
  return jsonb_build_object('id', p_id, 'reversed', true);
end $$;
