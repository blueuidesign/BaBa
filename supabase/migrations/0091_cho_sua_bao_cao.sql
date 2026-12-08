-- 0091 · Báo cáo cuối ngày chỉ sinh một lần; chủ cho sửa thì nhân viên mới ghi lại (thiết kế BK13, BK17, CN16)
-- Nguồn: Tùng 08/12/2026 14:57, 15:10, 15:30 (docs/Thong_tin_cung_cap.md):
--   · báo cáo gửi chủ chỉ sinh ra một lần, không cho sửa; muốn sửa thì chủ cấp quyền ở màn xem báo cáo;
--   · chủ chỉ cấp được trong 3 ngày kể từ ngày của báo cáo;
--   · ghi lại là ghi cuối ngày thêm một lần đủ các bước; chủ xem bản cuối, có dòng mở bản cũ.
-- Bản cũ không mất: vẫn là một dòng day_ends ở trạng thái reversed. Chủ cơ sở và admin tự sửa được như trước.

create table public.day_end_edit_grants (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  business_date date not null,
  reason text,
  client_id uuid unique,
  granted_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  used_at timestamptz,
  used_by uuid references public.profiles(id),
  used_day_end_id uuid references public.day_ends(id)
);
create index day_end_edit_grants_outlet_date on public.day_end_edit_grants (outlet_id, business_date);
alter table public.day_end_edit_grants enable row level security;
create policy day_end_edit_grants_read on public.day_end_edit_grants for select to authenticated using (public.can_access_outlet(outlet_id));

-- Chủ cho sửa báo cáo cuối ngày của một ngày: trong 3 ngày kể từ ngày đó, khi ngày đó đã có báo cáo
create or replace function public.fn_grant_day_end_edit(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_date date := nullif(p->>'business_date', '')::date;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_id uuid;
begin
  if auth.uid() is null or not public.can_manage_outlet(v_outlet) then
    raise exception 'Chỉ chủ cơ sở được cho sửa báo cáo cuối ngày' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from day_end_edit_grants where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_date is null or v_date > public.vn_today() then raise exception 'Ngày không hợp lệ' using errcode = 'P0001'; end if;
  if public.vn_today() - v_date > 3 then
    raise exception 'Chỉ cho sửa được trong 3 ngày kể từ ngày của báo cáo. Báo cáo ngày % đã quá hạn; chủ cơ sở tự sửa ở Ghi cuối ngày.', to_char(v_date, 'DD/MM') using errcode = 'P0001';
  end if;
  if not exists (select 1 from day_ends where outlet_id = v_outlet and business_date = v_date and status = 'active') then
    raise exception 'Ngày % chưa có báo cáo cuối ngày để sửa', to_char(v_date, 'DD/MM') using errcode = 'P0001';
  end if;
  if exists (select 1 from day_end_edit_grants where outlet_id = v_outlet and business_date = v_date and used_at is null) then
    raise exception 'Ngày % đã được cho sửa, nhân viên chưa ghi lại', to_char(v_date, 'DD/MM') using errcode = 'P0001';
  end if;
  insert into day_end_edit_grants (outlet_id, business_date, reason, client_id)
  values (v_outlet, v_date, nullif(btrim(coalesce(p->>'reason', '')), ''), v_client) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.fn_grant_day_end_edit(jsonb) from public, anon;
grant execute on function public.fn_grant_day_end_edit(jsonb) to authenticated;

-- Hoàn tác bản ghi cuối ngày: như 0074, thêm điều kiện nhân viên phải được chủ cho sửa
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

-- Ghi cuối ngày: như 0090, thêm trường hợp nhân viên ghi lại sau khi được cho sửa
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
