-- 0188 · Hủy hàng hỏng: chọn hộp khi cân, giống bước Cân nguyên liệu (Tùng 21/12 11:14, 11:20; thiết kế HH11–HH15, H1–H5).
-- Thay đổi (chỉ thêm, không đổi nghĩa cột cũ):
--   1) Bảng waste_record_parts: từng lần cân của một dòng hủy (hộp, khối lượng một hộp, số hộp, tổng cân, số gam bỏ đi).
--   2) _insert_waste_lines nhận thêm lines[].parts = [{box_id, box_label, tare, n, gross}]. Có parts thì:
--        - mỗi lần cân: tổng cân − hộp × số hộp phải ≥ 0 (H5), số hộp ≥ 1;
--        - cộng các lần cân phải bằng qty của dòng (lệch ≤ 0,05), để số trừ kho đúng như màn hình;
--        - lưu từng lần cân vào waste_record_parts. Dòng không có parts (vật tư, ml, bản app cũ) ghi như trước.
--   Số trừ kho, tiền, quy đổi đã nấu → gốc không đổi (H2).
-- Kiểm thử: tests/db/t_88_huy_hang_chon_hop.sql

create table if not exists public.waste_record_parts (
  id uuid primary key default gen_random_uuid(),
  waste_id uuid not null references public.waste_records(id),
  ingredient_id uuid not null references public.ingredients(id),
  cooked boolean not null default false,
  seq int not null default 1,
  box_id uuid references public.org_boxes(id),
  box_label text check (box_label is null or char_length(box_label) <= 80),
  tare_each numeric not null default 0 check (tare_each >= 0),
  box_count int not null default 1 check (box_count >= 1),
  gross_qty numeric not null check (gross_qty >= 0),
  net_qty numeric not null check (net_qty >= 0),
  created_at timestamptz not null default now()
);
comment on table public.waste_record_parts is '0188: từng lần cân của dòng hủy hàng hỏng (hộp, số hộp, tổng cân cả hộp, số gam bỏ đi = tổng cân − hộp × số hộp).';
create index if not exists waste_record_parts_waste on public.waste_record_parts (waste_id);
alter table public.waste_record_parts enable row level security;
drop policy if exists waste_record_parts_read on public.waste_record_parts;
create policy waste_record_parts_read on public.waste_record_parts for select to authenticated using (
  exists (select 1 from public.waste_records w where w.id = waste_record_parts.waste_id and public.can_access_outlet(w.outlet_id)));
revoke all on public.waste_record_parts from anon;
grant select on public.waste_record_parts to authenticated;

-- Ghi các dòng của một phiếu hủy (thay bản 0077): như cũ, thêm kiểm và lưu các lần cân.
create or replace function public._insert_waste_lines(p_waste uuid, p_outlet uuid, p_org uuid, p_date date, p_lines jsonb)
returns int language plpgsql security definer set search_path to 'public' as $fn$
declare v_total int; v_bad text;
begin
  -- Lần cân sai: số hộp < 1, số âm, hoặc nhẹ hơn hộp
  select string_agg(distinct coalesce(i.name, 'không rõ'), ', ') into v_bad
    from jsonb_array_elements(p_lines) e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e->'parts') = 'array' then e->'parts' else '[]'::jsonb end) pt
    left join ingredients i on i.id = (e->>'ingredient_id')::uuid
   where coalesce((pt->>'n')::int, 1) < 1 or coalesce((pt->>'tare')::numeric, 0) < 0 or coalesce((pt->>'gross')::numeric, -1) < 0
      or coalesce((pt->>'gross')::numeric, 0) - coalesce((pt->>'tare')::numeric, 0) * coalesce((pt->>'n')::int, 1) < 0;
  if v_bad is not null then
    raise exception 'Hàng hỏng: số cân nhẹ hơn hộp hoặc số hộp sai ở %. Kiểm lại hộp hoặc số cân.', v_bad using errcode = 'P0001';
  end if;
  -- Cộng các lần cân phải khớp số gam của dòng
  select string_agg(coalesce(i.name, 'không rõ'), ', ') into v_bad
    from jsonb_array_elements(p_lines) e left join ingredients i on i.id = (e->>'ingredient_id')::uuid
   where jsonb_typeof(e->'parts') = 'array' and jsonb_array_length(e->'parts') > 0
     and abs((select sum(coalesce((pt->>'gross')::numeric, 0) - coalesce((pt->>'tare')::numeric, 0) * coalesce((pt->>'n')::int, 1))
                from jsonb_array_elements(e->'parts') pt) - (e->>'qty')::numeric) > 0.05;
  if v_bad is not null then
    raise exception 'Hàng hỏng: tổng các lần cân không khớp số gam ở %. Tải lại màn rồi cân lại.', v_bad using errcode = 'P0001';
  end if;

  insert into waste_record_lines (waste_id, ingredient_id, qty, unit_cost, amount_vnd, reason_code, cooked, note)
  select p_waste, x.ing, x.q, c.u, round(x.q * coalesce(c.u, 0))::int, x.r, x.ck, x.nt
    from (select (e->>'ingredient_id')::uuid ing, e->>'reason_code' r, coalesce((e->>'cooked')::boolean, false) ck,
                 sum((e->>'qty')::numeric) q, left(string_agg(nullif(btrim(coalesce(e->>'note', '')), ''), '; '), 200) nt
            from jsonb_array_elements(p_lines) e group by 1, 2, 3) x
    cross join lateral (select public._waste_unit_cost(p_org, x.ing, p_date) u) c;

  insert into waste_record_parts (waste_id, ingredient_id, cooked, seq, box_id, box_label, tare_each, box_count, gross_qty, net_qty)
  select p_waste, (e->>'ingredient_id')::uuid, coalesce((e->>'cooked')::boolean, false), pt.k::int,
         (select b.id from org_boxes b where b.id = nullif(pt.v->>'box_id', '')::uuid),
         left(nullif(btrim(coalesce(pt.v->>'box_label', '')), ''), 80),
         coalesce((pt.v->>'tare')::numeric, 0), coalesce((pt.v->>'n')::int, 1), (pt.v->>'gross')::numeric,
         (pt.v->>'gross')::numeric - coalesce((pt.v->>'tare')::numeric, 0) * coalesce((pt.v->>'n')::int, 1)
    from jsonb_array_elements(p_lines) e
    cross join lateral jsonb_array_elements(case when jsonb_typeof(e->'parts') = 'array' then e->'parts' else '[]'::jsonb end) with ordinality pt(v, k);

  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select p_outlet, ingredient_id, -sum(qty), 'waste', 'waste_records', p_waste, p_date
    from waste_record_lines where waste_id = p_waste group by ingredient_id;
  select coalesce(sum(amount_vnd), 0) into v_total from waste_record_lines where waste_id = p_waste;
  update waste_records set total_vnd = v_total where id = p_waste;
  return v_total;
end $fn$;
revoke all on function public._insert_waste_lines(uuid, uuid, uuid, date, jsonb) from public, anon, authenticated;
