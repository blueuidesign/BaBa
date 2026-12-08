-- 0104 · Phiếu trả về bếp, đồ cấp đông, phiếu gắn kế hoạch, nhắc nhận hàng (thiết kế BC06, BC07, BC10, CN12)
-- Nguồn: biên bản 08/12/2026 (Tùng và Hà)
--   mục 10: "Đồ đã nấu đi kèm ngày nấu, … hết hạn thì thu hồi về bếp cấp đông. Đồ cấp đông để được cả tháng".
--   mục 19: phiếu giao là phiếu chuyển kho; mục 21: danh sách phiếu có mũi tên xanh dương giao đi, đỏ trả về vì hết hạn,
--           xanh lá trả về vì lý do khác. Tùng 08/12 16:41: đồ nấu hôm nay bán hết ngày kia (org_kitchen_settings.cooked_sell_days).
--   Thiết kế CN12: lưu Ghi cuối ngày thì app lập phiếu trả về bếp. BC10: bếp cân lại, xác nhận, hàng vào Đồ cấp đông.
-- Cách làm:
--   · stock_transfers.kind: deliver (giao đi), return_expired (trả về vì hết hạn), return_other (trả về vì lý do khác).
--     Không ghi kind thì tự suy: chi nhánh gửi về bếp là return_other, còn lại là deliver. Phiếu trả về có mã TV-, phiếu giao PG-.
--   · Đồ cấp đông là một mặt hàng riêng nối với mặt hàng đã nấu bằng ingredients.frozen_of, app tự tạo lần đầu cần.
--     Bếp nhận phiếu return_expired thì kho bếp cộng vào mặt hàng cấp đông, không cộng vào đồ đã nấu (không tính vào lượng có thể giao).
--     Chủ chốt lấy số bếp cân lại thì phần chỉnh cũng vào mặt hàng cấp đông.
--   · Ghi cuối ngày ở chi nhánh dùng bếp: mặt hàng đã nấu có lô mới nhất chi nhánh nhận đã hết hạn bán (ngày nấu + cooked_sell_days ≤ ngày ghi)
--     thì toàn bộ số vừa cân được trả về bếp đã giao lô đó, một phiếu cho mỗi bếp. Hoàn tác bản ghi cuối ngày thì hủy phiếu trả nếu bếp chưa nhận.
--   · Phiếu lập từ Chia hàng gắn plan_id để màn phiếu hiện "Đủ cho" theo kế hoạch.
--   · "Nhắc nhận hàng": người gửi bấm thì nơi nhận được thông báo, ghi thành một bước "reminded" trong lịch sử phiếu.

alter table public.stock_transfers add column if not exists kind text not null default 'deliver';
alter table public.stock_transfers add constraint stock_transfers_kind_check check (kind in ('deliver', 'return_expired', 'return_other'));
alter table public.stock_transfers add column if not exists plan_id uuid references public.delivery_plans(id);
-- Phiếu trả tự lập lúc ghi cuối ngày: nối với bản ghi cuối ngày để hoàn tác thì hủy theo
alter table public.stock_transfers add column if not exists day_end_id uuid references public.day_ends(id);

alter table public.stock_transfer_events drop constraint if exists stock_transfer_events_kind_check;
alter table public.stock_transfer_events add constraint stock_transfer_events_kind_check check (kind in ('sent', 'received', 'reweighed', 'resolved', 'cancelled', 'reminded'));

alter table public.ingredients add column if not exists frozen_of uuid references public.ingredients(id);
create unique index if not exists ingredients_frozen_of on public.ingredients (frozen_of) where frozen_of is not null;

-- Mặt hàng cấp đông của một mặt hàng đã nấu: tự tạo lần đầu
create or replace function public._frozen_item(p_cooked uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; c ingredients; raw ingredients;
begin
  select id into v_id from ingredients where frozen_of = p_cooked;
  if v_id is not null then return v_id; end if;
  select * into c from ingredients where id = p_cooked;
  select * into raw from ingredients where id = c.cooked_of;
  insert into ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, sort_order, frozen_of)
  values (c.org_id, coalesce(raw.code, c.code) || '_DONG', coalesce(raw.name, c.name) || ' (cấp đông)', 'made', c.unit, c.unit, 1, 'made', c.sort_order, c.id)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public._frozen_item(uuid) from public, anon, authenticated;

-- Mặt hàng thật sự cộng vào kho nơi nhận: bếp nhận đồ đã nấu trả về vì hết hạn thì cộng vào hàng cấp đông
create or replace function public._transfer_in_item(t stock_transfers, p_ing uuid) returns uuid
language sql security definer set search_path = public as $$
  select case when t.kind = 'return_expired' and (select model from outlets where id = t.to_outlet) = 'KITCHEN'
               and exists (select 1 from ingredients where id = p_ing and cooked_of is not null)
              then public._frozen_item(p_ing) else p_ing end
$$;
revoke all on function public._transfer_in_item(stock_transfers, uuid) from public, anon, authenticated;

-- Lập và gửi phiếu (phần còn lại như 0095). Thêm: kind, plan_id, day_end_id; mã TV- cho phiếu trả về.
create or replace function public.fn_send_transfer(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_from uuid := (p->>'from_outlet')::uuid; v_to uuid := (p->>'to_outlet')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_lines jsonb := coalesce(p->'lines', '[]'::jsonb); v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_kind text := nullif(p->>'kind', ''); v_prefix text;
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
  if v_kind is null then
    v_kind := case when (select model from outlets where id = v_from) <> 'KITCHEN' and (select model from outlets where id = v_to) = 'KITCHEN' then 'return_other' else 'deliver' end;
  end if;
  if v_kind not in ('deliver', 'return_expired', 'return_other') then raise exception 'Loại phiếu không đúng'; end if;
  v_prefix := case when v_kind = 'deliver' then 'PG-' else 'TV-' end;

  perform pg_advisory_xact_lock(hashtext('transfer-' || v_from::text));
  select count(*) + 1 into v_n from stock_transfers where from_outlet = v_from and business_date = v_date and code like v_prefix || '%';
  v_code := v_prefix || to_char(v_date, 'DDMM') || '-' || lpad(v_n::text, 2, '0');
  insert into stock_transfers (org_id, code, from_outlet, to_outlet, business_date, note, client_id, created_by, kind, plan_id, day_end_id)
  values (v_org, v_code, v_from, v_to, v_date, left(v_note, 200), v_client, auth.uid(), v_kind, nullif(p->>'plan_id', '')::uuid, nullif(p->>'day_end_id', '')::uuid)
  returning id into v_id;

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
    (select name from outlets where id = v_from) || case when v_kind = 'deliver' then ' gửi hàng · ' else ' trả hàng về · ' end || v_code,
    v_i || ' dòng hàng · ' || public._person_label(auth.uid()) || ' lập · bấm để kiểm và nhận', '/giao-hang/' || v_id, 'transfer-sent-' || v_id, 'all');
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

-- Nơi nhận xác nhận (phần còn lại như 0095). Thêm: bếp nhận đồ trả về vì hết hạn thì cộng vào hàng cấp đông, không ghi hạn bán.
create or replace function public.fn_receive_transfer(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := (p->>'transfer_id')::uuid; t stock_transfers; l record; x jsonb; v_q numeric; v_diff int := 0; v_keep int; v_exp date; v_item uuid;
begin
  select * into t from stock_transfers where id = v_id for update;
  if t.id is null or auth.uid() is null or not public.can_access_outlet(t.to_outlet) then raise exception 'Chỉ người ở cơ sở nhận mới xác nhận được phiếu này' using errcode = '42501'; end if;
  if public._transfer_state(v_id) <> 'sent' then raise exception 'Phiếu này đã được nhận hoặc đã hủy'; end if;
  select coalesce((select cooked_sell_days from org_kitchen_settings where org_id = t.org_id), 2) into v_keep;
  for l in select * from stock_transfer_lines where transfer_id = v_id order by line_no loop
    v_item := public._transfer_in_item(t, l.ingredient_id);
    v_exp := case when l.cooked_on is not null and v_item = l.ingredient_id then l.cooked_on + v_keep end;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, expires_at, created_by)
    values (t.to_outlet, v_item, l.qty, 'transfer_in', 'stock_transfers', v_id, public.vn_today(), v_exp, auth.uid());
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
      v_diff || ' dòng nơi nhận cân lại khác số trên phiếu · chọn số nào là chuẩn', '/giao-hang/' || v_id, 'transfer-dispute-' || v_id, 'managers');
  end if;
  return jsonb_build_object('id', v_id, 'reweighed', v_diff);
end $$;

-- Chủ chốt một dòng cân lại (phần còn lại như 0095). Thêm: phần chỉnh vào đúng mặt hàng đã cộng lúc nhận (hàng cấp đông nếu là phiếu trả về vì hết hạn).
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
  if v_chosen is null or v_chosen not in ('sender', 'receiver') then raise exception 'Chọn lấy số trên phiếu hay số nơi nhận cân'; end if;
  select * into w from stock_transfer_events where line_id = v_line and kind = 'reweighed' order by seq desc limit 1;
  if w.id is null then raise exception 'Dòng này không có số cân lại nào để chốt'; end if;
  if exists (select 1 from stock_transfer_events where line_id = v_line and kind = 'resolved') then raise exception 'Dòng này đã chốt rồi'; end if;
  insert into stock_transfer_events (transfer_id, line_id, kind, qty, chosen, note, created_by)
  values (t.id, v_line, 'resolved', case when v_chosen = 'receiver' then w.qty else l.qty end, v_chosen, nullif(btrim(coalesce(p->>'note', '')), ''), auth.uid());
  if v_chosen = 'receiver' then
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
    values (t.to_outlet, public._transfer_in_item(t, l.ingredient_id), w.qty - l.qty, 'transfer_adjust', 'stock_transfers', t.id, public.vn_today(), auth.uid());
  end if;
  return jsonb_build_object('transfer_id', t.id, 'state', public._transfer_state(t.id));
end $$;

-- Nhắc nơi nhận xác nhận phiếu đang giao. Mỗi phút gửi được một lần.
create or replace function public.fn_remind_transfer(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p->>'transfer_id')::uuid; t stock_transfers;
begin
  select * into t from stock_transfers where id = v_id;
  if t.id is null or auth.uid() is null or not public.can_access_outlet(t.from_outlet) then raise exception 'Chỉ nơi gửi mới nhắc được phiếu này' using errcode = '42501'; end if;
  if public._transfer_state(v_id) <> 'sent' then raise exception 'Phiếu đã được nhận hoặc đã hủy, không cần nhắc'; end if;
  insert into stock_transfer_events (transfer_id, kind, created_by) values (v_id, 'reminded', auth.uid());
  perform public._notify(t.to_outlet, 'info', 'warn', 'Nhắc nhận hàng · ' || t.code,
    (select name from outlets where id = t.from_outlet) || ' nhắc: kiểm hàng rồi bấm xác nhận để hàng vào kho', '/giao-hang/' || v_id,
    'transfer-remind-' || v_id || '-' || to_char(now(), 'YYYYMMDDHH24MI'), 'all');
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.fn_remind_transfer(jsonb) from public, anon;
grant execute on function public.fn_remind_transfer(jsonb) to authenticated;

-- Danh sách phiếu (phần còn lại như 0095). Thêm: kind, giờ nhận, kế hoạch gắn với phiếu (số ly từng món của nơi nhận và gam theo kế hoạch).
create or replace function public.fn_stock_transfers(p_outlet uuid, p_since date default null, p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'code', t.code, 'kind', t.kind, 'business_date', t.business_date, 'note', t.note, 'created_at', t.created_at, 'created_by', public._person_label(t.created_by),
      'from_outlet', t.from_outlet, 'from_name', fo.name, 'from_model', fo.model, 'to_outlet', t.to_outlet, 'to_name', tt.name, 'to_model', tt.model,
      'direction', case when t.from_outlet = p_outlet then 'out' else 'in' end,
      'state', public._transfer_state(t.id),
      'received_at', (select min(e.created_at) from stock_transfer_events e where e.transfer_id = t.id and e.kind = 'received'),
      'can_resolve', public.can_manage_outlet(t.from_outlet) or public.can_manage_outlet(t.to_outlet),
      'can_cancel', t.created_by = auth.uid() or public.can_manage_outlet(t.from_outlet),
      'plan', case when t.plan_id is null then null else (select jsonb_build_object('id', dp.id, 'date', (dp.created_at at time zone 'Asia/Ho_Chi_Minh')::date,
                  'days', coalesce((select s.plan_days from org_kitchen_settings s where s.org_id = t.org_id), 3),
                  'products', coalesce((select jsonb_agg(jsonb_build_object('name', pr.short_name, 'cups', c.cups) order by pr.short_name)
                                from delivery_plan_cups c join products pr on pr.id = c.product_id where c.plan_id = dp.id and c.outlet_id = t.to_outlet), '[]'::jsonb),
                  'lines', coalesce((select jsonb_object_agg(l.ingredient_id, l.qty) from delivery_plan_lines l where l.plan_id = dp.id and l.outlet_id = t.to_outlet), '{}'::jsonb))
                from delivery_plans dp where dp.id = t.plan_id) end,
      'lines', (select jsonb_agg(jsonb_build_object('id', l.id, 'ingredient_id', l.ingredient_id, 'name', coalesce(raw.name, i.name), 'unit', i.unit, 'grp', i.grp,
                  'cooked', i.cooked_of is not null, 'qty', l.qty, 'cooked_on', l.cooked_on,
                  'reweighed', (select w.qty from stock_transfer_events w where w.line_id = l.id and w.kind = 'reweighed' order by w.seq desc limit 1),
                  'chosen', (select r.chosen from stock_transfer_events r where r.line_id = l.id and r.kind = 'resolved' limit 1),
                  'final_qty', coalesce((select r.qty from stock_transfer_events r where r.line_id = l.id and r.kind = 'resolved' limit 1), l.qty)) order by l.line_no)
                from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id left join ingredients raw on raw.id = i.cooked_of where l.transfer_id = t.id),
      'events', (select jsonb_agg(jsonb_build_object('kind', e.kind, 'at', e.created_at, 'by', public._person_label(e.created_by), 'note', e.note, 'qty', e.qty, 'chosen', e.chosen,
                  'line', (select coalesce(raw.name, i.name) from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id left join ingredients raw on raw.id = i.cooked_of where l.id = e.line_id)) order by e.seq)
                from stock_transfer_events e where e.transfer_id = t.id)
    ) order by t.created_at desc)
    from stock_transfers t join outlets fo on fo.id = t.from_outlet join outlets tt on tt.id = t.to_outlet
    where (t.from_outlet = p_outlet or t.to_outlet = p_outlet)
      and (p_id is not null and t.id = p_id or p_id is null and t.business_date >= coalesce(p_since, public.vn_today() - 30))), '[]'::jsonb);
end $$;

-- Chia hàng (phần còn lại như 0103). Thêm: phiếu gắn plan_id.
create or replace function public.fn_share_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pl delivery_plans; o record; v_lines jsonb; r jsonb; v_out jsonb := '[]'::jsonb;
begin
  select * into pl from delivery_plans where id = (p->>'plan_id')::uuid;
  if pl.id is null or auth.uid() is null or not public.can_access_outlet(pl.kitchen_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if pl.status <> 'active' then raise exception 'Kế hoạch này đã được thay bằng kế hoạch mới. Mở lại màn Chia hàng.'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x where coalesce((x->>'qty')::numeric, 0) < 0) then raise exception 'Số cân không được âm'; end if;
  for o in select distinct (x->>'outlet_id')::uuid as id from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x where coalesce((x->>'qty')::numeric, 0) > 0 loop
    if not exists (select 1 from delivery_plan_cups c where c.plan_id = pl.id and c.outlet_id = o.id) then raise exception 'Có chi nhánh không nằm trong kế hoạch'; end if;
    if exists (select 1 from stock_transfers t where t.from_outlet = pl.kitchen_id and t.to_outlet = o.id and t.created_at >= pl.created_at and t.kind = 'deliver'
                and public._transfer_state(t.id) <> 'cancelled') then
      raise exception 'Chi nhánh % đã có phiếu giao của kế hoạch này. Cần giao thêm thì lập phiếu ở màn Giao hàng.', (select name from outlets where id = o.id);
    end if;
    select jsonb_agg(jsonb_build_object('ingredient_id', x->>'ingredient_id', 'qty', (x->>'qty')::numeric,
             'cooked_on', case when exists (select 1 from ingredients i where i.id = (x->>'ingredient_id')::uuid and i.cooked_of is not null)
                               then (select coalesce(max(b.cooked_on), public.vn_today()) from cook_batches b
                                      where b.plan_id = pl.id and b.cooked_ingredient_id = (x->>'ingredient_id')::uuid and b.status = 'active') end)) into v_lines
      from jsonb_array_elements(p->'lines') x where (x->>'outlet_id')::uuid = o.id and coalesce((x->>'qty')::numeric, 0) > 0;
    r := public.fn_send_transfer(jsonb_build_object('from_outlet', pl.kitchen_id, 'to_outlet', o.id, 'lines', v_lines, 'kind', 'deliver', 'plan_id', pl.id,
           'note', 'Theo kế hoạch ' || (select coalesce(sum(cups), 0) from delivery_plan_cups where plan_id = pl.id and outlet_id = o.id) || ' ly'));
    v_out := v_out || jsonb_build_object('outlet_id', o.id, 'id', r->>'id', 'code', r->>'code');
  end loop;
  if jsonb_array_length(v_out) = 0 then raise exception 'Chưa có dòng nào để giao. Nhập số cân cho ít nhất một túi.'; end if;
  return jsonb_build_object('transfers', v_out);
end $$;

-- Lô mới nhất chi nhánh đã nhận của một mặt hàng đã nấu: ngày nấu, ngày bán cuối, bếp đã giao
create or replace function public._cooked_last_lot(p_outlet uuid, p_item uuid)
returns table (cooked_on date, sell_until date, kitchen_id uuid)
language sql stable security definer set search_path = public as $$
  select l.cooked_on, l.cooked_on + coalesce((select s.cooked_sell_days from org_kitchen_settings s where s.org_id = t.org_id), 2), t.from_outlet
    from stock_transfer_lines l join stock_transfers t on t.id = l.transfer_id
   where t.to_outlet = p_outlet and l.ingredient_id = p_item and l.cooked_on is not null and t.kind = 'deliver'
     and public._transfer_state(t.id) in ('received', 'disputed')
   order by l.cooked_on desc, t.created_at desc limit 1
$$;
revoke all on function public._cooked_last_lot(uuid, uuid) from public, anon, authenticated;

-- Màn Ghi cuối ngày hỏi phải cân những gì (phần còn lại như 0099). Thêm: ngày nấu, ngày bán cuối của lô mới nhất, để báo dòng nào sẽ trả về bếp.
create or replace function public.fn_day_end_weigh_items(p_outlet uuid, p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.vn_today());
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', i.ingredient_id, 'name', i.name, 'unit', i.unit,
            'cooked_on', lot.cooked_on, 'sell_until', lot.sell_until, 'kitchen', (select name from outlets where id = lot.kitchen_id),
            'returns', lot.sell_until is not null and lot.sell_until <= v_date) order by i.sort_order, i.name)
    from public._weigh_items(p_outlet, v_date) i left join lateral public._cooked_last_lot(p_outlet, i.ingredient_id) lot on true), '[]'::jsonb);
end $$;

-- Lưu số cân lúc ghi cuối ngày (phần còn lại như 0099). Thêm: lập phiếu trả về bếp cho mặt hàng đã hết hạn bán.
create or replace function public._post_day_end_weighs(p_outlet uuid, p_date date, p_day_end uuid, p_lines jsonb, p_weighs jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c record; x jsonb; v_over int := 0; v_names text := ''; k record;
begin
  if not exists (select 1 from public._weigh_items(p_outlet, p_date)) then return; end if;
  if exists (select 1 from public._weigh_items(p_outlet, p_date) i
              where not exists (select 1 from jsonb_array_elements(p_weighs) x2 where (x2->>'ingredient_id')::uuid = i.ingredient_id)) then
    raise exception 'Chưa cân đủ nguyên liệu đã nấu. Quay lại bước Cân nguyên liệu, cân hết các dòng rồi lưu lại.' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_weighs) x3 where coalesce((x3->>'gross')::numeric, 0) < 0 or coalesce((x3->>'tare')::numeric, 0) < 0) then
    raise exception 'Số cân không được âm' using errcode = 'P0001';
  end if;
  for c in select * from public._weigh_calc(p_outlet, p_date, p_lines, p_weighs, false) loop
    select e into x from jsonb_array_elements(p_weighs) e where (e->>'ingredient_id')::uuid = c.ingredient_id limit 1;
    if c.over and nullif(btrim(coalesce(x->>'reason', '')), '') is null then
      raise exception '% lệch % g, vượt mức cho phép. Quay lại bước Đối chiếu và chọn lý do cho dòng này.', c.name, round(c.diff_qty) using errcode = 'P0001';
    end if;
    insert into day_end_weighs (day_end_id, ingredient_id, gross_qty, tare_qty, net_qty, expected_qty, diff_qty, used_qty, limit_qty, over, reason, note)
    values (p_day_end, c.ingredient_id, coalesce((x->>'gross')::numeric, 0), coalesce((x->>'tare')::numeric, 0), c.net_qty, c.expected_qty, c.diff_qty, c.used_qty, c.limit_qty, c.over,
            left(nullif(btrim(coalesce(x->>'reason', '')), ''), 120), left(nullif(btrim(coalesce(x->>'note', '')), ''), 200));
    if c.diff_qty <> 0 then
      insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
      values (p_outlet, c.ingredient_id, c.diff_qty, 'count_adjust', 'day_ends', p_day_end, p_date);
    end if;
    if c.over then
      v_over := v_over + 1;
      v_names := v_names || case when v_names = '' then '' else ', ' end || c.name || case when c.diff_qty < 0 then ' thiếu ' else ' thừa ' end || round(abs(c.diff_qty)) || ' g';
    end if;
  end loop;
  if v_over > 0 then
    perform public._notify(p_outlet, 'info', 'warn', 'Nguyên liệu lệch vượt mức ngày ' || to_char(p_date, 'DD/MM'), left(v_names, 300), '/bao-cao-ngay', 'weigh-over-' || p_day_end, 'managers');
  end if;

  -- Trả về bếp: mặt hàng có lô mới nhất đã hết hạn bán thì trả toàn bộ số vừa cân, mỗi bếp một phiếu (biên bản 08/12 mục 10; thiết kế CN12)
  for k in
    select lot.kitchen_id, jsonb_agg(jsonb_build_object('ingredient_id', w.ingredient_id, 'qty', w.net_qty, 'cooked_on', lot.cooked_on)) as lines
      from day_end_weighs w cross join lateral public._cooked_last_lot(p_outlet, w.ingredient_id) lot
     where w.day_end_id = p_day_end and w.net_qty > 0 and lot.sell_until <= p_date
     group by lot.kitchen_id
  loop
    perform public.fn_send_transfer(jsonb_build_object('from_outlet', p_outlet, 'to_outlet', k.kitchen_id, 'kind', 'return_expired', 'day_end_id', p_day_end,
      'client_id', md5('tra-ve-' || p_day_end::text || '-' || k.kitchen_id::text)::uuid, 'lines', k.lines,
      'note', 'Hết hạn bán · ghi cuối ngày ' || to_char(p_date, 'DD/MM')));
  end loop;
end $$;
revoke all on function public._post_day_end_weighs(uuid, date, uuid, jsonb, jsonb) from public, anon, authenticated;

-- Hoàn tác bản ghi cuối ngày (phần còn lại như 0099). Thêm: phiếu trả về bếp lập từ bản ghi này mà bếp chưa nhận thì hủy theo.
create or replace function public.fn_reverse_day_end(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v day_ends; w uuid; g uuid; tr stock_transfers;
begin
  select * into v from day_ends where id = p_id for update;
  if not found or auth.uid() is null or not public.can_access_outlet(v.outlet_id) then
    raise exception 'Không tìm thấy bản ghi cuối ngày' using errcode = '42501';
  end if;
  if v.status <> 'active' then raise exception 'Bản ghi này đã hoàn tác rồi' using errcode = 'P0001'; end if;
  if not public.can_manage_outlet(v.outlet_id) then
    select id into g from day_end_edit_grants where outlet_id = v.outlet_id and business_date = v.business_date and used_at is null order by created_at desc limit 1;
    if g is null then
      raise exception 'Báo cáo cuối ngày % đã gửi chủ nên nhân viên không sửa được. Nhờ chủ cơ sở bấm "Cho sửa báo cáo".', to_char(v.business_date, 'DD/MM') using errcode = '42501';
    end if;
    update day_end_edit_grants set used_at = now(), used_by = auth.uid(), used_day_end_id = p_id where id = g;
  end if;
  update day_ends set status = 'reversed', reversed_by = auth.uid(), reversed_at = now() where id = p_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select outlet_id, ingredient_id, -qty_delta, 'reversal', 'day_ends', p_id, business_date
    from stock_movements where ref_table = 'day_ends' and ref_id = p_id and reason in ('waste', 'count_adjust');
  for w in select id from waste_records where day_end_id = p_id and status = 'active' for update loop
    update waste_records set status = 'reversed', reversal_reason = 'Hoàn tác ghi cuối ngày', reversed_by = auth.uid(), reversed_at = now() where id = w;
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    select outlet_id, ingredient_id, -qty_delta, 'reversal', 'waste_records', w, business_date
      from stock_movements where ref_table = 'waste_records' and ref_id = w and reason = 'waste';
  end loop;
  -- 0104: phiếu trả về bếp chưa được nhận thì hủy, kho chi nhánh cộng lại
  for tr in select * from stock_transfers where day_end_id = p_id for update loop
    if public._transfer_state(tr.id) = 'sent' then
      insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, created_by)
      select tr.from_outlet, l.ingredient_id, l.qty, 'reversal', 'stock_transfers', tr.id, public.vn_today(), auth.uid() from stock_transfer_lines l where l.transfer_id = tr.id;
      insert into stock_transfer_events (transfer_id, kind, note, created_by) values (tr.id, 'cancelled', 'Hoàn tác ghi cuối ngày', auth.uid());
    end if;
  end loop;
  return jsonb_build_object('id', p_id, 'reversed', true);
end $$;
