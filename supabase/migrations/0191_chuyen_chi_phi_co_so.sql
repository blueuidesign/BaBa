-- 0191 · Chuyển khoản chi sang cơ sở khác (việc 9 Hà nhắn; Tùng duyệt C1–C6 22/12/2026 14:04; thiết kế CX01–CX09).
-- "Chi phí của ai" (outlet_id) tách khỏi "tiền lấy từ két nào" (till_outlet_id): mua hộ thì chi phí đổi nơi, két đã trả giữ nguyên.
-- C1 mọi cơ sở cùng cụm bếp · C2 chủ cả hai nơi, admin · C3 hai chi nhánh thì phải chọn két đã trả · C4 hàng đi cùng tiền, thiếu thì tồn âm
-- C5 giữ ngày, số tiền, người ghi, giờ ghi · C6 chỉ khoản ghi tay, vào bếp thì từ ngày bếp mở.

-- 1. Cột mới, không đổi nghĩa cột cũ
alter table public.expenses
  add column if not exists till_outlet_id uuid references public.outlets(id),
  add column if not exists moved_from_id uuid references public.expenses(id),
  add column if not exists moved_to_outlet_id uuid references public.outlets(id),
  add column if not exists moved_by uuid references public.profiles(id),
  add column if not exists moved_at timestamptz;
comment on column public.expenses.till_outlet_id is '0191: két của cơ sở nào đã trả khoản này. null = két của chính outlet_id.';
comment on column public.expenses.moved_from_id is '0191: khoản gốc ở cơ sở cũ trước khi chuyển sang đây.';
comment on column public.expenses.moved_to_outlet_id is '0191: ghi ở khoản cũ (đã hủy), khoản này đã chuyển sang cơ sở nào.';
create index if not exists expenses_till_outlet_date on public.expenses (till_outlet_id, spent_on) where till_outlet_id is not null;
create index if not exists expenses_moved_from on public.expenses (moved_from_id) where moved_from_id is not null;

-- 2. Chi từ két: tính theo két đã trả tiền, không theo cơ sở chịu chi phí
create or replace function public._shift_expense(p_outlet uuid, p_date date) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(e.amount_vnd), 0)::int from expenses e
   where e.spent_on = p_date and e.status = 'active'
     and ((e.outlet_id = p_outlet and e.till_outlet_id is null) or e.till_outlet_id = p_outlet)
     and public.in_till(e)
$$;

-- Tên từng khoản đã lấy từ két của cơ sở, gồm khoản đã chuyển sang nơi khác. Cần hàm vì RLS không cho nhân viên đọc khoản chi của cơ sở khác.
create or replace function public.fn_till_expenses(p_outlet uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền xem cơ sở này.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('name', coalesce(e.item_name, c.name, e.note, 'Khoản chi'), 'amount_vnd', e.amount_vnd,
                     'for_outlet', case when e.outlet_id <> p_outlet then o.name end) order by e.created_at, e.id)
      from expenses e join outlets o on o.id = e.outlet_id left join expense_categories c on c.id = e.category_id
     where e.spent_on = p_date and e.status = 'active'
       and ((e.outlet_id = p_outlet and e.till_outlet_id is null) or e.till_outlet_id = p_outlet)
       and public.in_till(e)), '[]'::jsonb);
end $$;
revoke execute on function public.fn_till_expenses(uuid, date) from public, anon;
grant execute on function public.fn_till_expenses(uuid, date) to authenticated;

-- 3. Cột tính sẵn cho màn Chi phí: chuyển từ đâu, sang đâu, két nơi nào trả (chỉ tên cơ sở). Đọc: select('*,in_till,move:expense_move')
create or replace function public.expense_move(e public.expenses) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when e.moved_from_id is null and e.moved_to_outlet_id is null and e.till_outlet_id is null then null else jsonb_build_object(
    'from', (select o.name from expenses x join outlets o on o.id = x.outlet_id where x.id = e.moved_from_id),
    'to', (select o.name from outlets o where o.id = e.moved_to_outlet_id),
    'till', (select o.name from outlets o where o.id = e.till_outlet_id),
    'by', case when e.moved_by is not null then public._person_label(e.moved_by) end,
    'at', e.moved_at) end
$$;
revoke execute on function public.expense_move(public.expenses) from public, anon;
grant execute on function public.expense_move(public.expenses) to authenticated;

-- 4. Cụm bếp của một cơ sở: bếp là chính nó, chi nhánh là bếp cấp hàng
create or replace function public._outlet_cluster(p_outlet uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case when o.model = 'KITCHEN' then o.id else o.kitchen_id end from outlets o where o.id = p_outlet
$$;
revoke execute on function public._outlet_cluster(uuid) from public, anon, authenticated;

-- Vì sao chưa chuyển được khoản này sang cơ sở đó; null = chuyển được
create or replace function public._expense_move_block(v public.expenses, p_to uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare t outlets;
begin
  select * into t from outlets where id = p_to;
  if t.id is null or t.id = v.outlet_id or t.status = 'closed'
     or public._outlet_cluster(p_to) is null or public._outlet_cluster(p_to) is distinct from public._outlet_cluster(v.outlet_id) then
    return 'Chỉ chuyển được giữa các cơ sở cùng một bếp.';
  end if;
  if t.model = 'KITCHEN' and v.spent_on < coalesce(t.opened_at, (t.created_at at time zone 'Asia/Ho_Chi_Minh')::date) then
    return format('%s mở từ %s, sau ngày chi nên không nhận được khoản này.', t.name, to_char(coalesce(t.opened_at, (t.created_at at time zone 'Asia/Ho_Chi_Minh')::date), 'DD/MM/YYYY'));
  end if;
  return null;
end $$;
revoke execute on function public._expense_move_block(public.expenses, uuid) from public, anon, authenticated;

-- 5. Thông tin để hiện màn chuyển: nơi nhận, chi phí ngày đó và tồn kho hai nơi (chỉ đọc)
create or replace function public.fn_expense_move_info(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v expenses; v_till uuid; v_src text;
begin
  select * into v from expenses where id = p_id;
  if v.id is null or not public.can_manage_outlet(v.outlet_id) then raise exception 'Không tìm thấy khoản chi' using errcode = '42501'; end if;
  v_src := case when public.in_till(v) then 'till' else 'outside' end;
  v_till := coalesce(v.till_outlet_id, v.outlet_id);
  if v.source <> 'manual' or v.status <> 'active' or not public.can_manage_outlet(v_till) then
    return jsonb_build_object('targets', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'src', v_src,
    'till', case when v_src = 'till' then (select jsonb_build_object('id', o.id, 'name', o.name) from outlets o where o.id = v_till) end,
    'day_total', (select coalesce(sum(e.amount_vnd), 0) from expenses e where e.outlet_id = v.outlet_id and e.spent_on = v.spent_on and e.status = 'active'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'unit', i.unit, 'qty', l.qty,
                         'stock', (select coalesce(sum(m.qty_delta), 0) from stock_movements m where m.outlet_id = v.outlet_id and m.ingredient_id = i.id)) order by i.name)
                from (select pl.ingredient_id, sum(pl.qty) as qty from purchase_lines pl join purchases pu on pu.id = pl.purchase_id
                       where pu.id = v.purchase_id and pu.status = 'posted' group by 1) l join ingredients i on i.id = l.ingredient_id), '[]'::jsonb),
    'targets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'kitchen', o.model = 'KITCHEN',
                         'block', public._expense_move_block(v, o.id),
                         'day_total', (select coalesce(sum(e.amount_vnd), 0) from expenses e where e.outlet_id = o.id and e.spent_on = v.spent_on and e.status = 'active'),
                         'stock', (select coalesce(jsonb_object_agg(x.ingredient_id, x.q), '{}'::jsonb)
                                     from (select l.ingredient_id, coalesce((select sum(m.qty_delta) from stock_movements m where m.outlet_id = o.id and m.ingredient_id = l.ingredient_id), 0) q
                                             from (select distinct ingredient_id from purchase_lines where purchase_id = v.purchase_id) l) x))
                         order by (o.model = 'KITCHEN') desc, o.name)
                from outlets o where o.id <> v.outlet_id and o.status <> 'closed' and public.can_manage_outlet(o.id)
                 and public._outlet_cluster(o.id) = public._outlet_cluster(v.outlet_id)), '[]'::jsonb));
end $$;
revoke execute on function public.fn_expense_move_info(uuid) from public, anon;
grant execute on function public.fn_expense_move_info(uuid) to authenticated;

-- 6. Chuyển: hủy khoản cũ bằng bản đảo (và phiếu nhập kèm), ghi khoản mới ở nơi nhận
create or replace function public.fn_move_expense(p_id uuid, p_to uuid, p_reason text, p_client_id uuid, p_till uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v expenses; pu purchases; v_id uuid; v_pur uuid; v_src text; v_cur uuid; v_till uuid; v_block text; v_r jsonb; v_to text; v_reason text := trim(coalesce(p_reason, ''));
begin
  if p_client_id is not null then
    select id into v_id from expenses where client_id = p_client_id and moved_from_id = p_id;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  select * into v from expenses where id = p_id for update;
  if v.id is null or not public.can_manage_outlet(v.outlet_id) then raise exception 'Không tìm thấy khoản chi' using errcode = '42501'; end if;
  if not public.can_manage_outlet(p_to) then raise exception 'Bạn phải là chủ của cả hai cơ sở mới chuyển được khoản chi.' using errcode = '42501'; end if;
  if v.status <> 'active' then raise exception 'Khoản chi này đã được sửa, chuyển hoặc hủy. Tải lại màn Chi phí để xem bản mới.' using errcode = 'P0001'; end if;
  if v.source <> 'manual' then raise exception 'Chỉ chuyển được khoản chi ghi tay. Khoản này tự ghi từ phiếu nhập hoặc từ file cũ.' using errcode = 'P0001'; end if;
  if v_reason = '' then raise exception 'Chọn lý do chuyển.' using errcode = 'P0001'; end if;
  v_block := public._expense_move_block(v, p_to);
  if v_block is not null then raise exception '%', v_block using errcode = 'P0001'; end if;
  select name into v_to from outlets where id = p_to;

  -- Két đã trả tiền (C3). Sang bếp: giữ két cũ. Sang chi nhánh khác có két riêng: phải chọn két cũ hoặc két nơi nhận.
  v_src := case when public.in_till(v) then 'till' else 'outside' end;
  v_cur := coalesce(v.till_outlet_id, v.outlet_id);
  if v_src = 'till' then
    if not public.can_manage_outlet(v_cur) then raise exception 'Khoản này lấy từ két của cơ sở bạn không quản lý, nên bạn chưa chuyển được.' using errcode = '42501'; end if;
    if v_cur = p_to or (select model from outlets where id = p_to) = 'KITCHEN' then v_till := v_cur;
    elsif p_till is null then raise exception 'Chọn tiền đã lấy từ két nào.' using errcode = 'P0001';
    elsif p_till in (v_cur, p_to) then v_till := p_till;
    else raise exception 'Két được chọn không thuộc hai cơ sở này.' using errcode = 'P0001'; end if;
  end if;

  if v.purchase_id is not null then select * into pu from purchases where id = v.purchase_id and status = 'posted'; end if;
  v_r := public.fn_reverse_expense(p_id, format('Chuyển sang %s: %s', v_to, v_reason));
  update expenses set moved_to_outlet_id = p_to where id = p_id;

  -- Hàng đã cộng kho đi cùng tiền (C4). Nơi chuyển đi thiếu hàng thì tồn thành âm, không chặn (Tùng 22/12 14:04).
  if pu.id is not null then
    v_pur := (public.fn_post_purchase(jsonb_build_object(
      'outlet_id', p_to, 'business_date', pu.business_date, 'total_vnd', pu.total_vnd, 'skip_expense', true, 'cash_source', v_src,
      'supplier_id', pu.supplier_id, 'receipt_url', pu.receipt_url, 'note', pu.note,
      'lines', (select jsonb_agg(jsonb_build_object('ingredient_id', l.ingredient_id, 'qty', l.qty, 'unit_cost_vnd', l.unit_cost_vnd, 'expires_at', l.expires_at) order by l.id)
                  from purchase_lines l where l.purchase_id = pu.id))) ->> 'id')::uuid;
    update purchases set created_by = pu.created_by, purchased_at = pu.purchased_at where id = v_pur;
  end if;

  insert into expenses (outlet_id, client_id, spent_on, category, amount_vnd, note, source, category_id, item_name, ingredient_id, qty, purchase_id,
                        period_from, period_to, created_by, created_at, cash_source, till_outlet_id, moved_from_id, moved_by, moved_at)
  values (p_to, p_client_id, v.spent_on, v.category, v.amount_vnd, v.note, 'manual', v.category_id, v.item_name, v.ingredient_id, v.qty, v_pur,
          v.period_from, v.period_to, v.created_by, v.created_at, v_src, nullif(v_till, p_to), p_id, auth.uid(), now())
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'purchase_id', v_pur, 'negative_stock', v_r->'negative_stock');
end $$;
revoke execute on function public.fn_move_expense(uuid, uuid, text, uuid, uuid) from public, anon;
grant execute on function public.fn_move_expense(uuid, uuid, text, uuid, uuid) to authenticated;

-- 7. Khoản đã chuyển mà két nơi khác trả: sửa, hủy thì két nơi đó đổi theo, nên người sửa phải quản lý cả nơi đó; sửa xong vẫn giữ két đã trả.
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public.fn_reverse_expense_inner(uuid,text)'::regprocedure) into d;
  n := replace(d, 'if v.status <> ''active'' then return null; end if;', 'if v.status <> ''active'' then return null; end if;
  if v.till_outlet_id is not null and not public.can_manage_outlet(v.till_outlet_id) then
    raise exception ''Khoản này lấy từ két của cơ sở khác. Chủ của cả hai cơ sở mới sửa, hủy được.'' using errcode = ''42501'';
  end if;');
  if n = d then raise exception 'không vá được fn_reverse_expense_inner (0191)'; end if;
  execute n;

  select pg_get_functiondef('public.fn_edit_expense(uuid,jsonb)'::regprocedure) into d;
  n := replace(d, '  return v_new || jsonb_build_object(''negative_stock''', '  if v.moved_from_id is not null then
    update expenses set moved_from_id = v.moved_from_id, moved_by = v.moved_by, moved_at = v.moved_at,
           till_outlet_id = case when cash_source = ''till'' then v.till_outlet_id end where id = (v_new->>''id'')::uuid;
  end if;
  return v_new || jsonb_build_object(''negative_stock''');
  if n = d then raise exception 'không vá được fn_edit_expense (0191)'; end if;
  execute n;

  select pg_get_functiondef('public.fn_edit_purchase(uuid,text,jsonb)'::regprocedure) into d;
  n := replace(d, 'replaces_id, created_by, cash_source)
    select', 'replaces_id, created_by, cash_source, moved_from_id, moved_by, moved_at, till_outlet_id)
    select');
  n := replace(n, 'auth.uid(), (select cash_source from purchases where id = v_new_id);', 'auth.uid(), (select cash_source from purchases where id = v_new_id),
           v_exp.moved_from_id, v_exp.moved_by, v_exp.moved_at,
           case when (select cash_source from purchases where id = v_new_id) = ''till'' then v_exp.till_outlet_id end;');
  if n = d or n not like '%v_exp.till_outlet_id end;%' or n not like '%moved_at, till_outlet_id)%' then raise exception 'không vá được fn_edit_purchase (0191)'; end if;
  execute n;

  select pg_get_functiondef('public.fn_history_detail(text,uuid)'::regprocedure) into d;
  n := replace(d, '''replaces'', e.replaces_id,', '''replaces'', e.replaces_id, ''move'', public.expense_move(e), ''moved_from_id'', e.moved_from_id,
      ''moved_into'', (select x.id from expenses x where x.moved_from_id = e.id and x.replaces_id is null order by x.moved_at limit 1),');
  if n = d then raise exception 'không vá được fn_history_detail (0191)'; end if;
  execute n;
end $$;
notify pgrst, 'reload schema';
