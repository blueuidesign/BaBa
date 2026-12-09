-- 0124: báo cáo hiện theo cơ sở đang chọn, không theo quyền (Tùng 09/12/2026 16:26, duyệt cách sửa 16:38)
-- Phạm vi xem (p_scope):
--   · một chi nhánh: chỉ chi nhánh đó;
--   · một bếp: cả cụm, gồm bếp và các chi nhánh có kitchen_id là bếp đó;
--   · null: cả chuỗi (chọn "Cả chuỗi" ở thanh chọn cơ sở, thiết kế BK19), mọi cơ sở người xem quản lý.
-- Lúc nào cũng chỉ trong những cơ sở người xem quản lý (can_manage_outlet). Chỉ đọc, không đổi sổ kho.
-- Hàm cũ được thêm tham số p_scope (mặc định null, nghĩa như cũ); thân hàm vá bằng pg_get_functiondef + replace.

create or replace function public._scope_ids(p_scope uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x.id), '{}') from outlets x
   where x.status = 'active' and public.can_manage_outlet(x.id)
     and (p_scope is null or x.id = p_scope
          or (x.kitchen_id = p_scope and exists (select 1 from outlets k where k.id = p_scope and k.model = 'KITCHEN')))
$$;
revoke all on function public._scope_ids(uuid) from public, anon, authenticated;

do $mig$
declare d text; n text;
begin
  -- Tổng quan: chuỗi, cụm hoặc một chi nhánh
  d := pg_get_functiondef('public.fn_chain_overview(date, date)'::regprocedure);
  n := replace(d, 'fn_chain_overview(p_from date, p_to date)', 'fn_chain_overview(p_from date, p_to date, p_scope uuid DEFAULT NULL::uuid)');
  n := replace(n, $r$where x.status = 'active' and public.can_manage_outlet(x.id) order by$r$, $r$where x.id = any(public._scope_ids(p_scope)) order by$r$);
  if position('_scope_ids' in n) = 0 or position('p_scope uuid' in n) = 0 then raise exception 'không vá được fn_chain_overview'; end if;
  drop function public.fn_chain_overview(date, date);
  execute n;

  -- Hạn dùng
  d := pg_get_functiondef('public.fn_expiry_board(date)'::regprocedure);
  n := replace(d, 'fn_expiry_board(p_date date DEFAULT NULL::date)', 'fn_expiry_board(p_date date DEFAULT NULL::date, p_scope uuid DEFAULT NULL::uuid)');
  n := replace(n, $r$where o.sells_cooked and public.can_manage_outlet(o.id) and lot.sell_until$r$, $r$where o.sells_cooked and o.id = any(public._scope_ids(p_scope)) and lot.sell_until$r$);
  n := replace(n, $r$where k.model = 'KITCHEN' and public.can_manage_outlet(k.id)$r$, $r$where k.model = 'KITCHEN' and k.id = any(public._scope_ids(p_scope))$r$);
  n := replace(n, $r$where o.sells_cooked and public.can_manage_outlet(o.id)), '[]'::jsonb));$r$, $r$where o.sells_cooked and o.id = any(public._scope_ids(p_scope))), '[]'::jsonb));$r$);
  if position('can_manage_outlet' in n) > 0 or position('p_scope uuid' in n) = 0 then raise exception 'không vá được fn_expiry_board'; end if;
  drop function public.fn_expiry_board(date);
  execute n;

  -- Hao hụt
  d := pg_get_functiondef('public.fn_shrinkage(date, date, uuid)'::regprocedure);
  n := replace(d, 'fn_shrinkage(p_from date, p_to date, p_outlet uuid DEFAULT NULL::uuid)', 'fn_shrinkage(p_from date, p_to date, p_outlet uuid DEFAULT NULL::uuid, p_scope uuid DEFAULT NULL::uuid)');
  n := replace(n, $r$where x.status = 'active' and public.can_manage_outlet(x.id) and (p_outlet is null or x.id = p_outlet);$r$,
                  $r$where x.id = any(public._scope_ids(p_scope)) and (p_outlet is null or x.id = p_outlet);$r$);
  if position('_scope_ids' in n) = 0 or position('p_scope uuid' in n) = 0 then raise exception 'không vá được fn_shrinkage'; end if;
  drop function public.fn_shrinkage(date, date, uuid);
  execute n;

  -- Giá trị hàng tồn
  d := pg_get_functiondef('public.fn_stock_value(date)'::regprocedure);
  n := replace(d, 'fn_stock_value(p_date date DEFAULT NULL::date)', 'fn_stock_value(p_date date DEFAULT NULL::date, p_scope uuid DEFAULT NULL::uuid)');
  n := replace(n, $r$from outlets x where x.status = 'active' and public.can_manage_outlet(x.id);$r$, $r$from outlets x where x.id = any(public._scope_ids(p_scope));$r$);
  if position('_scope_ids' in n) = 0 or position('p_scope uuid' in n) = 0 then raise exception 'không vá được fn_stock_value'; end if;
  drop function public.fn_stock_value(date);
  execute n;
end $mig$;

revoke all on function public.fn_chain_overview(date, date, uuid), public.fn_expiry_board(date, uuid), public.fn_shrinkage(date, date, uuid, uuid), public.fn_stock_value(date, uuid) from public, anon;
grant execute on function public.fn_chain_overview(date, date, uuid), public.fn_expiry_board(date, uuid), public.fn_shrinkage(date, date, uuid, uuid), public.fn_stock_value(date, uuid) to authenticated;
