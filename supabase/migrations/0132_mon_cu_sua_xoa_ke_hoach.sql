-- 0132 (Tùng 09/12/2026 21:10, trả lời 21:1x)
-- 1. Mở bán lại 2 món cũ ở Phan Văn Hớn (chi nhánh của Bếp chính 01, nên kế hoạch bếp tự có 2 món):
--    "Mầm Đen Khỏe Mạnh" cũ (mã mden, chỉ mè đen) đổi tên hiển thị thành "Mè đen" (Tùng chọn tên); "Mầm Lành Nhẹ Bụng" (mã lnb).
--    Giá và công thức giữ phiên bản đang có (15K, 20K). Mỗi món có card xanh riêng (quy tắc 0119).
--    Khoai lang mật thành hàng bếp nấu (Tùng: có mẻ nấu, nhưng sẽ nhập thẳng hàng đã nấu vào kho để dùng luôn).
-- 2. Kế hoạch giao có nguyên liệu tươi không nấu (ingredients.plan_fresh: thanh long, cà rốt, cơm dừa, hạt sen; không tính Đá):
--    bếp chọn giao hoặc để chi nhánh tự dùng hàng có sẵn (p.skip khi chốt).
-- 3. Sửa kế hoạch: chốt lại từ kế hoạch cũ (p.edit_of), mẻ nấu và phiếu giao của bản cũ chuyển sang bản mới.
--    Xóa kế hoạch (fn_delete_delivery_plan): bắt buộc lý do; chặn nếu kế hoạch đã có phiếu giao chưa hủy (Tùng chọn).

-- 1. Món
update public.products set name = 'Mè đen', short_name = 'Mè đen', status = 'active' where code = 'mden';
update public.products set status = 'active' where code = 'lnb';
update public.outlet_menu om set enabled = true
  from public.outlets o, public.products p
 where om.outlet_id = o.id and om.product_id = p.id and o.name = 'Phan Văn Hớn' and p.code in ('mden', 'lnb');
insert into public.ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, shelf_days, default_min_qty, default_lead_days, storage_note, sort_order, card_for_product)
select p.org_id, 'card_xanh_' || p.code, 'Card xanh – ' || p.name, 'packaging', 'cai', 'cai', 1, 'purchased', null, 0, null,
       'Card cho chai, mặt sau ghi giá trị dinh dưỡng của món.', 52 + p.sort_order, p.id
  from public.products p
 where p.code in ('mden', 'lnb') and not exists (select 1 from public.ingredients i where i.card_for_product = p.id);
update public.ingredients set cooked_at_kitchen = true where code = 'khoai';

-- 2. Nguyên liệu tươi trong kế hoạch
alter table public.ingredients add column if not exists plan_fresh boolean not null default false;
update public.ingredients set plan_fresh = true where code in ('thanh_long', 'ca_rot', 'dua', 'hat_sen') and not cooked_at_kitchen;

-- 3. Kế hoạch: sửa, xóa
alter table public.delivery_plans drop constraint if exists delivery_plans_status_check;
alter table public.delivery_plans add constraint delivery_plans_status_check check (status in ('active', 'replaced', 'deleted'));
alter table public.delivery_plans add column if not exists edit_of uuid references public.delivery_plans(id);
alter table public.delivery_plans add column if not exists deleted_by uuid references public.profiles(id);
alter table public.delivery_plans add column if not exists deleted_at timestamptz;
alter table public.delivery_plans add column if not exists delete_reason text;

do $$
declare v_def text; v_new text;
begin
  -- fn_delivery_plan: nguyên liệu tươi đi cùng phần chuyển kho không nấu, có cờ fresh
  select pg_get_functiondef('public.fn_delivery_plan(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $s$'extras', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', a.id, 'name', a.name, 'unit', a.unit,$s$,
                          $s$'extras', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', a.id, 'name', a.name, 'unit', a.unit, 'fresh', a.plan_fresh,$s$);
  v_new := replace(v_new, $s$from ingredients a where a.org_id = k.org_id and a.grp = 'additive' and a.status = 'active'$s$,
                          $s$from ingredients a where a.org_id = k.org_id and (a.grp = 'additive' or a.plan_fresh) and a.status = 'active'$s$);
  v_new := replace(v_new, $s$join ingredients a on a.id = ri.ingredient_id and a.grp = 'additive'$s$,
                          $s$join ingredients a on a.id = ri.ingredient_id and (a.grp = 'additive' or a.plan_fresh)$s$);
  v_new := replace(v_new, $s$(c.cooked_of is not null or c.grp = 'additive' or c.code = 'syrup')$s$,
                          $s$(c.cooked_of is not null or c.grp = 'additive' or c.plan_fresh or c.code = 'syrup')$s$);
  if (length(v_new) - length(v_def)) <> length(' ''fresh'', a.plan_fresh,') + 2 * length('( or a.plan_fresh)') + length(' or c.plan_fresh') then
    raise exception 'không vá đủ fn_delivery_plan';
  end if;
  execute v_new;

  -- fn_lock_delivery_plan: dòng giao có nguyên liệu tươi trừ phần bếp bỏ (skip); sửa từ kế hoạch cũ (edit_of)
  select pg_get_functiondef('public.fn_lock_delivery_plan(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $s$(raw.cooked_at_kitchen or raw.grp = 'additive')$s$, $s$(raw.cooked_at_kitchen or raw.grp = 'additive' or raw.plan_fresh)$s$);
  v_new := replace(v_new, $s$where c.plan_id = v_id group by$s$,
    $s$where c.plan_id = v_id
             and not (raw.plan_fresh and exists (select 1 from jsonb_array_elements(coalesce(p->'skip', '[]'::jsonb)) sk
                                                  where (sk->>'outlet_id')::uuid = c.outlet_id and (sk->>'ingredient_id')::uuid = raw.id))
           group by$s$);
  v_new := replace(v_new, $s$returning id into v_id;$s$,
    $s$returning id into v_id;
  if nullif(p->>'edit_of', '') is not null then
    if not exists (select 1 from delivery_plans e where e.id = (p->>'edit_of')::uuid and e.kitchen_id = v_kitchen and e.status <> 'deleted') then
      raise exception 'Không tìm thấy kế hoạch cần sửa ở bếp này';
    end if;
    update delivery_plans set edit_of = (p->>'edit_of')::uuid where id = v_id;
    update cook_batches set plan_id = v_id where plan_id = (p->>'edit_of')::uuid;
    update stock_transfers set plan_id = v_id where plan_id = (p->>'edit_of')::uuid;
  end if;$s$);
  if v_new = v_def or position('plan_fresh and exists' in v_new) = 0 or position('edit_of' in v_new) = 0 or position('raw.plan_fresh)' in v_new) = 0 then
    raise exception 'không vá đủ fn_lock_delivery_plan';
  end if;
  execute v_new;

  -- Phiếu giao của kế hoạch: tính cả phiếu đã gắn kế hoạch (sau khi sửa, phiếu lập trước vẫn thuộc kế hoạch mới)
  select pg_get_functiondef('public.fn_share_plan(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, 't.created_at >= pl.created_at', '(t.plan_id = pl.id or t.created_at >= pl.created_at)');
  if v_new = v_def then raise exception 'không vá được fn_share_plan'; end if;
  execute v_new;
  select pg_get_functiondef('public._active_plan_json(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, 't.created_at >= p.created_at', '(t.plan_id = p.id or t.created_at >= p.created_at)');
  if v_new = v_def then raise exception 'không vá được _active_plan_json'; end if;
  execute v_new;

  -- Lịch sử kế hoạch: bỏ kế hoạch đã xóa
  select pg_get_functiondef('public.fn_delivery_plans(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, 'from delivery_plans p where p.kitchen_id = p_kitchen and p.created_at', 'from delivery_plans p where p.kitchen_id = p_kitchen and p.status <> ''deleted'' and p.created_at');
  if v_new = v_def then raise exception 'không vá được fn_delivery_plans'; end if;
  execute v_new;
end $$;

create or replace function public.fn_delete_delivery_plan(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v delivery_plans; v_codes text;
begin
  select * into v from delivery_plans where id = p_id for update;
  if not found or auth.uid() is null or not public.can_access_outlet(v.kitchen_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v.status = 'deleted' then raise exception 'Kế hoạch này đã xóa rồi' using errcode = 'P0001'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Cần ghi lý do xóa' using errcode = 'P0001'; end if;
  select string_agg(t.code, ', ' order by t.created_at) into v_codes
    from stock_transfers t where t.plan_id = p_id and public._transfer_state(t.id) <> 'cancelled';
  if v_codes is not null then
    raise exception 'Kế hoạch đã có phiếu giao (%). Hủy phiếu ở màn Giao hàng trước rồi mới xóa được kế hoạch.', v_codes using errcode = 'P0001';
  end if;
  update delivery_plans set status = 'deleted', deleted_by = auth.uid(), deleted_at = now(), delete_reason = trim(p_reason) where id = p_id;
  return jsonb_build_object('id', p_id);
end $$;
revoke all on function public.fn_delete_delivery_plan(uuid, text) from public, anon;
grant execute on function public.fn_delete_delivery_plan(uuid, text) to authenticated;
