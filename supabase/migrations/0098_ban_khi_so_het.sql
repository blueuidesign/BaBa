-- 0098 · Màn Bán ở chi nhánh dùng bếp: nhãn sắp hết, hết nguyên liệu; ghi lại lần bán khi sổ hết hoặc khi chưa nhận hàng (thiết kế CN04–CN06)
-- Nguồn: biên bản 08/12/2026 mục 5, 6 (Tùng và Hà): chưa xác nhận nhận hàng mà bán thì cảnh báo, có hộp thoại xác nhận, lưu lịch sử;
--   sổ hết nguyên liệu vẫn cho bán, màn Bán cảnh báo. Mục 2: mức giao mỗi món 3 ly một ngày (dùng làm mốc "sắp hết", sửa được).
-- Không chặn bán. Chỉ tính những mặt hàng đã nấu mà chi nhánh đã từng nhận qua phiếu giao: bếp chưa giao lần nào thì sổ âm là chuyện
--   đã biết (Tùng 08/12 18:21), app không hỏi lý do.

alter table public.org_kitchen_settings add column if not exists low_cups integer not null default 3 check (low_cups >= 0);

-- kind: out_of_stock (bán món mà sổ không đủ nguyên liệu), not_received (bán khi có phiếu giao chưa nhận)
create table if not exists public.stock_out_sales (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  business_date date not null,
  kind text not null check (kind in ('out_of_stock', 'not_received')),
  ingredient_id uuid references public.ingredients(id),
  product_id uuid references public.products(id),
  transfer_id uuid references public.stock_transfers(id),
  on_hand numeric,
  reason text not null check (btrim(reason) <> ''),
  note text,
  client_id uuid unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists stock_out_sales_day on public.stock_out_sales (outlet_id, business_date);
alter table public.stock_out_sales enable row level security;
create policy stock_out_sales_read on public.stock_out_sales for select to authenticated using (public.can_access_outlet(outlet_id));

-- Màn Bán hỏi: mỗi món còn làm được mấy ly theo sổ đồ đã nấu, nguyên liệu nào đang thiếu, phiếu nào chưa nhận
create or replace function public.fn_sale_availability(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o outlets; v_today date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into o from outlets where id = p_outlet;
  if not o.sells_cooked then return jsonb_build_object('enabled', false); end if;
  return jsonb_build_object(
    'enabled', true,
    'low_cups', coalesce((select low_cups from org_kitchen_settings where org_id = o.org_id), 3),
    'pending', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'from_name', fo.name, 'created_at', t.created_at,
                 'lines', (select count(*) from stock_transfer_lines l where l.transfer_id = t.id)) order by t.created_at)
               from stock_transfers t join outlets fo on fo.id = t.from_outlet
               where t.to_outlet = p_outlet and public._transfer_state(t.id) = 'sent'), '[]'::jsonb),
    'pending_acked', exists (select 1 from stock_out_sales where outlet_id = p_outlet and business_date = v_today and kind = 'not_received'),
    'asked', coalesce((select jsonb_agg(distinct ingredient_id) from stock_out_sales
               where outlet_id = p_outlet and business_date = v_today and kind = 'out_of_stock' and ingredient_id is not null), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('product_id', q.product_id, 'cups', q.cups, 'ingredient_id', q.ingredient_id,
                 'name', q.name, 'need', q.need, 'on_hand', q.on_hand)) from (
        select distinct on (om.product_id) om.product_id, floor(greatest(st.q, 0) / ri.qty)::int as cups, c.id as ingredient_id, raw.name, ri.qty as need, st.q as on_hand
          from outlet_menu om
          join recipe_items ri on ri.recipe_id = public.current_recipe(om.product_id, v_today)
          join ingredients raw on raw.id = ri.ingredient_id and raw.cooked_at_kitchen
          join ingredients c on c.cooked_of = raw.id
          cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id) st
         where om.outlet_id = p_outlet and om.enabled
           and exists (select 1 from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = c.id and m.reason = 'transfer_in')
         order by om.product_id, floor(greatest(st.q, 0) / ri.qty), raw.name) q), '[]'::jsonb));
end $$;

-- Ghi lại một lần bán khi sổ hết nguyên liệu hoặc khi chưa nhận hàng, và báo chủ. p: outlet_id, kind, ingredient_id, product_id, transfer_id, on_hand, reason, note, client_id
create or replace function public.fn_log_stock_out_sale(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid; v_kind text := p->>'kind'; v_reason text := btrim(coalesce(p->>'reason', ''));
  v_client uuid := nullif(p->>'client_id', '')::uuid; v_ing uuid := nullif(p->>'ingredient_id', '')::uuid; v_prod uuid := nullif(p->>'product_id', '')::uuid;
  v_tr uuid := nullif(p->>'transfer_id', '')::uuid; v_note text := nullif(btrim(coalesce(p->>'note', '')), ''); v_id uuid; v_today date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from stock_out_sales where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_kind is null or v_kind not in ('out_of_stock', 'not_received') then raise exception 'Thiếu loại ghi nhận'; end if;
  if v_reason = '' then raise exception 'Cần chọn lý do'; end if;
  if v_kind = 'out_of_stock' and v_ing is null then raise exception 'Thiếu nguyên liệu đang hết'; end if;
  insert into stock_out_sales (outlet_id, business_date, kind, ingredient_id, product_id, transfer_id, on_hand, reason, note, client_id, created_by)
  values (v_outlet, v_today, v_kind, v_ing, v_prod, v_tr, nullif(p->>'on_hand', '')::numeric, left(v_reason, 120), left(v_note, 200), v_client, auth.uid())
  returning id into v_id;
  if v_kind = 'out_of_stock' then
    perform public._notify(v_outlet, 'info', 'warn',
      'Bán khi sổ hết ' || (select name from ingredients where id = v_ing),
      public._person_label(auth.uid()) || coalesce(' bán ' || (select short_name from products where id = v_prod), '') || ' · "' || v_reason || coalesce(': ' || v_note, '') || '"',
      '/kho', 'stock-out-' || v_outlet || '-' || v_ing || '-' || v_today, 'managers');
  else
    perform public._notify(v_outlet, 'info', 'warn', 'Bán khi chưa nhận hàng',
      public._person_label(auth.uid()) || ' bán trước khi xác nhận phiếu ' || coalesce((select code from stock_transfers where id = v_tr), 'giao'),
      '/giao-hang', 'not-received-' || v_outlet || '-' || v_today, 'managers');
  end if;
  return jsonb_build_object('id', v_id);
end $$;

revoke all on function public.fn_sale_availability(uuid), public.fn_log_stock_out_sale(jsonb) from public, anon;
grant execute on function public.fn_sale_availability(uuid), public.fn_log_stock_out_sale(jsonb) to authenticated;
