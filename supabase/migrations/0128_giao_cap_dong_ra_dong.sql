-- 0128 · Bếp giao nguyên liệu cấp đông cho chi nhánh; chi nhánh giữ cấp đông, rã đông rồi mới bán
-- Nguồn: Tùng 09/12 18:07 "Chỗ cấp nguyên liệu cho chi nhánh. Thêm giúp e nguyên liệu tươi & nguyên liệu cấp đông nhé. Nguyên liệu
--   cấp đông thì lấy ra từ kho cấp đông." Trả lời câu hỏi lúc 18:1x: nguyên liệu tươi là các hạt đã nấu (cả bí đỏ, bắp); chi nhánh
--   nhận cấp đông thì "Giữ cấp đông ở chi nhánh" (phương án ghi: cần thêm bước rã đông mới bán được); hạn bán "1 ngày" (bán trong ngày nhận).
-- Cách làm:
--   · Phiếu giao chở được mặt hàng cấp đông như mọi mặt hàng. Chi nhánh nhận thì vào đúng mặt hàng cấp đông, hạn bán = ngày nhận.
--   · Rã đông (fn_thaw): kho chi nhánh trừ mặt hàng cấp đông (thaw_out), cộng mặt hàng đã nấu cùng loại (thaw_in), hạn bán = ngày rã đông.
--     Bán trừ đồ đã nấu như cũ. Giá vốn không đổi (cả hai tính theo giá hạt gốc, tỷ lệ 1:1). Hoàn tác có lý do (fn_reverse_thaw).

alter table public.stock_movements drop constraint if exists stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check check (reason in
  ('purchase','cook','cook_packaging','batch_in','batch_use','sale_packaging','count_adjust','waste','reversal',
   'transfer_out','transfer_in','transfer_adjust','thaw_out','thaw_in'));

create table if not exists public.thaws (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  frozen_ingredient_id uuid not null references public.ingredients(id),
  cooked_ingredient_id uuid not null references public.ingredients(id),
  qty numeric not null check (qty > 0),
  business_date date not null,
  status text not null default 'active' check (status in ('active', 'reversed')),
  reverse_reason text,
  client_id uuid unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  reversed_by uuid references public.profiles(id),
  reversed_at timestamptz
);
alter table public.thaws enable row level security;
create policy thaws_read on public.thaws for select to authenticated using (public.can_access_outlet(outlet_id));

-- Rã đông. p: outlet_id, ingredient_id (mặt hàng cấp đông), qty, client_id
create or replace function public.fn_thaw(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid; v_ing uuid := (p->>'ingredient_id')::uuid; v_q numeric := (p->>'qty')::numeric;
  v_client uuid := nullif(p->>'client_id', '')::uuid; f ingredients; v_cooked uuid; v_id uuid; v_today date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from thaws where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  select * into f from ingredients where id = v_ing;
  if f.id is null or f.frozen_of is null then raise exception 'Mặt hàng này không phải đồ cấp đông. Chọn lại ở mục Cấp đông của Kho.'; end if;
  if v_q is null or v_q <= 0 then raise exception 'Số rã đông phải là số dương'; end if;
  v_cooked := f.frozen_of;
  insert into thaws (outlet_id, frozen_ingredient_id, cooked_ingredient_id, qty, business_date, client_id, created_by)
  values (v_outlet, v_ing, v_cooked, v_q, v_today, v_client, auth.uid()) returning id into v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  values (v_outlet, v_ing, -v_q, 'thaw_out', 'thaws', v_id, v_today, auth.uid());
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, expires_at, created_by)
  values (v_outlet, v_cooked, v_q, 'thaw_in', 'thaws', v_id, v_today, v_today, auth.uid());
  return jsonb_build_object('id', v_id, 'cooked_ingredient_id', v_cooked);
end $$;
revoke all on function public.fn_thaw(jsonb) from public, anon;
grant execute on function public.fn_thaw(jsonb) to authenticated;

-- Hoàn tác rã đông: dòng đảo, phải có lý do; người rã đông hoặc chủ cơ sở
create or replace function public.fn_reverse_thaw(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p->>'thaw_id')::uuid; v_why text := btrim(coalesce(p->>'reason', '')); t thaws;
begin
  select * into t from thaws where id = v_id for update;
  if t.id is null or auth.uid() is null or not (t.created_by = auth.uid() or public.can_manage_outlet(t.outlet_id)) then
    raise exception 'Chỉ người rã đông hoặc chủ cơ sở mới hoàn tác được' using errcode = '42501';
  end if;
  if t.status <> 'active' then raise exception 'Lần rã đông này đã hoàn tác rồi'; end if;
  if v_why = '' then raise exception 'Cần ghi lý do hoàn tác'; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
  select outlet_id, ingredient_id, -qty_delta, 'reversal', 'thaws', v_id, public.vn_today(), auth.uid()
    from stock_movements where ref_table = 'thaws' and ref_id = v_id and reason in ('thaw_out', 'thaw_in');
  update thaws set status = 'reversed', reverse_reason = left(v_why, 200), reversed_by = auth.uid(), reversed_at = now() where id = v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.fn_reverse_thaw(jsonb) from public, anon;
grant execute on function public.fn_reverse_thaw(jsonb) to authenticated;

-- Nhận phiếu giao: dòng cấp đông vào đúng mặt hàng cấp đông ở chi nhánh, hạn bán = ngày nhận (Tùng 18:1x: 1 ngày, bán trong ngày nhận)
do $mig$
declare d text; n text;
begin
  d := pg_get_functiondef('public.fn_receive_transfer(jsonb)'::regprocedure);
  if position('frozen_of is not null) then public.vn_today()' in d) = 0 then
    n := replace(d, $r$v_exp := case when l.cooked_on is not null and v_item = l.ingredient_id then l.cooked_on + v_keep end;$r$,
                    $r$v_exp := case when l.cooked_on is not null and v_item = l.ingredient_id then l.cooked_on + v_keep
                   when t.kind = 'deliver' and exists (select 1 from ingredients fi where fi.id = v_item and fi.frozen_of is not null) then public.vn_today() end;$r$);
    if n = d then raise exception 'không vá được fn_receive_transfer'; end if;
    execute n;
  end if;
end $mig$;
