-- 0096 · Mẻ nấu ở bếp và mặt hàng "đã nấu" (đợt 1 của Bếp chính; thiết kế BC04)
-- Nguồn: biên bản 08/12/2026 mục 1, 3, 10, 12 (Tùng và Hà): các loại hạt nấu ở bếp; tỷ lệ gốc và đã nấu tạm 1:1, cập nhật sau
--   (số cân thật của từng mẻ được lưu để sau này có tỷ lệ thật); đồ đã nấu đi kèm ngày nấu; bếp không tính lãi lỗ khi nấu.
--   Tùng 08/12 18:19: mặt hàng đã nấu chỉ xuất hiện sau khi nhân viên bếp thao tác, không lập danh sách trước.
--   Tùng 08/12 16:41: đồ nấu hôm nay bán hết ngày kia (org_kitchen_settings.cooked_sell_days).
-- Mỗi nguyên liệu cần nấu có thêm một mặt hàng "đã nấu" nối với mặt hàng gốc (ingredients.cooked_of), tạo tự động ở mẻ nấu đầu tiên.
-- Ghi mẻ nấu: kho bếp trừ hàng gốc (batch_use), cộng hàng đã nấu (batch_in) kèm hạn bán. Hoàn tác thì ghi hai dòng đảo, không xóa.

alter table public.ingredients add column if not exists cooked_of uuid references public.ingredients(id);
create unique index if not exists ingredients_cooked_of on public.ingredients (cooked_of) where cooked_of is not null;

create table if not exists public.cook_batches (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  raw_ingredient_id uuid not null references public.ingredients(id),
  cooked_ingredient_id uuid not null references public.ingredients(id),
  raw_qty numeric not null check (raw_qty > 0),
  cooked_qty numeric not null check (cooked_qty > 0),
  cooked_on date not null,
  note text,
  status text not null default 'active' check (status in ('active', 'reversed')),
  reversed_by uuid references public.profiles(id),
  reversed_at timestamptz,
  reverse_reason text,
  client_id uuid unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists cook_batches_outlet on public.cook_batches (outlet_id, cooked_on desc);
alter table public.cook_batches enable row level security;
create policy cook_batches_read on public.cook_batches for select to authenticated using (public.can_access_outlet(outlet_id));

-- Mặt hàng đã nấu của một mặt hàng gốc; chưa có thì tạo. Cùng đơn vị, cùng thứ tự xếp với hàng gốc.
create or replace function public._cooked_item(p_raw uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; r ingredients;
begin
  select id into v_id from ingredients where cooked_of = p_raw;
  if v_id is not null then return v_id; end if;
  select * into r from ingredients where id = p_raw;
  insert into ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, sort_order, cooked_of)
  values (r.org_id, r.code || '_CHIN', r.name || ' (đã nấu)', 'made', r.unit, r.unit, 1, 'made', r.sort_order, r.id)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public._cooked_item(uuid) from public, anon, authenticated;

-- Ghi một mẻ nấu. p: outlet_id, ingredient_id (hàng gốc), raw_qty (cân trước), cooked_qty (cân sau), cooked_on, note, client_id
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
  if r.id is null or r.cooked_of is not null or r.grp <> 'main' or r.status <> 'active' then raise exception 'Chọn một nguyên liệu chính chưa nấu để ghi mẻ nấu'; end if;
  if v_rq is null or v_rq <= 0 then raise exception 'Cần số cân trước khi nấu, là số dương'; end if;
  if v_cq is null or v_cq <= 0 then raise exception 'Cần số cân sau khi nấu, là số dương'; end if;
  if v_on > public.vn_today() then raise exception 'Ngày nấu chưa tới'; end if;
  if v_on < public.vn_today() - 6 then raise exception 'Chỉ ghi mẻ nấu trong 7 ngày gần nhất'; end if;
  v_cooked := public._cooked_item(v_raw);
  select coalesce((select cooked_sell_days from org_kitchen_settings where org_id = o.org_id), 2) into v_keep;
  insert into cook_batches (outlet_id, raw_ingredient_id, cooked_ingredient_id, raw_qty, cooked_qty, cooked_on, note, client_id, created_by)
  values (v_outlet, v_raw, v_cooked, v_rq, v_cq, v_on, left(nullif(btrim(coalesce(p->>'note', '')), ''), 200), v_client, auth.uid()) returning id into v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (v_outlet, v_raw, -v_rq, 'batch_use', 'cook_batches', v_id, v_on, auth.uid());
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, expires_at, created_by)
  values (v_outlet, v_cooked, v_cq, 'batch_in', 'cook_batches', v_id, v_on, v_on + v_keep, auth.uid());
  return jsonb_build_object('id', v_id, 'cooked_ingredient_id', v_cooked, 'ratio', round(v_cq / v_rq, 3));
end $$;

-- Hoàn tác mẻ nấu ghi nhầm: ghi hai dòng đảo trong sổ kho, mẻ chuyển sang reversed. Phải có lý do.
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
  values (b.outlet_id, b.raw_ingredient_id, b.raw_qty, 'reversal', 'cook_batches', v_id, public.vn_today(), auth.uid()),
         (b.outlet_id, b.cooked_ingredient_id, -b.cooked_qty, 'reversal', 'cook_batches', v_id, public.vn_today(), auth.uid());
  update cook_batches set status = 'reversed', reversed_by = auth.uid(), reversed_at = now(), reverse_reason = left(v_why, 200) where id = v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- Màn Mẻ nấu: nguyên liệu chọn được (kèm tồn gốc, tồn đã nấu, tỷ lệ nấu thật của các mẻ còn hiệu lực) và các mẻ gần đây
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
        'ratio', (select round(sum(b.cooked_qty) / sum(b.raw_qty), 3) from cook_batches b where b.raw_ingredient_id = i.id and b.status = 'active'),
        'batch_count', (select count(*) from cook_batches b where b.raw_ingredient_id = i.id and b.status = 'active')) order by i.sort_order, i.name)
      from ingredients i left join ingredients c on c.cooked_of = i.id
      where i.org_id = v_org and i.grp = 'main' and i.cooked_of is null and i.status = 'active'), '[]'::jsonb),
    'batches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', i.name, 'unit', i.unit, 'raw_qty', b.raw_qty, 'cooked_qty', b.cooked_qty,
        'ratio', round(b.cooked_qty / b.raw_qty, 3), 'cooked_on', b.cooked_on, 'note', b.note, 'status', b.status, 'reverse_reason', b.reverse_reason,
        'by', public._person_label(b.created_by), 'at', b.created_at,
        'can_reverse', b.status = 'active' and (b.created_by = auth.uid() or public.can_manage_outlet(b.outlet_id))) order by b.cooked_on desc, b.created_at desc)
      from cook_batches b join ingredients i on i.id = b.raw_ingredient_id
      where b.outlet_id = p_outlet and b.cooked_on >= coalesce(p_since, public.vn_today() - 30)), '[]'::jsonb));
end $$;

revoke all on function public.fn_post_cook_batch(jsonb), public.fn_reverse_cook_batch(jsonb), public.fn_cook_batches(uuid, date) from public, anon;
grant execute on function public.fn_post_cook_batch(jsonb), public.fn_reverse_cook_batch(jsonb), public.fn_cook_batches(uuid, date) to authenticated;
