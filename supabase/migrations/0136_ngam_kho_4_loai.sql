-- 0136 (Tùng 10/12/2026 09:38–10:11; thiết kế KH01–KH12 đã duyệt 10:11)
-- 1. Kho 4 loại: Khô (tên mới của Gốc) · Đã ngâm · Đã nấu · Cấp đông. Mặt hàng "đã ngâm" nối bằng ingredients.soaked_of, tạo khi cần (_soaked_item).
--    Loại cần ngâm (Tùng 09:46): đậu đỏ, hạt điều, hạnh nhân, đậu đen, gạo lứt, óc chó (ingredients.needs_soak).
--    Tỷ lệ ngâm (gam đã ngâm từ 1 g khô) tạm 1, Tùng báo sau (09:54). Chưa cảnh báo đồ đã ngâm để lâu.
-- 2. Mẻ ngâm (KH04): cân khô trước (kho khô trừ ngay), cân đã ngâm sau (kho đã ngâm cộng). Ngâm dư được.
-- 3. Mẻ nấu (KH05): loại cần ngâm lấy từ kho đã ngâm (cook_batches.source_ingredient_id), loại khác lấy từ khô như cũ.
--    Tỷ lệ nấu của loại cần ngâm tính từ đã ngâm (Tùng 09:54), tạm 1.
-- 4. Nhập thẳng từng loại (KH06): fn_state_item trả mặt hàng đã ngâm, đã nấu, cấp đông của một loại hạt (tạo nếu chưa có).
--    Khoản chi tự sinh lấy nhóm của hàng khô. Kho theo loại (KH07, KH10): fn_kitchen_states, kèm nhập thẳng hàng trung gian 30 ngày.
-- 5. Kế hoạch giao (KH01–KH03): mỗi món có bán TB 7 ngày (chai, ly) và chai tồn lần ghi cuối ngày gần nhất; mỗi chi nhánh có
--    danh sách vật tư (chi nhánh còn, bếp còn); chốt kế hoạch nhận p.pack (vật tư bếp gõ tay) vào delivery_plan_lines.
-- 6. Hủy hàng ở bếp (KH11): hủy thẳng mặt hàng đã ngâm, đã nấu, cấp đông; tiền theo giá chuẩn hàng khô (tạm 1:1).

-- 1. Cột mới
alter table public.ingredients add column if not exists soaked_of uuid references public.ingredients(id);
alter table public.ingredients add column if not exists needs_soak boolean not null default false;
alter table public.ingredients add column if not exists soak_ratio numeric not null default 1 check (soak_ratio > 0);
create unique index if not exists ingredients_soaked_of_key on public.ingredients (soaked_of) where soaked_of is not null;
update public.ingredients set needs_soak = true
 where code in ('dau_do', 'dieu', 'hanh_nhan', 'u_f07d2f0a', 'gao_lut', 'oc_cho') and cooked_of is null and soaked_of is null and frozen_of is null;
alter table public.cook_batches add column if not exists source_ingredient_id uuid references public.ingredients(id);

create or replace function public._soaked_item(p_raw uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; r ingredients;
begin
  select id into v_id from ingredients where soaked_of = p_raw;
  if v_id is not null then return v_id; end if;
  select * into r from ingredients where id = p_raw;
  insert into ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, sort_order, soaked_of)
  values (r.org_id, r.code || '_NGAM', r.name || ' (đã ngâm)', 'made', r.unit, r.unit, 1, 'made', r.sort_order, r.id)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public._soaked_item(uuid) from public, anon, authenticated;

-- Hàng khô của một mặt hàng bất kỳ (đã ngâm, đã nấu, cấp đông trỏ về loại khô; còn lại là chính nó)
create or replace function public._dry_of(p_ing uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(i.soaked_of, i.cooked_of, (select f.cooked_of from ingredients f where f.id = i.frozen_of), i.id) from ingredients i where i.id = p_ing
$$;
revoke all on function public._dry_of(uuid) from public, anon, authenticated;

-- 4. Mặt hàng theo loại để nhập thẳng: p_state = dry | soaked | cooked | frozen
create or replace function public.fn_state_item(p_raw uuid, p_state text) returns uuid
language plpgsql security definer set search_path = public as $$
declare r ingredients;
begin
  select * into r from ingredients where id = p_raw;
  if r.id is null or auth.uid() is null or not exists (select 1 from outlets o where o.org_id = r.org_id and public.can_access_outlet(o.id)) then
    raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501';
  end if;
  if r.cooked_of is not null or r.soaked_of is not null or r.frozen_of is not null then raise exception 'Chọn loại hạt khô, không chọn mặt hàng đã ngâm, đã nấu'; end if;
  if p_state = 'dry' then return r.id; end if;
  if r.grp <> 'main' then raise exception '% không có loại đã ngâm, đã nấu, cấp đông. Chỉ các loại hạt, đậu mới có.', r.name; end if;
  if p_state = 'soaked' then return public._soaked_item(r.id); end if;
  if p_state = 'cooked' then return public._cooked_item(r.id); end if;
  if p_state = 'frozen' then return public._frozen_item(public._cooked_item(r.id)); end if;
  raise exception 'Loại kho không hợp lệ';
end $$;
revoke all on function public.fn_state_item(uuid, text) from public, anon;
grant execute on function public.fn_state_item(uuid, text) to authenticated;

-- 2. Mẻ ngâm
create table if not exists public.soak_batches (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  raw_ingredient_id uuid not null references public.ingredients(id),
  soaked_ingredient_id uuid not null references public.ingredients(id),
  raw_qty numeric not null check (raw_qty > 0),
  soaked_qty numeric check (soaked_qty > 0),
  soaked_on date not null,
  note text,
  status text not null default 'active' check (status in ('active', 'reversed')),
  reversed_by uuid references public.profiles(id), reversed_at timestamptz, reverse_reason text,
  client_id uuid unique,
  created_by uuid references public.profiles(id), created_at timestamptz not null default now(),
  finished_by uuid references public.profiles(id), finished_at timestamptz
);
create index if not exists soak_batches_outlet on public.soak_batches (outlet_id, soaked_on desc);
alter table public.soak_batches enable row level security;
create policy soak_batches_read on public.soak_batches for select to authenticated using (public.can_access_outlet(outlet_id));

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
  if r.id is null or not r.needs_soak or r.status <> 'active' then raise exception 'Loại này không nằm trong danh sách cần ngâm. Admin đặt loại cần ngâm ở Thiết lập.'; end if;
  if v_rq is null or v_rq <= 0 then raise exception 'Cần số cân khô lấy ra, là số dương'; end if;
  if v_sq is not null and v_sq <= 0 then raise exception 'Số cân sau khi ngâm phải là số dương'; end if;
  if v_on > public.vn_today() then raise exception 'Ngày ngâm chưa tới'; end if;
  if v_on < public.vn_today() - 6 then raise exception 'Chỉ ghi mẻ ngâm trong 7 ngày gần nhất'; end if;
  v_soaked := public._soaked_item(v_raw);
  insert into soak_batches (outlet_id, raw_ingredient_id, soaked_ingredient_id, raw_qty, soaked_qty, soaked_on, note, client_id, created_by, finished_by, finished_at)
  values (v_outlet, v_raw, v_soaked, v_rq, v_sq, v_on, left(nullif(btrim(coalesce(p->>'note', '')), ''), 200), v_client, auth.uid(),
          case when v_sq is not null then auth.uid() end, case when v_sq is not null then now() end) returning id into v_id;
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

create or replace function public.fn_finish_soak_batch(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p->>'batch_id')::uuid; v_sq numeric := (p->>'soaked_qty')::numeric; b soak_batches;
begin
  select * into b from soak_batches where id = v_id for update;
  if b.id is null or auth.uid() is null or not public.can_access_outlet(b.outlet_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if b.status <> 'active' then raise exception 'Mẻ ngâm này đã hoàn tác rồi'; end if;
  if b.soaked_qty is not null then raise exception 'Mẻ ngâm này đã có số cân sau. Ghi nhầm thì hoàn tác mẻ rồi ghi lại.'; end if;
  if v_sq is null or v_sq <= 0 then raise exception 'Cần số cân sau khi ngâm, là số dương'; end if;
  update soak_batches set soaked_qty = v_sq, finished_by = auth.uid(), finished_at = now() where id = v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (b.outlet_id, b.soaked_ingredient_id, v_sq, 'batch_in', 'soak_batches', v_id, b.soaked_on, auth.uid());
  return jsonb_build_object('id', v_id, 'ratio', round(v_sq / b.raw_qty, 3));
end $$;
revoke all on function public.fn_finish_soak_batch(jsonb) from public, anon;
grant execute on function public.fn_finish_soak_batch(jsonb) to authenticated;

create or replace function public.fn_reverse_soak_batch(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p->>'batch_id')::uuid; v_why text := btrim(coalesce(p->>'reason', '')); b soak_batches;
begin
  select * into b from soak_batches where id = v_id for update;
  if b.id is null or auth.uid() is null or not (b.created_by = auth.uid() or public.can_manage_outlet(b.outlet_id)) then
    raise exception 'Chỉ người ghi mẻ ngâm hoặc chủ cơ sở mới hoàn tác được' using errcode = '42501';
  end if;
  if b.status <> 'active' then raise exception 'Mẻ ngâm này đã hoàn tác rồi'; end if;
  if v_why = '' then raise exception 'Cần ghi lý do hoàn tác'; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (b.outlet_id, b.raw_ingredient_id, b.raw_qty, 'reversal', 'soak_batches', v_id, public.vn_today(), auth.uid());
  if b.soaked_qty is not null then
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
    values (b.outlet_id, b.soaked_ingredient_id, -b.soaked_qty, 'reversal', 'soak_batches', v_id, public.vn_today(), auth.uid());
  end if;
  update soak_batches set status = 'reversed', reversed_by = auth.uid(), reversed_at = now(), reverse_reason = left(v_why, 200) where id = v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.fn_reverse_soak_batch(jsonb) from public, anon;
grant execute on function public.fn_reverse_soak_batch(jsonb) to authenticated;

-- Màn Mẻ ngâm: mỗi loại cần ngâm có kho khô, kho đã ngâm, đang ngâm, kế hoạch cần bao nhiêu gam đã ngâm; các mẻ 30 ngày
create or replace function public.fn_soak_batches(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid; v_plan uuid;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = p_outlet;
  select id into v_plan from delivery_plans where kitchen_id = p_outlet and status = 'active' order by created_at desc limit 1;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', i.id, 'name', i.name, 'unit', i.unit, 'soak_ratio', i.soak_ratio, 'cook_ratio', i.cook_ratio,
        'dry_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = i.id), 0),
        'soaked_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m join ingredients s on s.id = m.ingredient_id and s.soaked_of = i.id where m.outlet_id = p_outlet), 0),
        -- Kế hoạch cần gam đã ngâm = cần nấu ÷ tỷ lệ nấu, trừ phần đã ngâm đã lấy ra nấu cho kế hoạch này
        'plan_soaked', case when v_plan is null then null else greatest(0, round(
            coalesce((select c.need_qty from delivery_plan_cook c where c.plan_id = v_plan and c.raw_ingredient_id = i.id), 0) / greatest(i.cook_ratio, 0.01)
            - coalesce((select sum(b.raw_qty) from cook_batches b where b.plan_id = v_plan and b.raw_ingredient_id = i.id and b.status = 'active' and b.source_ingredient_id is not null), 0))) end,
        'soaking', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'raw_qty', b.raw_qty, 'at', b.created_at, 'by', public._person_label(b.created_by)) order by b.created_at)
                    from soak_batches b where b.outlet_id = p_outlet and b.raw_ingredient_id = i.id and b.status = 'active' and b.soaked_qty is null), '[]'::jsonb),
        'ratio', (select round(sum(b.soaked_qty) / sum(b.raw_qty), 3) from soak_batches b where b.raw_ingredient_id = i.id and b.status = 'active' and b.soaked_qty is not null))
        order by i.sort_order, i.name)
      from ingredients i where i.org_id = v_org and i.needs_soak and i.status = 'active'), '[]'::jsonb),
    'has_plan', v_plan is not null,
    'batches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', i.name, 'raw_qty', b.raw_qty, 'soaked_qty', b.soaked_qty,
        'ratio', round(b.soaked_qty / b.raw_qty, 3), 'soaking', b.status = 'active' and b.soaked_qty is null, 'soaked_on', b.soaked_on, 'status', b.status,
        'reverse_reason', b.reverse_reason, 'by', public._person_label(b.created_by), 'at', b.created_at,
        'can_reverse', b.status = 'active' and (b.created_by = auth.uid() or public.can_manage_outlet(b.outlet_id))) order by b.soaked_on desc, b.created_at desc)
      from soak_batches b join ingredients i on i.id = b.raw_ingredient_id
      where b.outlet_id = p_outlet and b.soaked_on >= public.vn_today() - 30), '[]'::jsonb));
end $$;
revoke all on function public.fn_soak_batches(uuid) from public, anon;
grant execute on function public.fn_soak_batches(uuid) to authenticated;

-- 3. Mẻ nấu lấy từ đã ngâm với loại cần ngâm
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_post_cook_batch(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, 'o outlets; r ingredients; v_cooked uuid; v_id uuid; v_keep int;', 'o outlets; r ingredients; v_cooked uuid; v_id uuid; v_keep int; v_src uuid;');
  v_new := replace(v_new, $a$  v_cooked := public._cooked_item(v_raw);$a$,
                          $a$  v_cooked := public._cooked_item(v_raw);
  -- 0136: loại cần ngâm lấy từ kho đã ngâm, loại khác lấy từ khô
  v_src := case when r.needs_soak then public._soaked_item(v_raw) end;$a$);
  v_new := replace(v_new, $a$insert into cook_batches (outlet_id, raw_ingredient_id, cooked_ingredient_id, raw_qty, cooked_qty, cooked_on, note, client_id, created_by)
  values (v_outlet, v_raw, v_cooked, v_rq, v_cq, v_on, left(nullif(btrim(coalesce(p->>'note', '')), ''), 200), v_client, auth.uid()) returning id into v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (v_outlet, v_raw, -v_rq,$a$,
                          $a$insert into cook_batches (outlet_id, raw_ingredient_id, cooked_ingredient_id, raw_qty, cooked_qty, cooked_on, note, client_id, created_by, source_ingredient_id)
  values (v_outlet, v_raw, v_cooked, v_rq, v_cq, v_on, left(nullif(btrim(coalesce(p->>'note', '')), ''), 200), v_client, auth.uid(), v_src) returning id into v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (v_outlet, coalesce(v_src, v_raw), -v_rq,$a$);
  if v_new = v_def or v_new not like '%v_src uuid;%' or v_new not like '%_soaked_item(v_raw) end;%' or v_new not like '%coalesce(v_src, v_raw), -v_rq%' then
    raise exception 'không vá được fn_post_cook_batch';
  end if;
  execute v_new;

  select pg_get_functiondef('public.fn_reverse_cook_batch(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, 'values (b.outlet_id, b.raw_ingredient_id, b.raw_qty, ''reversal''', 'values (b.outlet_id, coalesce(b.source_ingredient_id, b.raw_ingredient_id), b.raw_qty, ''reversal''');
  if v_new = v_def then raise exception 'không vá được fn_reverse_cook_batch'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_cook_batches(uuid,date)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$'cooked_id', c.id,$a$,
    $a$'cooked_id', c.id, 'needs_soak', i.needs_soak,
        'soaked_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m join ingredients sk on sk.id = m.ingredient_id and sk.soaked_of = i.id where m.outlet_id = p_outlet), 0),$a$);
  v_new := replace(v_new, $a$'raw_qty', b.raw_qty, 'cooked_qty', b.cooked_qty,$a$, $a$'raw_qty', b.raw_qty, 'cooked_qty', b.cooked_qty, 'from_soaked', b.source_ingredient_id is not null,$a$);
  if v_new = v_def or v_new not like '%''needs_soak'', i.needs_soak%' or v_new not like '%''from_soaked''%' then raise exception 'không vá được fn_cook_batches'; end if;
  execute v_new;
end $$;

-- 5. Kế hoạch giao: gợi ý bán TB 7 ngày, chai tồn; vật tư từng chi nhánh; đã ngâm ở bếp
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_delivery_plan(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$'cook_ratio', raw.cook_ratio,$a$,
    $a$'cook_ratio', raw.cook_ratio, 'needs_soak', raw.needs_soak, 'soak_ratio', raw.soak_ratio,
        'kitchen_soaked', coalesce((select sum(m.qty_delta) from stock_movements m join ingredients sk on sk.id = m.ingredient_id and sk.soaked_of = raw.id where m.outlet_id = p_kitchen), 0),$a$);
  v_new := replace(v_new, $a$'syrup_ml', p.cost_syrup_ml,$a$,
    $a$'syrup_ml', p.cost_syrup_ml,
              'sold_bottles_7', coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
                                        where od.outlet_id = o.id and od.status = 'active' and od.business_date between v_today - 7 and v_today - 1 and ol.product_id = p.id and coalesce(ol.container, 'chai') = 'chai'), 0),
              'sold_cups_7', coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
                                        where od.outlet_id = o.id and od.status = 'active' and od.business_date between v_today - 7 and v_today - 1 and ol.product_id = p.id and ol.container = 'coc'), 0),
              'bottles_left', (select coalesce((select l.left_qty from day_end_lines l where l.day_end_id = d.id and l.product_id = p.id), 0)
                                 from day_ends d where d.outlet_id = o.id and d.status = 'active' order by d.business_date desc, d.id desc limit 1),$a$);
  v_new := replace(v_new, $a$'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,$a$,
    $a$'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
        'pack', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', a.id, 'name', a.name, 'unit', a.unit,
                    'on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = o.id and m.ingredient_id = a.id), 0),
                    'kitchen_on_hand', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_kitchen and m.ingredient_id = a.id), 0)) order by a.sort_order, a.name)
                  from ingredients a where a.org_id = k.org_id and a.grp = 'packaging' and a.status = 'active'), '[]'::jsonb),$a$);
  if v_new = v_def or v_new not like '%''kitchen_soaked''%' or v_new not like '%''sold_bottles_7''%' or v_new not like '%''pack'', coalesce%' then
    raise exception 'không vá được fn_delivery_plan';
  end if;
  execute v_new;

  select pg_get_functiondef(oid) into v_def from pg_proc where proname = 'fn_lock_delivery_plan' and pronamespace = 'public'::regnamespace;
  v_new := replace(v_def, $a$  insert into delivery_plan_cook (plan_id,$a$,
    $a$  -- 0136: vật tư bếp gõ tay cho từng chi nhánh (Tùng 10/12 09:4x), chốt cùng kế hoạch, Chia hàng điền sẵn vào phiếu giao
  if exists (select 1 from jsonb_array_elements(coalesce(p->'pack', '[]'::jsonb)) x where coalesce((x->>'qty')::numeric, 0) < 0) then raise exception 'Số vật tư không được âm'; end if;
  insert into delivery_plan_lines (plan_id, outlet_id, ingredient_id, qty)
  select v_id, o.id, a.id, sum((x->>'qty')::numeric)
    from jsonb_array_elements(coalesce(p->'pack', '[]'::jsonb)) x
    join outlets o on o.id = (x->>'outlet_id')::uuid and o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id
    join ingredients a on a.id = (x->>'ingredient_id')::uuid and a.org_id = k.org_id and a.grp = 'packaging'
   where coalesce((x->>'qty')::numeric, 0) > 0
   group by o.id, a.id
  on conflict (plan_id, outlet_id, ingredient_id) do update set qty = delivery_plan_lines.qty + excluded.qty;

  insert into delivery_plan_cook (plan_id,$a$);
  if v_new = v_def then raise exception 'không vá được fn_lock_delivery_plan'; end if;
  execute v_new;
end $$;

-- Thiết lập: loại cần ngâm, tỷ lệ ngâm (chỉ admin)
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_set_org_setting(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$  if v_key like 'kitchen_of:%' then$a$,
    $a$  -- 0136: loại cần ngâm, tỷ lệ ngâm (gam đã ngâm từ 1 g khô); chỉ admin
  if v_key like 'needs_soak:%' or v_key like 'soak_ratio:%' then
    if not public.is_org_admin() then raise exception 'Chỉ admin sửa được việc ngâm hạt' using errcode = '42501'; end if;
    v_target := substr(v_key, strpos(v_key, ':') + 1)::uuid;
    if not exists (select 1 from ingredients where id = v_target and org_id = v_org and grp = 'main' and cooked_of is null and soaked_of is null and frozen_of is null) then raise exception 'Chọn một loại hạt khô'; end if;
    if v_key like 'needs_soak:%' then
      if v_val not in ('true', 'false') then raise exception 'Giá trị phải là cần ngâm hoặc không ngâm'; end if;
      select needs_soak::text into v_old from ingredients where id = v_target;
      update ingredients set needs_soak = v_val::boolean where id = v_target;
    else
      v_val := replace(v_val, ',', '.');
      if v_val !~ '^[0-9]+([.][0-9]+)?$' or v_val::numeric < 0.1 or v_val::numeric > 5 then raise exception 'Tỷ lệ phải là số từ 0,1 đến 5 (gam đã ngâm từ 1 g khô)'; end if;
      select soak_ratio::text into v_old from ingredients where id = v_target;
      update ingredients set soak_ratio = v_val::numeric where id = v_target;
    end if;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, v_key, v_old, v_val, auth.uid());
    return jsonb_build_object('key', v_key, 'value', v_val);
  end if;

  if v_key like 'kitchen_of:%' then$a$);
  if v_new = v_def then raise exception 'không vá được fn_set_org_setting'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$jsonb_build_object('id', i.id, 'name', i.name, 'cook_ratio', i.cook_ratio)$a$,
                          $a$jsonb_build_object('id', i.id, 'name', i.name, 'cook_ratio', i.cook_ratio, 'needs_soak', i.needs_soak, 'soak_ratio', i.soak_ratio)$a$);
  if v_new = v_def then raise exception 'không vá được fn_org_settings'; end if;
  execute v_new;

  -- Khoản chi tự sinh khi nhập thẳng đã ngâm, cấp đông: theo nhóm hàng khô
  select pg_get_functiondef(oid) into v_def from pg_proc where proname = 'fn_post_purchase' and pronamespace = 'public'::regnamespace;
  v_new := replace(v_def, 'coalesce((select g.grp from ingredients g where g.id = i.cooked_of), i.grp)', 'coalesce((select g.grp from ingredients g where g.id = public._dry_of(i.id) and g.id <> i.id), i.grp)');
  if v_new = v_def then raise exception 'không vá được fn_post_purchase'; end if;
  execute v_new;

  -- 6. Tiền hủy mặt hàng đã ngâm, đã nấu, cấp đông: theo giá chuẩn hàng khô (tạm 1:1) khi mặt hàng đó chưa có giá riêng
  select pg_get_functiondef('public._waste_unit_cost(uuid,uuid,date)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$  if v is not null then return v; end if;
  select name into v_name from ingredients where id = p_ing;$a$,
    $a$  if v is not null then return v; end if;
  if public._dry_of(p_ing) <> p_ing then return public._waste_unit_cost(p_org, public._dry_of(p_ing), p_date); end if;
  select name into v_name from ingredients where id = p_ing;$a$);
  if v_new = v_def then raise exception 'không vá được _waste_unit_cost'; end if;
  execute v_new;
end $$;

-- Kho theo loại (KH07, KH10): mỗi loại hạt có Khô · Đã ngâm · Đã nấu · Cấp đông ở cơ sở; nhập thẳng hàng trung gian 30 ngày
create or replace function public.fn_kitchen_states(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = p_outlet;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(q.x order by q.ord, q.name) from (
        select r.sort_order as ord, r.name, jsonb_build_object('ingredient_id', r.id, 'name', r.name, 'unit', r.unit, 'needs_soak', r.needs_soak,
          'soaked_id', s.id, 'cooked_id', c.id, 'frozen_id', f.id,
          'dry', coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = r.id), 0),
          'soaked', case when s.id is null then null else coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = s.id), 0) end,
          'cooked', case when c.id is null then null else coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id), 0) end,
          'frozen', case when f.id is null then null else coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = f.id), 0) end) as x
          from ingredients r
          left join ingredients s on s.soaked_of = r.id
          left join ingredients c on c.cooked_of = r.id
          left join ingredients f on f.frozen_of = c.id
         where r.org_id = v_org and r.grp = 'main' and r.status = 'active' and r.cooked_of is null and r.soaked_of is null and r.frozen_of is null
           and (r.cooked_at_kitchen or r.needs_soak or s.id is not null or c.id is not null)) q), '[]'::jsonb),
    -- Nhập thẳng hàng trung gian (Tùng 09:38: thực tế chỉ nên nhập khô rồi ngâm, nấu): phiếu nhập còn hiệu lực 30 ngày gần nhất
    'direct', coalesce((select jsonb_agg(jsonb_build_object('state', d.state, 'name', d.name, 'qty', d.q) order by d.state, d.name) from (
        select case when i.soaked_of is not null then 'soaked' when i.cooked_of is not null then 'cooked' else 'frozen' end as state,
               (select r.name from ingredients r where r.id = public._dry_of(i.id)) as name, sum(pl.qty) as q
          from purchases pu join purchase_lines pl on pl.purchase_id = pu.id join ingredients i on i.id = pl.ingredient_id
         where pu.outlet_id = p_outlet and pu.status = 'posted' and pu.business_date >= public.vn_today() - 30
           and (i.soaked_of is not null or i.cooked_of is not null or i.frozen_of is not null)
         group by 1, 2) d), '[]'::jsonb));
end $$;
revoke all on function public.fn_kitchen_states(uuid) from public, anon;
grant execute on function public.fn_kitchen_states(uuid) to authenticated;
