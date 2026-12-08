-- 0102 · Mẻ nấu: trạng thái đang nấu, và chỉ liệt kê nguyên liệu do bếp nấu (sửa theo thiết kế BC04 sau khi xem màn thật)
-- Nguồn: thiết kế BC04 (Tùng 08/12 14:57 góp ý: mẻ nấu có đánh dấu từng mẻ xong chưa): cân hạt gốc trước khi nấu, cân lại sau khi nấu,
--   lưu nhiều lần được; phải có số cân sau mới đánh dấu xong. Tùng 08/12 16:41: thanh long đỏ không qua bếp.
-- Thay đổi so với 0096:
--   · ghi mẻ chỉ với số cân trước thì mẻ ở trạng thái đang nấu (cooked_qty rỗng): kho gốc trừ ngay; khi ghi số cân sau thì kho cộng hàng đã nấu;
--   · màn Mẻ nấu chỉ liệt kê nguyên liệu có cooked_at_kitchen (0097), không còn hiện đá, thanh long đỏ và các nguyên liệu khác.

alter table public.cook_batches alter column cooked_qty drop not null;
alter table public.cook_batches add column if not exists finished_by uuid references public.profiles(id);
alter table public.cook_batches add column if not exists finished_at timestamptz;
update public.cook_batches set finished_by = created_by, finished_at = created_at where cooked_qty is not null and finished_at is null;

create or replace function public.fn_post_cook_batch(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid; v_raw uuid := (p->>'ingredient_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_rq numeric := (p->>'raw_qty')::numeric; v_cq numeric := (p->>'cooked_qty')::numeric;
  v_on date := coalesce(nullif(p->>'cooked_on', '')::date, public.vn_today());
  o outlets; r ingredients; v_cooked uuid; v_id uuid; v_keep int;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from cook_batches where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  select * into o from outlets where id = v_outlet;
  if o.model <> 'KITCHEN' then raise exception 'Mẻ nấu chỉ ghi ở bếp chính. Chọn cơ sở bếp rồi ghi lại.'; end if;
  select * into r from ingredients where id = v_raw and org_id = o.org_id;
  if r.id is null or r.cooked_of is not null or not r.cooked_at_kitchen or r.status <> 'active' then raise exception 'Nguyên liệu này không nằm trong danh sách bếp nấu. Chọn một nguyên liệu trong danh sách ở màn Mẻ nấu.'; end if;
  if v_rq is null or v_rq <= 0 then raise exception 'Cần số cân trước khi nấu, là số dương'; end if;
  -- Chưa có số cân sau thì mẻ ở trạng thái đang nấu: kho gốc trừ ngay, hàng đã nấu cộng khi ghi số cân sau (fn_finish_cook_batch)
  if v_cq is not null and v_cq <= 0 then raise exception 'Số cân sau khi nấu phải là số dương'; end if;
  if v_on > public.vn_today() then raise exception 'Ngày nấu chưa tới'; end if;
  if v_on < public.vn_today() - 6 then raise exception 'Chỉ ghi mẻ nấu trong 7 ngày gần nhất'; end if;
  v_cooked := public._cooked_item(v_raw);
  select coalesce((select cooked_sell_days from org_kitchen_settings where org_id = o.org_id), 2) into v_keep;
  insert into cook_batches (outlet_id, raw_ingredient_id, cooked_ingredient_id, raw_qty, cooked_qty, cooked_on, note, client_id, created_by)
  values (v_outlet, v_raw, v_cooked, v_rq, v_cq, v_on, left(nullif(btrim(coalesce(p->>'note', '')), ''), 200), v_client, auth.uid()) returning id into v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (v_outlet, v_raw, -v_rq, 'batch_use', 'cook_batches', v_id, v_on, auth.uid());
  if v_cq is not null then
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, expires_at, created_by)
    values (v_outlet, v_cooked, v_cq, 'batch_in', 'cook_batches', v_id, v_on, v_on + v_keep, auth.uid());
  end if;
  return jsonb_build_object('id', v_id, 'cooked_ingredient_id', v_cooked, 'cooking', v_cq is null, 'ratio', round(v_cq / v_rq, 3));
end $$;

create or replace function public.fn_reverse_cook_batch(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p->>'batch_id')::uuid; v_why text := btrim(coalesce(p->>'reason', '')); b cook_batches;
begin
  select * into b from cook_batches where id = v_id for update;
  if b.id is null or auth.uid() is null or not (b.created_by = auth.uid() or public.can_manage_outlet(b.outlet_id)) then
    raise exception 'Chỉ người ghi mẻ nấu hoặc chủ cơ sở mới hoàn tác được' using errcode = '42501';
  end if;
  if b.status <> 'active' then raise exception 'Mẻ nấu này đã hoàn tác rồi'; end if;
  if v_why = '' then raise exception 'Cần ghi lý do hoàn tác'; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (b.outlet_id, b.raw_ingredient_id, b.raw_qty, 'reversal', 'cook_batches', v_id, public.vn_today(), auth.uid());
  if b.cooked_qty is not null then
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
    values (b.outlet_id, b.cooked_ingredient_id, -b.cooked_qty, 'reversal', 'cook_batches', v_id, public.vn_today(), auth.uid());
  end if;
  update cook_batches set status = 'reversed', reversed_by = auth.uid(), reversed_at = now(), reverse_reason = left(v_why, 200) where id = v_id;
  return jsonb_build_object('id', v_id);
end $$;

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
        'by', public._person_label(b.created_by), 'at', b.created_at,
        'can_reverse', b.status = 'active' and (b.created_by = auth.uid() or public.can_manage_outlet(b.outlet_id))) order by (b.status = 'active' and b.cooked_qty is null) desc, b.cooked_on desc, b.created_at desc)
      from cook_batches b join ingredients i on i.id = b.raw_ingredient_id
      where b.outlet_id = p_outlet and b.cooked_on >= coalesce(p_since, public.vn_today() - 30)), '[]'::jsonb));
end $$;

-- Ghi số cân sau cho mẻ đang nấu: kho bếp cộng hàng đã nấu kèm hạn bán theo ngày nấu. p: batch_id, cooked_qty
create or replace function public.fn_finish_cook_batch(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p->>'batch_id')::uuid; v_cq numeric := (p->>'cooked_qty')::numeric; b cook_batches; v_keep int;
begin
  select * into b from cook_batches where id = v_id for update;
  if b.id is null or auth.uid() is null or not public.can_access_outlet(b.outlet_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if b.status <> 'active' then raise exception 'Mẻ nấu này đã hoàn tác rồi'; end if;
  if b.cooked_qty is not null then raise exception 'Mẻ nấu này đã có số cân sau. Ghi nhầm thì hoàn tác mẻ rồi ghi lại.'; end if;
  if v_cq is null or v_cq <= 0 then raise exception 'Cần số cân sau khi nấu, là số dương'; end if;
  select coalesce((select cooked_sell_days from org_kitchen_settings where org_id = (select org_id from outlets where id = b.outlet_id)), 2) into v_keep;
  update cook_batches set cooked_qty = v_cq, finished_by = auth.uid(), finished_at = now() where id = v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, expires_at, created_by)
  values (b.outlet_id, b.cooked_ingredient_id, v_cq, 'batch_in', 'cook_batches', v_id, b.cooked_on, b.cooked_on + v_keep, auth.uid());
  return jsonb_build_object('id', v_id, 'ratio', round(v_cq / b.raw_qty, 3));
end $$;
revoke all on function public.fn_finish_cook_batch(jsonb) from public, anon;
grant execute on function public.fn_finish_cook_batch(jsonb) to authenticated;
