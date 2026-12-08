-- 0099 · Ghi cuối ngày ở chi nhánh dùng bếp: cân nguyên liệu đã nấu và đối chiếu (thiết kế CN09, CN11)
-- Nguồn: biên bản 08/12/2026 mục 7, 11 (Tùng và Hà): cuối ngày chi nhánh cân nguyên liệu còn lại; lệch dưới 5% cho qua, hơn thì cảnh báo
--   và ghi lý do; lệch khi cân cuối ngày thì chi nhánh chịu, ghi vào Hao hụt chênh lệch, không gộp vào Hủy.
--   Tùng 08/12 14:57: bắt buộc cân đồ đã nấu, không điền sẵn số. Tùng 08/12 17:08: mức gam tối thiểu của ngưỡng lệch tạm 3 g, hỏi lại Hà sau.
-- Cách tính: lẽ ra còn = số trên sổ − phần đã nằm trong chai tồn (chai tồn chưa bán nên sổ chưa trừ, nhưng nguyên liệu đã ra khỏi hộp).
--   Lệch = cân được − lẽ ra còn. Vượt mức khi |lệch| > max(5% lượng đã dùng trong ngày, 3 g); khi đó phải có lý do.
--   Lệch khác 0 thì sổ kho được chỉnh về đúng số cân (count_adjust, gắn với bản ghi cuối ngày), hoàn tác bản ghi thì chỉnh ngược lại.
-- Chỉ bắt cân những mặt hàng đã nấu chi nhánh đã từng nhận qua phiếu giao và đang có số trên sổ hoặc có phát sinh trong ngày.
--   Bếp chưa giao lần nào thì bước này không xuất hiện. Sữa lẻ và phiếu trả về bếp chưa làm ở migration này.

alter table public.org_kitchen_settings add column if not exists diff_pct numeric not null default 5 check (diff_pct >= 0);
alter table public.org_kitchen_settings add column if not exists diff_min_g numeric not null default 3 check (diff_min_g >= 0);

create table if not exists public.day_end_weighs (
  id uuid primary key default gen_random_uuid(),
  day_end_id uuid not null references public.day_ends(id),
  ingredient_id uuid not null references public.ingredients(id),
  gross_qty numeric not null check (gross_qty >= 0),
  tare_qty numeric not null default 0 check (tare_qty >= 0),
  net_qty numeric not null check (net_qty >= 0),
  expected_qty numeric not null,
  diff_qty numeric not null,
  used_qty numeric not null default 0,
  limit_qty numeric not null default 0,
  over boolean not null default false,
  reason text,
  note text,
  unique (day_end_id, ingredient_id)
);
alter table public.day_end_weighs enable row level security;
create policy day_end_weighs_read on public.day_end_weighs for select to authenticated
  using (exists (select 1 from public.day_ends d where d.id = day_end_id and public.can_access_outlet(d.outlet_id)));

-- Các mặt hàng đã nấu phải cân ở một chi nhánh trong một ngày
create or replace function public._weigh_items(p_outlet uuid, p_date date) returns table (ingredient_id uuid, name text, unit text, sort_order int)
language sql stable security definer set search_path = public as $$
  select c.id, raw.name, c.unit, c.sort_order
    from outlets o join ingredients c on c.org_id = o.org_id and c.cooked_of is not null and c.status = 'active'
    join ingredients raw on raw.id = c.cooked_of
   where o.id = p_outlet and o.sells_cooked
     and exists (select 1 from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id and m.reason = 'transfer_in')
     and (coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id), 0) <> 0
          or exists (select 1 from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id and m.business_date = p_date))
$$;
revoke all on function public._weigh_items(uuid, date) from public, anon, authenticated;

-- Tính đối chiếu cho từng mặt hàng đã cân. p_pending_waste = true khi chai hủy trong p_lines chưa được trừ kho (lúc xem trước).
create or replace function public._weigh_calc(p_outlet uuid, p_date date, p_lines jsonb, p_weighs jsonb, p_pending_waste boolean)
returns table (ingredient_id uuid, name text, unit text, net_qty numeric, expected_qty numeric, diff_qty numeric, used_qty numeric, limit_qty numeric, over boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_pct numeric; v_min numeric;
begin
  select coalesce(max(s.diff_pct), 5), coalesce(max(s.diff_min_g), 3) into v_pct, v_min
    from org_kitchen_settings s where s.org_id = (select org_id from outlets where id = p_outlet);
  return query
  with w as (
    select (x->>'ingredient_id')::uuid as ing, greatest(coalesce((x->>'gross')::numeric, 0) - coalesce((x->>'tare')::numeric, 0), 0) as net
      from jsonb_array_elements(p_weighs) x
  ), need as (
    -- nguyên liệu nằm trong chai tồn (và trong chai hủy khi chưa trừ kho), quy về mặt hàng thật sự bị trừ ở chi nhánh này
    select c.id as ing,
           sum(case when k.kind = 'left' then n.qty else 0 end) as in_left,
           sum(case when k.kind = 'waste' then n.qty else 0 end) as in_waste
      from jsonb_array_elements(p_lines) l
      cross join lateral (values ('left', coalesce((l->>'left_qty')::int, 0)), ('waste', coalesce((l->>'waste_qty')::int, 0))) k(kind, q)
      cross join lateral public._parts_stock_need((l->>'product_id')::uuid, public.current_recipe((l->>'product_id')::uuid, p_date), 'chai', null, k.q) n
      join ingredients raw on raw.id = n.ingredient_id and raw.cooked_at_kitchen
      join ingredients c on c.cooked_of = raw.id
     where k.q > 0
     group by c.id
  )
  select it.ingredient_id, it.name, it.unit, w.net,
         bk.q - coalesce(need.in_left, 0) - case when p_pending_waste then coalesce(need.in_waste, 0) else 0 end,
         w.net - (bk.q - coalesce(need.in_left, 0) - case when p_pending_waste then coalesce(need.in_waste, 0) else 0 end),
         us.q, greatest(us.q * v_pct / 100, v_min),
         abs(w.net - (bk.q - coalesce(need.in_left, 0) - case when p_pending_waste then coalesce(need.in_waste, 0) else 0 end)) > greatest(us.q * v_pct / 100, v_min)
    from public._weigh_items(p_outlet, p_date) it
    join w on w.ing = it.ingredient_id
    left join need on need.ing = it.ingredient_id
    cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = it.ingredient_id) bk
    cross join lateral (select coalesce(sum(-m.qty_delta), 0) as q from stock_movements m
                         where m.outlet_id = p_outlet and m.ingredient_id = it.ingredient_id and m.business_date = p_date and m.reason = 'sale_packaging') us
   order by it.sort_order, it.name;
end $$;
revoke all on function public._weigh_calc(uuid, date, jsonb, jsonb, boolean) from public, anon, authenticated;

-- Màn Ghi cuối ngày hỏi: hôm nay phải cân những gì (không trả số trên sổ: cân xong mới được xem)
create or replace function public.fn_day_end_weigh_items(p_outlet uuid, p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', i.ingredient_id, 'name', i.name, 'unit', i.unit) order by i.sort_order, i.name)
    from public._weigh_items(p_outlet, coalesce(p_date, public.vn_today())) i), '[]'::jsonb);
end $$;

-- Xem trước đối chiếu sau khi đã nhập đủ số cân. p: outlet_id, business_date, lines [{product_id, left_qty, waste_qty}], weighs [{ingredient_id, gross, tare}]
create or replace function public.fn_day_end_weigh_check(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if exists (select 1 from public._weigh_items(v_outlet, v_date) i
              where not exists (select 1 from jsonb_array_elements(coalesce(p->'weighs', '[]'::jsonb)) x where (x->>'ingredient_id')::uuid = i.ingredient_id)) then
    raise exception 'Còn nguyên liệu đã nấu chưa cân. Cân đủ rồi mới xem được đối chiếu.';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(c)) from public._weigh_calc(v_outlet, v_date, coalesce(p->'lines', '[]'::jsonb), coalesce(p->'weighs', '[]'::jsonb), true) c), '[]'::jsonb);
end $$;

-- Lưu số cân trong lúc ghi cuối ngày: gọi từ fn_post_day_end sau khi chai hủy và hàng hỏng đã trừ kho
create or replace function public._post_day_end_weighs(p_outlet uuid, p_date date, p_day_end uuid, p_lines jsonb, p_weighs jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c record; x jsonb; v_over int := 0; v_names text := '';
begin
  if not exists (select 1 from public._weigh_items(p_outlet, p_date)) then return; end if;
  if exists (select 1 from public._weigh_items(p_outlet, p_date) i
              where not exists (select 1 from jsonb_array_elements(p_weighs) x2 where (x2->>'ingredient_id')::uuid = i.ingredient_id)) then
    raise exception 'Chưa cân đủ nguyên liệu đã nấu. Quay lại bước Cân nguyên liệu, cân hết các dòng rồi lưu lại.' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_weighs) x3 where coalesce((x3->>'gross')::numeric, 0) < 0 or coalesce((x3->>'tare')::numeric, 0) < 0) then
    raise exception 'Số cân không được âm' using errcode = 'P0001';
  end if;
  for c in select * from public._weigh_calc(p_outlet, p_date, p_lines, p_weighs, false) loop
    select e into x from jsonb_array_elements(p_weighs) e where (e->>'ingredient_id')::uuid = c.ingredient_id limit 1;
    if c.over and nullif(btrim(coalesce(x->>'reason', '')), '') is null then
      raise exception '% lệch % g, vượt mức cho phép. Quay lại bước Đối chiếu và chọn lý do cho dòng này.', c.name, round(c.diff_qty) using errcode = 'P0001';
    end if;
    insert into day_end_weighs (day_end_id, ingredient_id, gross_qty, tare_qty, net_qty, expected_qty, diff_qty, used_qty, limit_qty, over, reason, note)
    values (p_day_end, c.ingredient_id, coalesce((x->>'gross')::numeric, 0), coalesce((x->>'tare')::numeric, 0), c.net_qty, c.expected_qty, c.diff_qty, c.used_qty, c.limit_qty, c.over,
            left(nullif(btrim(coalesce(x->>'reason', '')), ''), 120), left(nullif(btrim(coalesce(x->>'note', '')), ''), 200));
    if c.diff_qty <> 0 then
      insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
      values (p_outlet, c.ingredient_id, c.diff_qty, 'count_adjust', 'day_ends', p_day_end, p_date);
    end if;
    if c.over then
      v_over := v_over + 1;
      v_names := v_names || case when v_names = '' then '' else ', ' end || c.name || case when c.diff_qty < 0 then ' thiếu ' else ' thừa ' end || round(abs(c.diff_qty)) || ' g';
    end if;
  end loop;
  if v_over > 0 then
    perform public._notify(p_outlet, 'info', 'warn', 'Nguyên liệu lệch vượt mức ngày ' || to_char(p_date, 'DD/MM'), left(v_names, 300), '/bao-cao-ngay', 'weigh-over-' || p_day_end, 'managers');
  end if;
end $$;
revoke all on function public._post_day_end_weighs(uuid, date, uuid, jsonb, jsonb) from public, anon, authenticated;

revoke all on function public.fn_day_end_weigh_items(uuid, date), public.fn_day_end_weigh_check(jsonb) from public, anon;
grant execute on function public.fn_day_end_weigh_items(uuid, date), public.fn_day_end_weigh_check(jsonb) to authenticated;

-- Hoàn tác bản ghi cuối ngày: đảo cả phần chỉnh sổ theo số cân (phần còn lại như 0091)
create or replace function public.fn_reverse_day_end(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v day_ends; w uuid; g uuid;
begin
  select * into v from day_ends where id = p_id for update;
  if not found or auth.uid() is null or not public.can_access_outlet(v.outlet_id) then
    raise exception 'Không tìm thấy bản ghi cuối ngày' using errcode = '42501';
  end if;
  if v.status <> 'active' then raise exception 'Bản ghi này đã hoàn tác rồi' using errcode = 'P0001'; end if;
  -- 0091: báo cáo cuối ngày chỉ sinh một lần. Nhân viên sửa, hoàn tác được khi chủ đã cho sửa; mỗi lần cho sửa dùng một lần.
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
  -- Hàng hỏng ghi kèm (0074): hoàn tác cùng
  for w in select id from waste_records where day_end_id = p_id and status = 'active' for update loop
    update waste_records set status = 'reversed', reversal_reason = 'Hoàn tác ghi cuối ngày', reversed_by = auth.uid(), reversed_at = now() where id = w;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    select outlet_id, ingredient_id, -qty_delta, 'reversal', 'waste_records', w, business_date
      from stock_movements where ref_table = 'waste_records' and ref_id = w and reason = 'waste';
  end loop;
  return jsonb_build_object('id', p_id, 'reversed', true);
end $$;

-- Ghi cuối ngày: thêm bước lưu số cân (phần còn lại như 0097)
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
  -- Cân nguyên liệu đã nấu và đối chiếu (0099): chỉ ở chi nhánh dùng bếp, sau khi chai hủy và hàng hỏng đã trừ kho
  perform public._post_day_end_weighs(v_outlet, v_date, v_id, coalesce(p->'lines', '[]'::jsonb), coalesce(p->'weighs', '[]'::jsonb));
  return jsonb_build_object('id', v_id, 'left_total', v_left, 'waste_total', v_waste, 'expected_cash_vnd', v_ecash, 'expected_transfer_vnd', v_etr,
                            'cash_open_vnd', v_open, 'damage', v_dmg);
end $fn$;
