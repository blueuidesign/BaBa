-- 0143 · Chế biến 4 bước: Ngâm · Nấu · Rang, tách · Rà soát (Tùng 10/12/2026 15:06–15:22; thiết kế CB01–CB06, VB05–VB08)
-- Nguồn (docs/Thong_tin_cung_cap.md): Hà 10/12 11:13 (bí đỏ khô và nấu; bắp khô, bắp nấu, bắp tách hạt; đậu phộng, mè, gạo lứt khô và đã rang),
--   Tùng 13:57 (loại cần ngâm; đậu phộng, mè, gạo lứt cần rang, gạo lứt ngâm rồi rang), 14:46 (bắp luộc là sơ chế), 15:18 (mỗi món có nút xác nhận;
--   nấu, rang, tách mang hết hàng sơ chế đi làm, chỉ nhập số cân sau; quay lại bước nào cũng được; chốt rồi vẫn sửa được khi chưa giao đi).
-- 1. Mỗi loại có bước cuối (ingredients.prep_final): nau (Nấu), rang (Rang), tach (Tách hạt). Bắp luộc trước (needs_boil) rồi tách hạt.
--    Hàng sơ chế (đã ngâm, đã luộc) vẫn là mặt hàng soaked_of; bắp luộc tên "(đã luộc)". Mẻ luộc ghi ở bảng soak_batches, method = 'luoc'.
-- 2. Mẻ ngâm, mẻ luộc gắn kế hoạch đang chạy (soak_batches.plan_id), như mẻ nấu (0103).
-- 3. Chốt lần chế biến (prep_events, chỉ thêm dòng): đã chốt thì không ghi, không hoàn tác mẻ ngâm, luộc, nấu của kế hoạch đó.
--    Mở lại để sửa được khi kế hoạch chưa có phiếu giao nào còn hiệu lực ("miễn là đơn chưa giao đi"; phiếu giao lập là kho bếp đã trừ).
-- 4. Sửa một mẻ ở màn Chế biến (fn_prep_redo): hoàn tác mẻ cũ kèm lý do rồi ghi mẻ mới, trong một lần.
-- 5. fn_prep: dữ liệu màn Chế biến và Rà soát theo kế hoạch đang chạy.

-- 1. Cột mới
alter table public.ingredients add column if not exists prep_final text not null default 'nau';
do $$ begin
  alter table public.ingredients add constraint ingredients_prep_final_check check (prep_final in ('nau', 'rang', 'tach'));
exception when duplicate_object then null; end $$;
alter table public.ingredients add column if not exists needs_boil boolean not null default false;
update public.ingredients set prep_final = 'rang'
 where code in ('me', 'dau_phong', 'gao_lut') and cooked_of is null and soaked_of is null and frozen_of is null;
update public.ingredients set prep_final = 'tach', needs_boil = true
 where code = 'bap' and cooked_of is null and soaked_of is null and frozen_of is null;

alter table public.soak_batches add column if not exists plan_id uuid references public.delivery_plans(id);
alter table public.soak_batches add column if not exists method text not null default 'ngam';
do $$ begin
  alter table public.soak_batches add constraint soak_batches_method_check check (method in ('ngam', 'luoc'));
exception when duplicate_object then null; end $$;

-- Mặt hàng sơ chế: bắp thì "(đã luộc)", loại khác "(đã ngâm)"
create or replace function public._soaked_item(p_raw uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; r ingredients;
begin
  select id into v_id from ingredients where soaked_of = p_raw;
  if v_id is not null then return v_id; end if;
  select * into r from ingredients where id = p_raw;
  insert into ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, sort_order, soaked_of)
  values (r.org_id, r.code || case when r.needs_boil then '_LUOC' else '_NGAM' end,
          r.name || case when r.needs_boil then ' (đã luộc)' else ' (đã ngâm)' end, 'made', r.unit, r.unit, 1, 'made', r.sort_order, r.id)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public._soaked_item(uuid) from public, anon, authenticated;

-- 3. Chốt lần chế biến
create table if not exists public.prep_events (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.delivery_plans(id),
  kind text not null check (kind in ('closed', 'reopened')),
  reason text,
  created_by uuid not null references public.profiles(id),
  -- clock_timestamp: chốt rồi mở lại trong cùng một giao dịch vẫn xếp đúng thứ tự
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists prep_events_plan on public.prep_events (plan_id, created_at desc);
alter table public.prep_events enable row level security;
create policy prep_events_read on public.prep_events for select to authenticated
  using (exists (select 1 from public.delivery_plans p where p.id = plan_id and public.can_access_outlet(p.kitchen_id)));

create or replace function public._prep_closed(p_plan uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select e.kind = 'closed' from prep_events e where e.plan_id = p_plan order by e.created_at desc, e.id desc limit 1), false)
$$;
revoke all on function public._prep_closed(uuid) from public, anon, authenticated;

-- 2. Mẻ ngâm, luộc tự gắn kế hoạch đang chạy có loại đó (như mẻ nấu ở 0103)
create or replace function public.trg_soak_batch_plan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.plan_id is null then
    select p.id into new.plan_id from delivery_plans p join delivery_plan_cook c on c.plan_id = p.id
     where p.kitchen_id = new.outlet_id and p.status = 'active' and c.raw_ingredient_id = new.raw_ingredient_id
     order by p.created_at desc limit 1;
  end if;
  return new;
end $$;
drop trigger if exists soak_batch_plan on public.soak_batches;
create trigger soak_batch_plan before insert on public.soak_batches for each row execute function public.trg_soak_batch_plan();

-- Đã chốt thì không ghi thêm, không hoàn tác mẻ của kế hoạch đó (tên trigger xếp sau *_plan để chạy sau khi đã gắn kế hoạch)
create or replace function public.trg_prep_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.plan_id is not null and (tg_op = 'INSERT' or (old.status = 'active' and new.status = 'reversed')) and public._prep_closed(new.plan_id) then
    raise exception 'Lần chế biến của kế hoạch này đã chốt. Mở màn Chế biến, bấm "Sửa lần chế biến này" rồi sửa.';
  end if;
  return new;
end $$;
drop trigger if exists soak_batch_prep_guard on public.soak_batches;
create trigger soak_batch_prep_guard before insert or update on public.soak_batches for each row execute function public.trg_prep_guard();
drop trigger if exists cook_batch_prep_guard on public.cook_batches;
create trigger cook_batch_prep_guard before insert or update on public.cook_batches for each row execute function public.trg_prep_guard();

-- 1. Mẻ ngâm nhận cả mẻ luộc (bắp). Phần còn lại như 0136.
create or replace function public.fn_post_soak_batch(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid; v_raw uuid := (p->>'ingredient_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_rq numeric := (p->>'raw_qty')::numeric; v_sq numeric := (p->>'soaked_qty')::numeric;
  v_on date := coalesce(nullif(p->>'soaked_on', '')::date, public.vn_today());
  o outlets; r ingredients; v_soaked uuid; v_id uuid;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from soak_batches where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  select * into o from outlets where id = v_outlet;
  if o.model <> 'KITCHEN' then raise exception 'Mẻ ngâm chỉ ghi ở bếp chính. Chọn cơ sở bếp rồi ghi lại.'; end if;
  select * into r from ingredients where id = v_raw and org_id = o.org_id;
  if r.id is null or not (r.needs_soak or r.needs_boil) or r.status <> 'active' then raise exception 'Loại này không nằm trong danh sách cần ngâm. Admin đặt loại cần ngâm ở Thiết lập.'; end if;
  if v_rq is null or v_rq <= 0 then raise exception 'Cần số cân lấy ra, là số dương'; end if;
  if v_sq is not null and v_sq <= 0 then raise exception 'Số cân sau phải là số dương'; end if;
  if v_on > public.vn_today() then raise exception 'Ngày ngâm chưa tới'; end if;
  if v_on < public.vn_today() - 6 then raise exception 'Chỉ ghi mẻ ngâm trong 7 ngày gần nhất'; end if;
  v_soaked := public._soaked_item(v_raw);
  insert into soak_batches (outlet_id, raw_ingredient_id, soaked_ingredient_id, raw_qty, soaked_qty, soaked_on, note, client_id, created_by, finished_by, finished_at, method)
  values (v_outlet, v_raw, v_soaked, v_rq, v_sq, v_on, left(nullif(btrim(coalesce(p->>'note', '')), ''), 200), v_client, auth.uid(),
          case when v_sq is not null then auth.uid() end, case when v_sq is not null then now() end,
          case when r.needs_boil then 'luoc' else 'ngam' end) returning id into v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (v_outlet, v_raw, -v_rq, 'batch_use', 'soak_batches', v_id, v_on, auth.uid());
  if v_sq is not null then
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
    values (v_outlet, v_soaked, v_sq, 'batch_in', 'soak_batches', v_id, v_on, auth.uid());
  end if;
  return jsonb_build_object('id', v_id, 'soaked_ingredient_id', v_soaked, 'soaking', v_sq is null);
end $$;
revoke all on function public.fn_post_soak_batch(jsonb) from public, anon;
grant execute on function public.fn_post_soak_batch(jsonb) to authenticated;

-- Mẻ nấu (bước cuối: nấu, rang, tách hạt) lấy từ hàng sơ chế với loại cần ngâm hoặc cần luộc
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_post_cook_batch(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, 'v_src := case when r.needs_soak then public._soaked_item(v_raw) end;',
                          'v_src := case when r.needs_soak or r.needs_boil then public._soaked_item(v_raw) end;');
  if v_new = v_def then raise exception 'không vá được fn_post_cook_batch'; end if;
  execute v_new;
end $$;

-- 3. Chốt, mở lại lần chế biến
create or replace function public.fn_prep_close(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl delivery_plans;
begin
  select * into pl from delivery_plans where id = (p->>'plan_id')::uuid;
  if pl.id is null or auth.uid() is null or not public.can_access_outlet(pl.kitchen_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if pl.status <> 'active' then raise exception 'Kế hoạch này đã được thay hoặc đã xóa. Mở lại màn Chế biến.'; end if;
  if public._prep_closed(pl.id) then return jsonb_build_object('plan_id', pl.id, 'already', true); end if;
  insert into prep_events (plan_id, kind, created_by) values (pl.id, 'closed', auth.uid());
  return jsonb_build_object('plan_id', pl.id);
end $$;
revoke all on function public.fn_prep_close(jsonb) from public, anon;
grant execute on function public.fn_prep_close(jsonb) to authenticated;

create or replace function public.fn_prep_reopen(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl delivery_plans; v_code text;
begin
  select * into pl from delivery_plans where id = (p->>'plan_id')::uuid;
  if pl.id is null or auth.uid() is null or not public.can_access_outlet(pl.kitchen_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if pl.status <> 'active' then raise exception 'Kế hoạch này đã được thay hoặc đã xóa. Mở lại màn Chế biến.'; end if;
  if not public._prep_closed(pl.id) then return jsonb_build_object('plan_id', pl.id, 'already', true); end if;
  select string_agg(t.code, ', ' order by t.code) into v_code from stock_transfers t where t.plan_id = pl.id and public._transfer_state(t.id) <> 'cancelled';
  if v_code is not null then
    raise exception 'Đã lập phiếu giao % cho kế hoạch này nên không sửa được lần chế biến. Phiếu chưa nhận thì hủy ở màn Giao hàng rồi sửa.', v_code;
  end if;
  insert into prep_events (plan_id, kind, reason, created_by)
  values (pl.id, 'reopened', left(coalesce(nullif(btrim(coalesce(p->>'reason', '')), ''), 'Sửa lần chế biến'), 200), auth.uid());
  return jsonb_build_object('plan_id', pl.id);
end $$;
revoke all on function public.fn_prep_reopen(jsonb) from public, anon;
grant execute on function public.fn_prep_reopen(jsonb) to authenticated;

-- 4. Sửa một mẻ: hoàn tác mẻ cũ (lý do "Sửa ở màn Chế biến") rồi ghi mẻ mới cùng loại, cùng ngày nếu còn trong 7 ngày.
--    p: kind soak|cook, batch_id, raw_qty, out_qty (số cân sau; mẻ ngâm có thể để trống), client_id
create or replace function public.fn_prep_redo(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_kind text := p->>'kind'; v_id uuid := (p->>'batch_id')::uuid; s soak_batches; c cook_batches; v_on date; r jsonb;
begin
  if v_kind = 'soak' then
    select * into s from soak_batches where id = v_id;
    if s.id is null then raise exception 'Không tìm thấy mẻ cần sửa'; end if;
    v_on := greatest(s.soaked_on, public.vn_today() - 6);
    perform public.fn_reverse_soak_batch(jsonb_build_object('batch_id', v_id, 'reason', 'Sửa ở màn Chế biến'));
    r := public.fn_post_soak_batch(jsonb_build_object('outlet_id', s.outlet_id, 'ingredient_id', s.raw_ingredient_id, 'raw_qty', p->'raw_qty',
           'soaked_qty', p->'out_qty', 'soaked_on', v_on, 'client_id', p->>'client_id', 'note', 'Sửa từ mẻ ' || to_char(s.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')));
  elsif v_kind = 'cook' then
    select * into c from cook_batches where id = v_id;
    if c.id is null then raise exception 'Không tìm thấy mẻ cần sửa'; end if;
    v_on := greatest(c.cooked_on, public.vn_today() - 6);
    perform public.fn_reverse_cook_batch(jsonb_build_object('batch_id', v_id, 'reason', 'Sửa ở màn Chế biến'));
    r := public.fn_post_cook_batch(jsonb_build_object('outlet_id', c.outlet_id, 'ingredient_id', c.raw_ingredient_id, 'raw_qty', p->'raw_qty',
           'cooked_qty', p->'out_qty', 'cooked_on', v_on, 'client_id', p->>'client_id', 'note', 'Sửa từ mẻ ' || to_char(c.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM')));
  else
    raise exception 'Loại mẻ không hợp lệ';
  end if;
  return r;
end $$;
revoke all on function public.fn_prep_redo(jsonb) from public, anon;
grant execute on function public.fn_prep_redo(jsonb) to authenticated;

-- 5. Màn Chế biến: kế hoạch đang chạy, mỗi loại cần nấu có kho gốc, sơ chế, sẵn dùng, các mẻ của kế hoạch, món dùng loại đó;
--    hàng giao thẳng (bột, nguyên liệu không nấu) để rà soát; trạng thái chốt; phiếu giao của kế hoạch.
create or replace function public.fn_prep(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare pl delivery_plans; v_today date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into pl from delivery_plans where kitchen_id = p_outlet and status = 'active' order by created_at desc limit 1;
  if pl.id is null then return jsonb_build_object('plan', null); end if;
  return jsonb_build_object('plan', jsonb_build_object(
    'id', pl.id, 'created_at', pl.created_at,
    'cups', (select coalesce(sum(cups), 0) from delivery_plan_cups where plan_id = pl.id),
    'outlets', coalesce((select jsonb_agg(o.name order by o.name) from outlets o where exists (select 1 from delivery_plan_cups c where c.plan_id = pl.id and c.outlet_id = o.id)), '[]'::jsonb),
    'closed', case when public._prep_closed(pl.id) then (select jsonb_build_object('at', e.created_at, 'by', public._person_label(e.created_by))
                from prep_events e where e.plan_id = pl.id order by e.created_at desc, e.id desc limit 1) end,
    -- Rà soát theo ly (Tùng 10/12 15:41, 16:07; thiết kế CB07, CB08): số ly kế hoạch từng món ở từng chi nhánh, kèm gam mỗi ly của công thức đang dùng
    'cups', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', o.id, 'outlet', o.name, 'product_id', pr.id, 'product', pr.name, 'cups', dc.cups,
        'recipe', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', ri.ingredient_id, 'name', i.name, 'qty', ri.qty) order by i.sort_order, i.name)
                  from recipe_items ri join ingredients i on i.id = ri.ingredient_id where ri.recipe_id = public.current_recipe(pr.id, v_today)), '[]'::jsonb))
        order by o.name, pr.sort_order, pr.name)
      from delivery_plan_cups dc join outlets o on o.id = dc.outlet_id join products pr on pr.id = dc.product_id where dc.plan_id = pl.id), '[]'::jsonb),
    'transfers', coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'to', o.name, 'state', public._transfer_state(t.id)) order by t.code)
                from stock_transfers t join outlets o on o.id = t.to_outlet where t.plan_id = pl.id and public._transfer_state(t.id) <> 'cancelled'), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'raw_id', raw.id, 'name', raw.name, 'unit', raw.unit, 'prep_final', raw.prep_final, 'needs_soak', raw.needs_soak, 'needs_boil', raw.needs_boil,
        'soak_ratio', raw.soak_ratio, 'cook_ratio', raw.cook_ratio, 'deliver_qty', c.deliver_qty, 'need_qty', c.need_qty,
        'dry_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = raw.id), 0),
        'pre_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m join ingredients s on s.id = m.ingredient_id and s.soaked_of = raw.id where m.outlet_id = p_outlet), 0),
        'ready_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.cooked_ingredient_id), 0),
        'sent', coalesce((select sum(l.qty) from stock_transfers t join stock_transfer_lines l on l.transfer_id = t.id
                 where t.plan_id = pl.id and l.ingredient_id = c.cooked_ingredient_id and public._transfer_state(t.id) <> 'cancelled'), 0),
        'pre', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'raw_qty', b.raw_qty, 'out_qty', b.soaked_qty, 'at', b.created_at, 'by', public._person_label(b.created_by),
                   'can_edit', b.created_by = auth.uid() or public.can_manage_outlet(b.outlet_id)) order by b.created_at)
                 from soak_batches b where b.plan_id = pl.id and b.raw_ingredient_id = raw.id and b.status = 'active'), '[]'::jsonb),
        'ready', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'raw_qty', b.raw_qty, 'out_qty', b.cooked_qty, 'at', b.created_at, 'by', public._person_label(b.created_by),
                   'from_pre', b.source_ingredient_id is not null, 'can_edit', b.created_by = auth.uid() or public.can_manage_outlet(b.outlet_id)) order by b.created_at)
                 from cook_batches b where b.plan_id = pl.id and b.raw_ingredient_id = raw.id and b.status = 'active'), '[]'::jsonb),
        'products', coalesce((select jsonb_agg(distinct pr.name) from delivery_plan_cups dc join products pr on pr.id = dc.product_id
                 join recipe_items ri on ri.recipe_id = public.current_recipe(pr.id, v_today) and ri.ingredient_id = raw.id
                 where dc.plan_id = pl.id), '[]'::jsonb))
        order by raw.sort_order, raw.name)
      from delivery_plan_cook c join ingredients raw on raw.id = c.raw_ingredient_id where c.plan_id = pl.id), '[]'::jsonb),
    -- Hàng giao thẳng không qua nấu (bột, nguyên liệu khác), không gồm vật tư
    'direct', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', i.id, 'name', i.name, 'unit', i.unit, 'need', d.q,
        'on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = i.id), 0),
        'sent', coalesce((select sum(l.qty) from stock_transfers t join stock_transfer_lines l on l.transfer_id = t.id
                 where t.plan_id = pl.id and l.ingredient_id = i.id and public._transfer_state(t.id) <> 'cancelled'), 0)) order by i.sort_order, i.name)
      from (select ingredient_id, sum(qty) as q from delivery_plan_lines where plan_id = pl.id group by ingredient_id) d
      join ingredients i on i.id = d.ingredient_id
      where i.cooked_of is null and i.grp <> 'packaging'
        and not exists (select 1 from delivery_plan_cook c where c.plan_id = pl.id and c.cooked_ingredient_id = i.id)), '[]'::jsonb)));
end $$;
revoke all on function public.fn_prep(uuid) from public, anon;
grant execute on function public.fn_prep(uuid) to authenticated;

-- Thiết lập (VB07, VB08; chỉ admin): bước cuối của từng loại, luộc trước khi tách hạt
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_set_org_setting(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$  if v_key like 'needs_soak:%' or v_key like 'soak_ratio:%' then$a$,
    $a$  -- 0143: bước cuối (nau, rang, tach) và luộc trước của từng loại; chỉ admin
  if v_key like 'prep_final:%' or v_key like 'needs_boil:%' then
    if not public.is_org_admin() then raise exception 'Chỉ admin sửa được chuỗi chế biến' using errcode = '42501'; end if;
    v_target := substr(v_key, strpos(v_key, ':') + 1)::uuid;
    if not exists (select 1 from ingredients where id = v_target and org_id = v_org and grp = 'main' and cooked_of is null and soaked_of is null and frozen_of is null) then raise exception 'Chọn một loại hạt khô'; end if;
    if v_key like 'prep_final:%' then
      if v_val not in ('nau', 'rang', 'tach') then raise exception 'Bước cuối phải là Nấu, Rang hoặc Tách hạt'; end if;
      select prep_final into v_old from ingredients where id = v_target;
      update ingredients set prep_final = v_val where id = v_target;
    else
      if v_val not in ('true', 'false') then raise exception 'Giá trị phải là có luộc hoặc không luộc'; end if;
      if v_val = 'true' and exists (select 1 from ingredients where id = v_target and needs_soak) then raise exception 'Loại cần ngâm thì không luộc. Tắt Cần ngâm trước.'; end if;
      select needs_boil::text into v_old from ingredients where id = v_target;
      update ingredients set needs_boil = v_val::boolean where id = v_target;
    end if;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, v_key, v_old, v_val, auth.uid());
    return jsonb_build_object('key', v_key, 'value', v_val);
  end if;

  if v_key like 'needs_soak:%' or v_key like 'soak_ratio:%' then$a$);
  if v_new = v_def then raise exception 'không vá được fn_set_org_setting'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$'needs_soak', i.needs_soak, 'soak_ratio', i.soak_ratio)$a$,
                          $a$'needs_soak', i.needs_soak, 'soak_ratio', i.soak_ratio, 'prep_final', i.prep_final, 'needs_boil', i.needs_boil)$a$);
  if v_new = v_def then raise exception 'không vá được fn_org_settings'; end if;
  execute v_new;
end $$;
