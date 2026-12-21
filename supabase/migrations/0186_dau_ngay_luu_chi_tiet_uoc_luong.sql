-- 0186 · Ghi đầu ngày lưu chi tiết số ước lượng két (Tùng 21/12/2026 11:05, L2)
-- "từ bây giờ cần ghi lại chi tiết thông tin để sau này có báo cáo đầy đủ. Với dữ liệu cũ thì bỏ qua."
-- Thêm cột, không đổi nghĩa cột cũ. Bản ghi cũ để null, màn xem lại chỉ hiện số ước lượng tổng.
-- expected_detail: { date: ngày đếm cuối ngày gần nhất, prev: số đếm lúc đó, changed: tiền mặt ghi sau lúc đếm (+/−),
--                    after: đã giao chủ sau lúc đếm, given: chủ giao hôm nay, amount: ước lượng }

alter table public.cash_opens add column if not exists expected_detail jsonb;
comment on column public.cash_opens.expected_detail is 'Các dòng tạo ra số ước lượng hiện trên màn Ghi đầu ngày lúc ghi (0186). Null với bản ghi trước 21/12/2026.';

create or replace function public.fn_confirm_cash_open(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_amount int := nullif(p->>'amount_vnd', '')::int;
  v_expected int := nullif(p->>'expected_vnd', '')::int;
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_date date := public.vn_today(); v_id uuid;
  -- 0186 (Tùng 21/12 11:05, L2): lưu các dòng tạo ra số ước lượng để sau này xem lại đúng như lúc ghi
  v_detail jsonb := case when jsonb_typeof(p->'expected_detail') = 'object' then p->'expected_detail' end;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from cash_opens where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_amount is null or v_amount < 0 or v_expected < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
  -- 0150 (Tùng 11/12 08:36, 09:04): chỉ cần gõ số đếm được; khác số ước lượng thì không bắt ghi chú, trigger vẫn báo chủ két lệch
  if exists (select 1 from day_closes where outlet_id = v_outlet and business_date = v_date and is_current) then
    raise exception 'Hôm nay đã chốt; mở khóa ngày trước khi sửa tiền đầu ngày' using errcode = 'P0001';
  end if;
  insert into cash_opens (outlet_id, client_id, business_date, amount_vnd, expected_vnd, note, expected_detail)
  values (v_outlet, v_client, v_date, v_amount, v_expected, v_note, v_detail) returning id into v_id;
  return jsonb_build_object('id', v_id, 'diff_vnd', v_amount - coalesce(v_expected, v_amount));
end $$;


-- ─────────────────────────────────────────────────────────────────────────────
-- fn_history_detail: xem đầy đủ một bản ghi ở Lịch sử bản ghi (Tùng 21/12/2026 10:43, 11:08; L7: chỉ đọc, không đổi dữ liệu)
-- Chỉ chủ cơ sở, admin (can_manage_outlet), như fn_history.
-- Trả: thông tin chung, people, lines (dòng hàng), moves (sổ kho bản ghi này tạo ra, gộp theo mặt hàng, lý do), chain (bản cũ, bản mới, bản đảo).
create or replace function public.fn_history_detail(p_kind text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_outlet uuid; r jsonb; v_refs uuid[] := array[p_id];
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  case p_kind
  when 'expense' then
    select e.outlet_id, jsonb_build_object(
      'date', e.spent_on, 'at', e.created_at, 'by', public._person_label(e.created_by), 'status', e.status,
      'total', e.amount_vnd, 'note', e.note, 'source', e.source,
      'category', coalesce(c.name, case e.category when 'nhap_hang' then 'Nhập hàng' when 'mat_bang' then 'Mặt bằng' when 'luong' then 'Lương'
                    when 'dien_nuoc' then 'Điện nước, internet' else 'Khác' end),
      'item', e.item_name, 'qty', e.qty, 'qty_unit', i.purchase_unit, 'ingredient', i.name,
      'cash_source', e.cash_source, 'in_till', public.in_till(e), 'period_from', e.period_from, 'period_to', e.period_to,
      'purchase_id', e.purchase_id, 'reversal_of', e.reversal_of, 'reason', e.reversal_reason,
      'reversed', (select jsonb_build_object('at', x.created_at, 'by', public._person_label(x.created_by), 'reason', x.reversal_reason) from expenses x where x.reversal_of = e.id limit 1),
      'replaces', e.replaces_id,
      'replaced_by', (select x.id from expenses x where x.replaces_id = e.id limit 1))
      into v_outlet, r
      from expenses e left join expense_categories c on c.id = e.category_id left join ingredients i on i.id = e.ingredient_id
     where e.id = p_id;
  when 'purchase' then
    select pu.outlet_id, jsonb_build_object(
      'date', pu.business_date, 'at', pu.purchased_at, 'by', public._person_label(pu.created_by), 'status', pu.status,
      'total', pu.total_vnd, 'note', pu.note, 'supplier', s.name, 'cash_source', pu.cash_source, 'receipt_url', pu.receipt_url,
      'reversal_of', pu.reversal_of, 'reason', pu.reversal_reason, 'edit_of', pu.edit_of,
      'edited_into', (select x.id from purchases x where x.edit_of = pu.id limit 1),
      'reversed', (select jsonb_build_object('at', x.created_at, 'by', public._person_label(x.created_by), 'reason', x.reversal_reason) from purchases x where x.reversal_of = pu.id limit 1),
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'qty', l.qty, 'unit_cost', l.unit_cost_vnd,
                 'amount', round(l.qty * l.unit_cost_vnd), 'expires_at', l.expires_at) order by i.sort_order, i.name), '[]')
                  from purchase_lines l join ingredients i on i.id = l.ingredient_id where l.purchase_id = coalesce(pu.reversal_of, pu.id)))
      into v_outlet, r
      from purchases pu left join suppliers s on s.id = pu.supplier_id where pu.id = p_id;
    v_refs := v_refs || array(select x.id from purchases x where x.reversal_of = p_id);
  when 'waste' then
    select w.outlet_id, jsonb_build_object(
      'date', w.business_date, 'at', w.created_at, 'by', public._person_label(w.created_by), 'status', w.status,
      'total', w.total_vnd, 'note', w.note, 'reason_code', w.reason_code,
      'destroyed_by', case when w.destroyed_by is not null then public._person_label(w.destroyed_by) end,
      'responsible', case when w.responsible_id is not null then public._person_label(w.responsible_id) end,
      'reversed', case when w.status = 'reversed' then jsonb_build_object('at', w.reversed_at, 'by', case when w.reversed_by is not null then public._person_label(w.reversed_by) end, 'reason', w.reversal_reason) end,
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'qty', l.qty, 'unit_cost', l.unit_cost, 'amount', l.amount_vnd,
                 'reason_code', l.reason_code, 'cooked', l.cooked, 'note', l.note) order by i.sort_order, i.name), '[]')
                  from waste_record_lines l join ingredients i on i.id = l.ingredient_id where l.waste_id = w.id))
      into v_outlet, r
      from waste_records w where w.id = p_id;
  when 'count' then
    select sc.outlet_id, jsonb_build_object(
      'date', sc.business_date, 'at', sc.counted_at, 'by', case when sc.counted_by is not null then public._person_label(sc.counted_by) end, 'status', 'active',
      'count_kind', sc.kind, 'reason', sc.reason, 'note', sc.note,
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'book', l.qty_book, 'actual', l.qty_actual,
                 'diff', l.qty_actual - l.qty_book, 'reason', l.reason,
                 'amount', (select round(sum(m.qty_delta * m.unit_cost_vnd)) from stock_movements m where m.ref_id = sc.id and m.ingredient_id = l.ingredient_id))
                 order by (l.qty_actual = l.qty_book), i.sort_order, i.name), '[]')
                  from stock_count_lines l join ingredients i on i.id = l.ingredient_id where l.stock_count_id = sc.id))
      into v_outlet, r
      from stock_counts sc where sc.id = p_id;
  when 'batch' then
    select b.outlet_id, jsonb_build_object(
      'date', b.business_date, 'at', b.produced_at, 'by', public._person_label(b.created_by), 'status', coalesce(b.status, 'active'),
      'recipe', br.name, 'batch_count', b.batch_count, 'output_qty', b.output_qty, 'output_unit', oi.unit, 'output_name', oi.name,
      'expires_at', b.expires_at, 'reason', b.reversal_reason)
      into v_outlet, r
      from production_batches b left join batch_recipes br on br.id = b.batch_recipe_id left join ingredients oi on oi.id = br.output_ingredient_id
     where b.id = p_id;
  when 'cook' then
    select c.outlet_id, jsonb_build_object(
      'date', c.business_date, 'at', c.cooked_at, 'by', public._person_label(c.created_by), 'status', c.status, 'note', c.note, 'reason', c.reversal_reason,
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'unit', 'chai', 'qty', l.qty) order by p.sort_order), '[]')
                  from cook_run_lines l join products p on p.id = l.product_id where l.cook_run_id = c.id))
      into v_outlet, r
      from cook_runs c where c.id = p_id;
  when 'soak' then
    select sb.outlet_id, jsonb_build_object(
      'date', sb.soaked_on, 'at', sb.created_at, 'by', public._person_label(sb.created_by), 'status', sb.status, 'note', sb.note,
      'method', coalesce(sb.method, 'ngam'), 'raw', ri.name, 'raw_unit', ri.unit, 'raw_qty', sb.raw_qty, 'out', si.name, 'out_qty', sb.soaked_qty,
      'finished_at', sb.finished_at, 'finished_by', case when sb.finished_by is not null then public._person_label(sb.finished_by) end,
      'plan', sb.plan_id is not null,
      'reversed', case when sb.status = 'reversed' then jsonb_build_object('at', sb.reversed_at, 'by', case when sb.reversed_by is not null then public._person_label(sb.reversed_by) end, 'reason', sb.reverse_reason) end)
      into v_outlet, r
      from soak_batches sb left join ingredients ri on ri.id = sb.raw_ingredient_id left join ingredients si on si.id = sb.soaked_ingredient_id
     where sb.id = p_id;
  when 'cook_batch' then
    select cb.outlet_id, jsonb_build_object(
      'date', cb.cooked_on, 'at', cb.created_at, 'by', public._person_label(cb.created_by), 'status', cb.status, 'note', cb.note,
      'raw', coalesce(src.name, ri.name), 'raw_unit', coalesce(src.unit, ri.unit), 'raw_qty', cb.raw_qty, 'out', ci.name, 'out_qty', cb.cooked_qty,
      'finished_at', cb.finished_at, 'finished_by', case when cb.finished_by is not null then public._person_label(cb.finished_by) end,
      'plan', cb.plan_id is not null,
      'reversed', case when cb.status = 'reversed' then jsonb_build_object('at', cb.reversed_at, 'by', case when cb.reversed_by is not null then public._person_label(cb.reversed_by) end, 'reason', cb.reverse_reason) end)
      into v_outlet, r
      from cook_batches cb left join ingredients ri on ri.id = cb.raw_ingredient_id left join ingredients src on src.id = cb.source_ingredient_id
      left join ingredients ci on ci.id = cb.cooked_ingredient_id
     where cb.id = p_id;
  when 'thaw' then
    select th.outlet_id, jsonb_build_object(
      'date', th.business_date, 'at', th.created_at, 'by', public._person_label(th.created_by), 'status', th.status,
      'raw', fi.name, 'raw_unit', fi.unit, 'raw_qty', th.qty, 'out', ci.name, 'out_qty', th.qty,
      'reversed', case when th.status = 'reversed' then jsonb_build_object('at', th.reversed_at, 'by', case when th.reversed_by is not null then public._person_label(th.reversed_by) end, 'reason', th.reverse_reason) end)
      into v_outlet, r
      from thaws th left join ingredients fi on fi.id = th.frozen_ingredient_id left join ingredients ci on ci.id = th.cooked_ingredient_id
     where th.id = p_id;
  else
    raise exception 'Loại bản ghi % chưa có màn xem chi tiết', p_kind;
  end case;
  if v_outlet is null then raise exception 'Không tìm thấy bản ghi này. Có thể bản ghi thuộc cơ sở khác.' using errcode = 'P0002'; end if;
  if not public.can_manage_outlet(v_outlet) then
    raise exception 'Lịch sử bản ghi chỉ chủ cơ sở xem được' using errcode = '42501';
  end if;
  return r || jsonb_build_object('kind', p_kind, 'id', p_id, 'outlet_id', v_outlet,
    'moves', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'unit', x.unit, 'reason', x.reason, 'ref', x.ref_table, 'qty', x.q, 'amount', x.a)
                 order by x.reason, x.name), '[]')
                from (select i.name, i.unit, m.reason, m.ref_table, sum(m.qty_delta) q, round(sum(m.qty_delta * m.unit_cost_vnd)) a
                        from stock_movements m join ingredients i on i.id = m.ingredient_id
                       where m.ref_id = any(v_refs) and m.outlet_id = v_outlet
                       group by i.name, i.unit, m.reason, m.ref_table) x));
end $$;
revoke all on function public.fn_history_detail(text, uuid) from public, anon;
grant execute on function public.fn_history_detail(text, uuid) to authenticated;
