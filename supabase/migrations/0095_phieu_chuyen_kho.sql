-- 0095 · Phiếu chuyển kho giữa bếp và chi nhánh (đợt 1 của Bếp chính; thiết kế BC06–BC09, CN02–CN03)
-- Nguồn: biên bản 08/12/2026 (Tùng và Hà), mục 1, 4, 13, 19; Tùng 08/12 16:41 "Đồ nấu hôm nay bán hết ngày kia, tạm thời vậy".
--   · Bếp cân, lập phiếu giao; chi nhánh xác nhận trên phiếu thì hàng vào kho chi nhánh.
--   · Chi nhánh cân lại được; khác số bếp giao thì chủ chốt số nào là chuẩn. Trong lúc chờ, kho ghi theo số của bếp.
--   · Phiếu giao là phiếu chuyển kho: giao được đồ đã nấu, hạt gốc, bột, syrup, vật tư. Chiều ngược (trả về bếp) dùng cùng loại phiếu.
-- Sổ chỉ thêm: phiếu, dòng phiếu không sửa; mỗi bước là một dòng trong stock_transfer_events.
-- Tác động kho: gửi thì kho nơi gửi trừ (transfer_out); nhận thì kho nơi nhận cộng theo số trên phiếu (transfer_in);
--   chủ chốt lấy số nơi nhận thì kho nơi nhận chỉnh phần lệch (transfer_adjust); hủy phiếu chưa nhận thì kho nơi gửi cộng lại (reversal).

alter table public.stock_movements drop constraint if exists stock_movements_reason_check;
alter table public.stock_movements add constraint stock_movements_reason_check check (reason in
  ('purchase','cook','cook_packaging','batch_in','batch_use','sale_packaging','count_adjust','waste','reversal',
   'transfer_out','transfer_in','transfer_adjust'));

-- Số ngày bán được của đồ đã nấu, tính sau ngày nấu (tạm 2: nấu hôm nay bán hết ngày kia). Dùng chung cả tổ chức, sửa được.
create table if not exists public.org_kitchen_settings (
  org_id uuid primary key references public.orgs(id),
  cooked_sell_days integer not null default 2 check (cooked_sell_days >= 0),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
alter table public.org_kitchen_settings enable row level security;
create policy org_kitchen_settings_read on public.org_kitchen_settings for select to authenticated using (true);

create table if not exists public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  code text not null,
  from_outlet uuid not null references public.outlets(id),
  to_outlet uuid not null references public.outlets(id),
  business_date date not null,
  note text,
  client_id uuid unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  check (from_outlet <> to_outlet),
  unique (from_outlet, code)
);
create index if not exists stock_transfers_to on public.stock_transfers (to_outlet, created_at desc);
create index if not exists stock_transfers_from on public.stock_transfers (from_outlet, created_at desc);

create table if not exists public.stock_transfer_lines (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers(id),
  line_no integer not null,
  ingredient_id uuid not null references public.ingredients(id),
  qty numeric not null check (qty > 0),
  cooked_on date,
  unique (transfer_id, line_no)
);

-- kind: sent (lập và gửi), received (nơi nhận xác nhận), reweighed (nơi nhận cân lại một dòng khác số phiếu),
--       resolved (chủ chốt một dòng), cancelled (hủy phiếu chưa nhận)
create table if not exists public.stock_transfer_events (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  transfer_id uuid not null references public.stock_transfers(id),
  line_id uuid references public.stock_transfer_lines(id),
  kind text not null check (kind in ('sent', 'received', 'reweighed', 'resolved', 'cancelled')),
  qty numeric,
  chosen text check (chosen in ('sender', 'receiver')),
  note text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists stock_transfer_events_t on public.stock_transfer_events (transfer_id, seq);

alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_lines enable row level security;
alter table public.stock_transfer_events enable row level security;
create policy stock_transfers_read on public.stock_transfers for select to authenticated
  using (public.can_access_outlet(from_outlet) or public.can_access_outlet(to_outlet));
create policy stock_transfer_lines_read on public.stock_transfer_lines for select to authenticated
  using (exists (select 1 from public.stock_transfers t where t.id = transfer_id and (public.can_access_outlet(t.from_outlet) or public.can_access_outlet(t.to_outlet))));
create policy stock_transfer_events_read on public.stock_transfer_events for select to authenticated
  using (exists (select 1 from public.stock_transfers t where t.id = transfer_id and (public.can_access_outlet(t.from_outlet) or public.can_access_outlet(t.to_outlet))));

-- Trạng thái phiếu, suy ra từ các bước: cancelled, sent (đang giao), disputed (đã nhận, còn dòng chờ chủ chốt), received
create or replace function public._transfer_state(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from stock_transfer_events where transfer_id = p_id and kind = 'cancelled') then 'cancelled'
    when not exists (select 1 from stock_transfer_events where transfer_id = p_id and kind = 'received') then 'sent'
    when exists (select 1 from stock_transfer_events w where w.transfer_id = p_id and w.kind = 'reweighed'
                   and not exists (select 1 from stock_transfer_events r where r.line_id = w.line_id and r.kind = 'resolved')) then 'disputed'
    else 'received' end
$$;
revoke all on function public._transfer_state(uuid) from public, anon, authenticated;

-- Nơi nhận có thể chọn khi lập phiếu: mọi cơ sở khác trong cùng tổ chức (người lập không cần có quyền ở nơi nhận)
create or replace function public.fn_transfer_targets(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'model', o.model) order by (o.model = 'KITCHEN') desc, o.name)
    from outlets o where o.org_id = (select org_id from outlets where id = p_outlet) and o.id <> p_outlet), '[]'::jsonb);
end $$;

-- Lập và gửi phiếu: kho nơi gửi trừ ngay. p: from_outlet, to_outlet, client_id, note, lines [{ingredient_id, qty, cooked_on}]
create or replace function public.fn_send_transfer(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_from uuid := (p->>'from_outlet')::uuid; v_to uuid := (p->>'to_outlet')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_lines jsonb := coalesce(p->'lines', '[]'::jsonb); v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_org uuid; v_id uuid; v_code text; v_n int; v_date date := public.vn_today(); x jsonb; v_i int := 0; v_ing uuid; v_qty numeric;
begin
  if auth.uid() is null or not public.can_access_outlet(v_from) then raise exception 'Bạn không có quyền lập phiếu ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id, code into v_id, v_code from stock_transfers where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'code', v_code, 'duplicate', true); end if;
  end if;
  select org_id into v_org from outlets where id = v_from;
  if v_to is null or v_to = v_from or not exists (select 1 from outlets where id = v_to and org_id = v_org) then raise exception 'Chọn nơi nhận là một cơ sở khác trong chuỗi'; end if;
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then raise exception 'Phiếu chưa có dòng hàng nào'; end if;

  perform pg_advisory_xact_lock(hashtext('transfer-' || v_from::text));
  select count(*) + 1 into v_n from stock_transfers where from_outlet = v_from and business_date = v_date;
  v_code := 'PG-' || to_char(v_date, 'DDMM') || '-' || lpad(v_n::text, 2, '0');
  insert into stock_transfers (org_id, code, from_outlet, to_outlet, business_date, note, client_id, created_by)
  values (v_org, v_code, v_from, v_to, v_date, left(v_note, 200), v_client, auth.uid()) returning id into v_id;

  for x in select * from jsonb_array_elements(v_lines) loop
    v_i := v_i + 1;
    v_ing := (x->>'ingredient_id')::uuid; v_qty := (x->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then raise exception 'Dòng % chưa có số lượng. Chỉ nhập số dương.', v_i; end if;
    if not exists (select 1 from ingredients where id = v_ing and org_id = v_org) then raise exception 'Dòng % có mặt hàng không thuộc danh mục', v_i; end if;
    insert into stock_transfer_lines (transfer_id, line_no, ingredient_id, qty, cooked_on) values (v_id, v_i, v_ing, v_qty, nullif(x->>'cooked_on', '')::date);
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
    values (v_from, v_ing, -v_qty, 'transfer_out', 'stock_transfers', v_id, v_date, auth.uid());
  end loop;
  insert into stock_transfer_events (transfer_id, kind, note, created_by) values (v_id, 'sent', v_note, auth.uid());
  perform public._notify(v_to, 'info', 'info',
    (select name from outlets where id = v_from) || ' gửi hàng · ' || v_code,
    v_i || ' dòng hàng · ' || public._person_label(auth.uid()) || ' lập · bấm để kiểm và nhận', '/giao-hang/' || v_id, 'transfer-sent-' || v_id, 'all');
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

-- Nơi nhận xác nhận. p: transfer_id, checks [{line_id, qty}] là các dòng đã cân lại (bỏ qua dòng để nguyên).
-- Kho nơi nhận cộng theo số trên phiếu; dòng cân lại khác số phiếu thì chờ chủ chốt.
create or replace function public.fn_receive_transfer(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p->>'transfer_id')::uuid; t stock_transfers; l record; x jsonb; v_q numeric; v_diff int := 0; v_keep int; v_exp date;
begin
  select * into t from stock_transfers where id = v_id for update;
  if t.id is null or auth.uid() is null or not public.can_access_outlet(t.to_outlet) then raise exception 'Chỉ người ở cơ sở nhận mới xác nhận được phiếu này' using errcode = '42501'; end if;
  if public._transfer_state(v_id) <> 'sent' then raise exception 'Phiếu này đã được nhận hoặc đã hủy'; end if;
  select coalesce((select cooked_sell_days from org_kitchen_settings where org_id = t.org_id), 2) into v_keep;
  for l in select * from stock_transfer_lines where transfer_id = v_id order by line_no loop
    v_exp := case when l.cooked_on is not null then l.cooked_on + v_keep end;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, expires_at, created_by)
    values (t.to_outlet, l.ingredient_id, l.qty, 'transfer_in', 'stock_transfers', v_id, public.vn_today(), v_exp, auth.uid());
  end loop;
  insert into stock_transfer_events (transfer_id, kind, note, created_by) values (v_id, 'received', nullif(btrim(coalesce(p->>'note', '')), ''), auth.uid());
  for x in select * from jsonb_array_elements(coalesce(p->'checks', '[]'::jsonb)) loop
    v_q := (x->>'qty')::numeric;
    select * into l from stock_transfer_lines where id = (x->>'line_id')::uuid and transfer_id = v_id;
    if l.id is null then raise exception 'Dòng cân lại không thuộc phiếu này'; end if;
    if v_q is null or v_q < 0 then raise exception 'Số cân lại phải là số dương'; end if;
    if v_q <> l.qty then
      insert into stock_transfer_events (transfer_id, line_id, kind, qty, created_by) values (v_id, l.id, 'reweighed', v_q, auth.uid());
      v_diff := v_diff + 1;
    end if;
  end loop;
  perform public._notify(t.from_outlet, 'info', case when v_diff > 0 then 'warn' else 'ok' end,
    (select name from outlets where id = t.to_outlet) || ' đã nhận ' || t.code,
    public._person_label(auth.uid()) || case when v_diff > 0 then ' cân lại khác ' || v_diff || ' dòng · chờ chủ chốt' else ' xác nhận đủ' end,
    '/giao-hang/' || v_id, 'transfer-recv-' || v_id, 'all');
  if v_diff > 0 then
    perform public._notify(t.to_outlet, 'info', 'warn', 'Cần chốt khối lượng · ' || t.code,
      v_diff || ' dòng chi nhánh cân lại khác số trên phiếu · chọn số nào là chuẩn', '/giao-hang/' || v_id, 'transfer-dispute-' || v_id, 'managers');
  end if;
  return jsonb_build_object('id', v_id, 'reweighed', v_diff);
end $$;

-- Chủ chốt một dòng cân lại. p: line_id, chosen ('sender' giữ số phiếu | 'receiver' lấy số nơi nhận), note
create or replace function public.fn_resolve_transfer_line(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_line uuid := (p->>'line_id')::uuid; v_chosen text := p->>'chosen'; l stock_transfer_lines; t stock_transfers; w stock_transfer_events;
begin
  select * into l from stock_transfer_lines where id = v_line;
  select * into t from stock_transfers where id = l.transfer_id for update;
  if t.id is null or auth.uid() is null or not (public.can_manage_outlet(t.from_outlet) or public.can_manage_outlet(t.to_outlet)) then
    raise exception 'Chỉ chủ cơ sở chốt được khối lượng' using errcode = '42501';
  end if;
  if v_chosen is null or v_chosen not in ('sender', 'receiver') then raise exception 'Chọn lấy số trên phiếu hay số chi nhánh cân'; end if;
  select * into w from stock_transfer_events where line_id = v_line and kind = 'reweighed' order by seq desc limit 1;
  if w.id is null then raise exception 'Dòng này không có số cân lại nào để chốt'; end if;
  if exists (select 1 from stock_transfer_events where line_id = v_line and kind = 'resolved') then raise exception 'Dòng này đã chốt rồi'; end if;
  insert into stock_transfer_events (transfer_id, line_id, kind, qty, chosen, note, created_by)
  values (t.id, v_line, 'resolved', case when v_chosen = 'receiver' then w.qty else l.qty end, v_chosen, nullif(btrim(coalesce(p->>'note', '')), ''), auth.uid());
  if v_chosen = 'receiver' then
    -- Lấy số nơi nhận: kho nơi nhận chỉnh về đúng số đã cân; phần lệch là hao hụt chênh lệch của nơi gửi
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
    values (t.to_outlet, l.ingredient_id, w.qty - l.qty, 'transfer_adjust', 'stock_transfers', t.id, public.vn_today(), auth.uid());
  end if;
  return jsonb_build_object('transfer_id', t.id, 'state', public._transfer_state(t.id));
end $$;

-- Hủy phiếu chưa nhận: kho nơi gửi cộng lại. Phải có lý do.
create or replace function public.fn_cancel_transfer(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p->>'transfer_id')::uuid; v_note text := btrim(coalesce(p->>'note', '')); t stock_transfers; l record;
begin
  select * into t from stock_transfers where id = v_id for update;
  if t.id is null or auth.uid() is null or not (t.created_by = auth.uid() or public.can_manage_outlet(t.from_outlet)) then
    raise exception 'Chỉ người lập phiếu hoặc chủ cơ sở gửi mới hủy được phiếu' using errcode = '42501';
  end if;
  if public._transfer_state(v_id) <> 'sent' then raise exception 'Phiếu đã được nhận nên không hủy được. Cần trả hàng thì lập phiếu chiều ngược lại.'; end if;
  if v_note = '' then raise exception 'Cần ghi lý do hủy phiếu'; end if;
  for l in select * from stock_transfer_lines where transfer_id = v_id loop
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
    values (t.from_outlet, l.ingredient_id, l.qty, 'reversal', 'stock_transfers', v_id, public.vn_today(), auth.uid());
  end loop;
  insert into stock_transfer_events (transfer_id, kind, note, created_by) values (v_id, 'cancelled', v_note, auth.uid());
  perform public._notify(t.to_outlet, 'info', 'info', 'Phiếu ' || t.code || ' đã hủy', public._person_label(auth.uid()) || ': "' || v_note || '"', '/giao-hang/' || v_id, 'transfer-cancel-' || v_id, 'all');
  return jsonb_build_object('id', v_id);
end $$;

-- Danh sách phiếu có liên quan tới một cơ sở (gửi đi hoặc nhận về), kèm dòng hàng và lịch sử
create or replace function public.fn_stock_transfers(p_outlet uuid, p_since date default null, p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'code', t.code, 'business_date', t.business_date, 'note', t.note, 'created_at', t.created_at, 'created_by', public._person_label(t.created_by),
      'from_outlet', t.from_outlet, 'from_name', fo.name, 'to_outlet', t.to_outlet, 'to_name', tt.name,
      'direction', case when t.from_outlet = p_outlet then 'out' else 'in' end,
      'state', public._transfer_state(t.id),
      'can_resolve', public.can_manage_outlet(t.from_outlet) or public.can_manage_outlet(t.to_outlet),
      'can_cancel', t.created_by = auth.uid() or public.can_manage_outlet(t.from_outlet),
      'lines', (select jsonb_agg(jsonb_build_object('id', l.id, 'ingredient_id', l.ingredient_id, 'name', i.name, 'unit', i.unit, 'qty', l.qty, 'cooked_on', l.cooked_on,
                  'reweighed', (select w.qty from stock_transfer_events w where w.line_id = l.id and w.kind = 'reweighed' order by w.seq desc limit 1),
                  'chosen', (select r.chosen from stock_transfer_events r where r.line_id = l.id and r.kind = 'resolved' limit 1),
                  'final_qty', coalesce((select r.qty from stock_transfer_events r where r.line_id = l.id and r.kind = 'resolved' limit 1), l.qty)) order by l.line_no)
                from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id where l.transfer_id = t.id),
      'events', (select jsonb_agg(jsonb_build_object('kind', e.kind, 'at', e.created_at, 'by', public._person_label(e.created_by), 'note', e.note, 'qty', e.qty, 'chosen', e.chosen,
                  'line', (select i.name from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id where l.id = e.line_id)) order by e.seq)
                from stock_transfer_events e where e.transfer_id = t.id)
    ) order by t.created_at desc)
    from stock_transfers t join outlets fo on fo.id = t.from_outlet join outlets tt on tt.id = t.to_outlet
    where (t.from_outlet = p_outlet or t.to_outlet = p_outlet)
      and (p_id is null or t.id = p_id)
      and (p_id is not null or t.business_date >= coalesce(p_since, public.vn_today() - 30))), '[]'::jsonb);
end $$;

revoke all on function public.fn_transfer_targets(uuid), public.fn_send_transfer(jsonb), public.fn_receive_transfer(jsonb), public.fn_resolve_transfer_line(jsonb),
  public.fn_cancel_transfer(jsonb), public.fn_stock_transfers(uuid, date, uuid) from public, anon;
grant execute on function public.fn_transfer_targets(uuid), public.fn_send_transfer(jsonb), public.fn_receive_transfer(jsonb), public.fn_resolve_transfer_line(jsonb),
  public.fn_cancel_transfer(jsonb), public.fn_stock_transfers(uuid, date, uuid) to authenticated;
