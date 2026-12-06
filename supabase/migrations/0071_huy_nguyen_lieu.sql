-- 0071 · Hủy nguyên liệu (Tùng 06/12/2026): gộp hủy hạt và hủy nguyên liệu tươi thành một chức năng, bắt buộc lý do, nhân viên làm được
-- Vì sao: hạt mốc, trái héo… trước đây không ghi được; kho lệch, chỉ thấy khi kiểm kê và không biết lý do; báo cáo lãi không thấy khoản mất này.
-- Thay đổi:
--   1) Bảng waste_records (phiếu hủy) + waste_record_lines (nguyên liệu, lượng theo đơn vị kho, đơn giá chuẩn chụp lúc ghi).
--   2) fn_post_ingredient_waste(p): ghi phiếu, trừ kho (stock_movements reason 'waste', ref_table 'waste_records').
--      Mọi thành viên cơ sở; ngày hủy trong 7 ngày gần nhất; lý do bắt buộc, "Khác" phải có ghi chú.
--      Chỉ nguyên liệu chính, phụ liệu, bán thành phẩm (không gồm bao bì).
--   3) fn_reverse_ingredient_waste(id, lý do): hoàn tác bằng dòng đảo cộng lại kho; nhân viên trong 7 ngày, chủ cơ sở không giới hạn; ghi audit_log.
--   4) fn_ingredient_waste_report(outlet, from, to): tổng tiền theo tháng và danh sách phiếu, để báo cáo đưa vào mục Hao hụt.
-- Kiểm thử: tests/db/t_16_huy_nguyen_lieu.sql

create table if not exists public.waste_records (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  client_id uuid unique,
  business_date date not null,
  reason_code text not null check (reason_code in ('heo_dap', 'thoi_hong', 'moc', 'mot_sau', 'am', 'qua_han', 'roi_vai', 'khac')),
  note text check (note is null or char_length(note) <= 200),
  total_vnd integer not null default 0,
  status text not null default 'active' check (status in ('active', 'reversed')),
  reversal_reason text,
  reversed_by uuid references public.profiles(id),
  reversed_at timestamptz,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table public.waste_records is 'Phiếu hủy nguyên liệu (0071): hạt, nguyên liệu tươi, phụ liệu hỏng; trừ kho, tính vào Hao hụt';
create index if not exists waste_records_outlet_date on public.waste_records (outlet_id, business_date);

create table if not exists public.waste_record_lines (
  id uuid primary key default gen_random_uuid(),
  waste_id uuid not null references public.waste_records(id),
  ingredient_id uuid not null references public.ingredients(id),
  qty numeric(12,3) not null check (qty > 0),
  unit_cost numeric(12,3),
  amount_vnd integer not null default 0
);
create index if not exists waste_record_lines_waste on public.waste_record_lines (waste_id);

alter table public.waste_records enable row level security;
alter table public.waste_record_lines enable row level security;
drop policy if exists waste_records_read on public.waste_records;
create policy waste_records_read on public.waste_records for select to authenticated using (public.can_access_outlet(outlet_id));
drop policy if exists waste_record_lines_read on public.waste_record_lines;
create policy waste_record_lines_read on public.waste_record_lines for select to authenticated using (
  exists (select 1 from public.waste_records w where w.id = waste_record_lines.waste_id and public.can_access_outlet(w.outlet_id)));
revoke all on public.waste_records, public.waste_record_lines from anon;
grant select on public.waste_records, public.waste_record_lines to authenticated;

create or replace function public.fn_post_ingredient_waste(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_reason text := nullif(p->>'reason_code', '');
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_org uuid; v_id uuid; v_total int; v_bad text;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then
    raise exception 'Bạn không có quyền ghi hủy ở cơ sở này' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from waste_records where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_date > public.vn_today() then raise exception 'Không ghi hủy cho ngày chưa tới' using errcode = 'P0001'; end if;
  if v_date < public.vn_today() - 6 then raise exception 'Chỉ ghi hủy trong 7 ngày gần nhất' using errcode = 'P0001'; end if;
  if v_reason is null then raise exception 'Chọn lý do hủy' using errcode = 'P0001'; end if;
  if v_reason not in ('heo_dap', 'thoi_hong', 'moc', 'mot_sau', 'am', 'qua_han', 'roi_vai', 'khac') then
    raise exception 'Lý do hủy không hợp lệ' using errcode = 'P0001';
  end if;
  if v_reason = 'khac' and v_note is null then raise exception 'Chọn "Khác" thì ghi rõ lý do vào ô ghi chú' using errcode = 'P0001'; end if;
  if jsonb_array_length(coalesce(p->'lines', '[]'::jsonb)) = 0 then raise exception 'Chưa chọn nguyên liệu nào' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(p->'lines') x where coalesce((x->>'qty')::numeric, 0) <= 0) then
    raise exception 'Lượng hủy phải lớn hơn 0' using errcode = 'P0001';
  end if;
  select org_id into v_org from outlets where id = v_outlet;
  select string_agg(coalesce(i.name, 'không rõ'), ', ') into v_bad
    from jsonb_array_elements(p->'lines') x left join ingredients i on i.id = (x->>'ingredient_id')::uuid and i.org_id = v_org
   where i.id is null or i.grp not in ('main', 'additive', 'made');
  if v_bad is not null then raise exception 'Không hủy được ở đây: %. Chỉ hủy nguyên liệu chính, phụ liệu, bán thành phẩm.', v_bad using errcode = 'P0001'; end if;

  insert into waste_records (outlet_id, client_id, business_date, reason_code, note)
  values (v_outlet, v_client, v_date, v_reason, left(v_note, 200)) returning id into v_id;
  insert into waste_record_lines (waste_id, ingredient_id, qty, unit_cost, amount_vnd)
  select v_id, x.ing, x.q, c.cost_per_unit, round(x.q * coalesce(c.cost_per_unit, 0))::int
    from (select (e->>'ingredient_id')::uuid ing, sum((e->>'qty')::numeric) q from jsonb_array_elements(p->'lines') e group by 1) x
    left join lateral (select s.cost_per_unit from ingredient_std_costs s where s.org_id = v_org and s.ingredient_id = x.ing and s.valid_from <= v_date
                        order by s.valid_from desc limit 1) c on true;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select v_outlet, ingredient_id, -qty, 'waste', 'waste_records', v_id, v_date from waste_record_lines where waste_id = v_id;
  select coalesce(sum(amount_vnd), 0) into v_total from waste_record_lines where waste_id = v_id;
  update waste_records set total_vnd = v_total where id = v_id;
  return jsonb_build_object('id', v_id, 'total_vnd', v_total,
    'no_cost', (select count(*) from waste_record_lines where waste_id = v_id and unit_cost is null));
end $fn$;

create or replace function public.fn_reverse_ingredient_waste(p_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare v waste_records;
begin
  select * into v from waste_records where id = p_id for update;
  if not found or auth.uid() is null or not public.can_access_outlet(v.outlet_id) then raise exception 'Không tìm thấy phiếu hủy' using errcode = '42501'; end if;
  if v.status <> 'active' then raise exception 'Phiếu này đã hoàn tác' using errcode = 'P0001'; end if;
  if not public.can_manage_outlet(v.outlet_id) and v.business_date < public.vn_today() - 6 then
    raise exception 'Phiếu ngày % đã quá 7 ngày. Nhờ chủ cơ sở hoàn tác giúp.', to_char(v.business_date, 'DD/MM') using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Ghi lý do hoàn tác' using errcode = 'P0001'; end if;
  update waste_records set status = 'reversed', reversal_reason = btrim(p_reason), reversed_by = auth.uid(), reversed_at = now() where id = p_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select outlet_id, ingredient_id, -qty_delta, 'reversal', 'waste_records', p_id, business_date
    from stock_movements where ref_table = 'waste_records' and ref_id = p_id and reason = 'waste';
  insert into audit_log (actor_id, table_name, row_id, action, old_row, new_row)
  values (auth.uid(), 'waste_records', p_id, 'cancel', to_jsonb(v), jsonb_build_object('reason', btrim(p_reason)));
  return jsonb_build_object('ok', true);
end $fn$;

create or replace function public.fn_ingredient_waste_report(p_outlet uuid, p_from date, p_to date)
returns jsonb language sql stable security definer set search_path to 'public' as $fn$
  select case when not public.can_access_outlet(p_outlet) then null else jsonb_build_object(
    'total', (select coalesce(sum(total_vnd), 0) from waste_records where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to),
    'count', (select count(*) from waste_records where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to),
    'by_month', coalesce((select jsonb_agg(jsonb_build_object('month', mo, 'amount', amt, 'count', n) order by mo) from (
        select date_trunc('month', business_date)::date mo, sum(total_vnd) amt, count(*) n from waste_records
         where outlet_id = p_outlet and status = 'active' and business_date between p_from and p_to group by 1) t), '[]'::jsonb),
    'by_ingredient', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', ingredient_id, 'name', name, 'unit', unit, 'qty', q, 'amount', amt) order by amt desc) from (
        select l.ingredient_id, i.name, i.unit, sum(l.qty) q, sum(l.amount_vnd) amt
          from waste_records w join waste_record_lines l on l.waste_id = w.id join ingredients i on i.id = l.ingredient_id
         where w.outlet_id = p_outlet and w.status = 'active' and w.business_date between p_from and p_to group by 1, 2, 3) t), '[]'::jsonb)
  ) end
$fn$;

revoke all on function public.fn_post_ingredient_waste(jsonb) from public, anon;
revoke all on function public.fn_reverse_ingredient_waste(uuid, text) from public, anon;
revoke all on function public.fn_ingredient_waste_report(uuid, date, date) from public, anon;
grant execute on function public.fn_post_ingredient_waste(jsonb) to authenticated;
grant execute on function public.fn_reverse_ingredient_waste(uuid, text) to authenticated;
grant execute on function public.fn_ingredient_waste_report(uuid, date, date) to authenticated;
