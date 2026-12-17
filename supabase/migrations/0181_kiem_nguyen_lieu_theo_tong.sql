-- 0181 · Kiểm nguyên liệu cuối ngày theo TỔNG mỗi nguyên liệu (thiết kế KT01–KT04, PG01–PG02).
-- Vì sao: Tùng 17/12/2026 09:41 "cân nguyên liệu riêng ... hoặc phần đã đong theo ly (món, số ly, cấp đông hay tươi) ... cân cả loại khô (gốc)
--   ... chênh lệch tính tổng, không so từng trạng thái; mục tiêu là kiểm soát hao hụt chung ... Gò Dầu dùng hộp PVH";
--   10:03 duyệt D1–D9 ("liệt kê tất cả các loại hạt và nguyên liệu ... D4 chưa có tỷ lệ ngâm thì coi như 1:1");
--   16/12 21:09 "Đối chiếu không bắt chọn lý do, tạm chọn sẵn 'Do app và đang thử nghiệm'"; 17/12 10:15 "còn lại ok rồi làm đi".
-- Cách làm:
--   * Mỗi nguyên liệu gốc có các trạng thái được cân (ingredients.weigh_states: goc, ngam, san, dong) và nhãn "sẵn dùng" (ready_label).
--   * Chi nhánh cân từng phần (trạng thái, hộp, số hộp, tổng cân) và đếm phần đã đong theo ly (món, số ly tươi, cấp đông).
--   * App quy mọi phần về gam gốc: gốc 1:1; đã ngâm ÷ soak_ratio (đang 1); sẵn dùng, cấp đông, theo ly ÷ cook_ratio.
--   * Lẽ ra còn quy gốc = tổng sổ của mọi mặt hàng trạng thái của nguyên liệu đó (gốc, đã ngâm, đã nấu, cấp đông) trừ phần nằm trong chai tồn/hủy.
--   * Lưu: mỗi sổ trạng thái được chỉnh (count_adjust) về đúng số cân của trạng thái đó; day_end_weighs ghi MỘT dòng tổng mỗi nguyên liệu (basis = 'raw').
--   * Dòng vượt mức không có lý do thì lấy lý do mặc định org_kitchen_settings.weigh_default_reason (null = tắt, bắt chọn như cũ).
--   * Trả về bếp hàng hết hạn: giữ như 0104 nhưng chỉ phần "sẵn dùng" và phần theo ly tươi; cấp đông không trả.
--   * Hộp dùng chung cả chuỗi: fn_weigh_boxes trả mọi hộp đang dùng của tổ chức (không đổi RLS bảng org_boxes).
--   * Phiếu giao theo ly: fn_transfer_cup_lines tách món × số ly thành dòng đồ đã nấu (tươi) hoặc cấp đông theo công thức.
-- Tương thích ngược: app cũ gửi {ingredient_id: mặt hàng đã nấu hoặc syrup, gross, tare} vẫn được hiểu (đã nấu → sẵn dùng, syrup → gốc).
-- Kiểm thử: tests/db/t_85_kiem_nguyen_lieu_tong.sql

-- 1. Cột mới
alter table public.ingredients add column if not exists weigh_states text[];
alter table public.ingredients add column if not exists ready_label text;
comment on column public.ingredients.weigh_states is '0181: trạng thái chi nhánh cân cuối ngày: goc, ngam, san (sẵn dùng), dong (cấp đông). Null = chỉ goc.';
comment on column public.ingredients.ready_label is '0181: "sẵn dùng" của nguyên liệu này là gì (đã nấu, đã rang, đã ngâm...). Hiện dưới tên lúc cân.';
alter table public.org_kitchen_settings add column if not exists weigh_default_reason text default 'Do app và đang thử nghiệm';
comment on column public.org_kitchen_settings.weigh_default_reason is '0181: lý do chọn sẵn cho dòng lệch vượt mức lúc cân cuối ngày. Null = bắt chọn lý do.';
alter table public.day_end_weighs add column if not exists basis text not null default 'item';
do $$ begin
  alter table public.day_end_weighs add constraint day_end_weighs_basis_check check (basis in ('item', 'raw'));
exception when duplicate_object then null; end $$;
comment on column public.day_end_weighs.basis is '0181: item = dòng cũ theo mặt hàng đã nấu; raw = tổng quy về gam gốc của một nguyên liệu (ingredient_id là nguyên liệu gốc).';

create table if not exists public.day_end_weigh_parts (
  id uuid primary key default gen_random_uuid(),
  day_end_id uuid not null references public.day_ends(id),
  ingredient_id uuid not null references public.ingredients(id),
  item_id uuid not null references public.ingredients(id),
  state text not null check (state in ('goc', 'ngam', 'san', 'dong', 'ly_tuoi', 'ly_dong', 'het')),
  box_id uuid references public.org_boxes(id),
  box_label text,
  tare_each numeric not null default 0 check (tare_each >= 0),
  box_count int not null default 1 check (box_count >= 0),
  gross_qty numeric not null default 0 check (gross_qty >= 0),
  net_qty numeric not null default 0 check (net_qty >= 0),
  item_qty numeric not null default 0,
  raw_qty numeric not null default 0,
  product_id uuid references public.products(id),
  cups int check (cups is null or cups >= 0),
  created_at timestamptz not null default now()
);
comment on table public.day_end_weigh_parts is '0181: từng phần cân (trạng thái, hộp, số hộp, tổng cân) và phần đong theo ly lúc ghi cuối ngày.';
create index if not exists day_end_weigh_parts_day_end on public.day_end_weigh_parts (day_end_id);
alter table public.day_end_weigh_parts enable row level security;
drop policy if exists day_end_weigh_parts_read on public.day_end_weigh_parts;
create policy day_end_weigh_parts_read on public.day_end_weigh_parts for select to authenticated
  using (exists (select 1 from day_ends d where d.id = day_end_weigh_parts.day_end_id and public.can_access_outlet(d.outlet_id)));
grant select on public.day_end_weigh_parts to authenticated;

-- 2. Trạng thái cân từng nguyên liệu (Tùng 16/12 21:09, 21:16; 17/12 09:41)
update public.ingredients set weigh_states = array['goc', 'ngam', 'san', 'dong'], ready_label = case when code = 'gao_lut' then 'đã rang' else 'đã nấu' end
 where code in ('dau_do', 'u_f07d2f0a', 'gao_lut') and cooked_of is null and soaked_of is null and frozen_of is null;
update public.ingredients set weigh_states = array['goc', 'san', 'dong'], ready_label = 'đã ngâm'
 where code in ('dieu', 'hanh_nhan', 'oc_cho') and cooked_of is null and soaked_of is null and frozen_of is null;
update public.ingredients set weigh_states = array['goc', 'san', 'dong'],
       ready_label = case code when 'me' then 'đã rang' when 'bap' then 'đã nấu' when 'thanh_long' then 'ruột đã tách' else 'đã hấp' end
 where code in ('me', 'bap', 'bi_do', 'khoai', 'thanh_long') and cooked_of is null and soaked_of is null and frozen_of is null;

-- 3. Bản đồ mặt hàng trạng thái → nguyên liệu gốc, kèm hệ số quy gốc (gam gốc = số trên sổ × factor)
create or replace function public._weigh_map(p_org uuid)
returns table(item_id uuid, raw_id uuid, kind text, factor numeric)
language sql stable security definer set search_path = public as $$
  select r.id, r.id, 'goc', 1::numeric from ingredients r
   where r.org_id = p_org and r.cooked_of is null and r.soaked_of is null and r.frozen_of is null
  union all
  select c.id, c.cooked_of, 'san', 1 / public._yield(c.cooked_of) from ingredients c where c.org_id = p_org and c.cooked_of is not null
  union all
  select s.id, s.soaked_of, 'ngam', 1 / coalesce((select nullif(r.soak_ratio, 0) from ingredients r where r.id = s.soaked_of), 1)
    from ingredients s where s.org_id = p_org and s.soaked_of is not null
  union all
  select f.id, c.cooked_of, 'dong', 1 / public._yield(c.cooked_of)
    from ingredients f join ingredients c on c.id = f.frozen_of where f.org_id = p_org and c.cooked_of is not null
$$;
revoke all on function public._weigh_map(uuid) from public, anon, authenticated;

-- Mặt hàng trên sổ và hệ số (số trên sổ = số cân × factor) cho một trạng thái cân của nguyên liệu gốc. Không tạo mặt hàng mới.
create or replace function public._weigh_item(p_outlet uuid, p_raw uuid, p_state text)
returns table(item_id uuid, factor numeric)
language plpgsql stable security definer set search_path = public as $$
declare r ingredients; v_cooked uuid; v_soaked uuid; v_sells boolean;
begin
  select * into r from ingredients where id = p_raw;
  select sells_cooked into v_sells from outlets where id = p_outlet;
  select id into v_cooked from ingredients where cooked_of = p_raw order by created_at limit 1;
  select id into v_soaked from ingredients where soaked_of = p_raw order by created_at limit 1;
  if p_state = 'ngam' then
    if v_soaked is not null then return query select v_soaked, 1::numeric; return; end if;
    return query select p_raw, 1 / coalesce(nullif(r.soak_ratio, 0), 1); return;
  end if;
  if p_state in ('san', 'dong') then
    if r.cooked_at_kitchen and v_cooked is not null then return query select v_cooked, 1::numeric; return; end if;
    return query select p_raw, 1 / public._yield(p_raw); return;
  end if;
  -- goc: hàng bán ra trừ vào đồ đã nấu mà nguyên liệu không có trạng thái sẵn dùng để cân (đậu phộng rang sẵn) thì ghi vào đồ đã nấu
  if coalesce(v_sells, false) and r.cooked_at_kitchen and v_cooked is not null and not ('san' = any (coalesce(r.weigh_states, array['goc']))) then
    return query select v_cooked, public._yield(p_raw); return;
  end if;
  return query select p_raw, 1::numeric;
end $$;
revoke all on function public._weigh_item(uuid, uuid, text) from public, anon, authenticated;

-- Mặt hàng trên sổ mà một nguyên liệu trong công thức bị trừ khi bán ở cơ sở này (giống _stock_item, _stock_qty nhưng không tạo mặt hàng)
create or replace function public._weigh_ledger(p_outlet uuid, p_ing uuid, p_qty numeric)
returns table(item_id uuid, qty numeric)
language sql stable security definer set search_path = public as $$
  select coalesce(c.id, p_ing), case when c.id is null then p_qty / public._yield(p_ing) else p_qty end
    from (select 1) one
    left join lateral (select c.id from ingredients c join ingredients r on r.id = c.cooked_of join outlets o on o.id = p_outlet
                        where c.cooked_of = p_ing and r.cooked_at_kitchen and o.sells_cooked order by c.created_at limit 1) c on true
$$;
revoke all on function public._weigh_ledger(uuid, uuid, numeric) from public, anon, authenticated;

-- 4. Danh sách nguyên liệu phải cân: mọi nguyên liệu gốc tính bằng g, ml (hạt, bột, đường, syrup). required = sổ quy gốc khác 0 hoặc hôm nay có ghi.
drop function if exists public._weigh_items(uuid, date);
create or replace function public._weigh_items(p_outlet uuid, p_date date)
returns table(ingredient_id uuid, name text, unit text, sort_order int, grp text, states text[], ready_label text, ratio numeric, required boolean)
language sql stable security definer set search_path = public as $$
  with o as (
    select o.* from outlets o where o.id = p_outlet and o.sells_cooked and o.weigh_enabled
       and coalesce((select k.weigh_enabled from org_kitchen_settings k where k.org_id = o.org_id), true)
  ), m as (select * from o cross join lateral public._weigh_map(o.org_id) mp),
  bk as (
    select m.raw_id, sum(sm.qty_delta * m.factor) q, bool_or(sm.business_date = p_date) today
      from m join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id
     group by m.raw_id
  )
  select r.id, r.name, r.unit, r.sort_order, r.grp, coalesce(r.weigh_states, array['goc']), r.ready_label, public._yield(r.id),
         coalesce(abs(bk.q) >= 0.05 or bk.today, false)
    from o join ingredients r on r.org_id = o.org_id and r.status = 'active' and r.cooked_of is null and r.soaked_of is null and r.frozen_of is null
           and r.unit in ('g', 'ml') and r.grp in ('main', 'additive', 'made')
    left join bk on bk.raw_id = r.id
$$;
revoke all on function public._weigh_items(uuid, date) from public, anon, authenticated;

-- 5. Đọc phần cân từ app. Phần tử của weighs:
--   {ingredient_id: gốc, lines: [{state, box_id, box_label, tare, n, gross}], empty, reason, note}  (app mới)
--   {product_id, fresh, frozen}                                                                    (phần đong theo ly)
--   {ingredient_id: đã nấu hoặc syrup, gross, tare, reason, note}                                  (app cũ)
create or replace function public._weigh_parts(p_outlet uuid, p_date date, p_weighs jsonb)
returns table(ingredient_id uuid, item_id uuid, state text, box_id uuid, box_label text, tare_each numeric, box_count int,
              gross_qty numeric, net_qty numeric, item_qty numeric, raw_qty numeric, product_id uuid, cups int)
language plpgsql stable security definer set search_path = public as $$
declare x jsonb; l jsonb; v_raw uuid; v_item uuid; v_f numeric; v_st text; g numeric; t numeric; n int; ri record; k text; q int; v_org uuid; i ingredients;
begin
  select org_id into v_org from outlets where id = p_outlet;
  for x in select * from jsonb_array_elements(coalesce(p_weighs, '[]'::jsonb)) loop
    if x ? 'product_id' then
      foreach k in array array['fresh', 'frozen'] loop
        q := coalesce(nullif(x->>k, '')::int, 0);
        if q < 0 then raise exception 'Số ly không được âm' using errcode = 'P0001'; end if;
        continue when q = 0;
        for ri in select r2.ingredient_id ing, r2.qty from recipe_items r2 join ingredients ii on ii.id = r2.ingredient_id and ii.grp <> 'packaging'
                   where r2.recipe_id = public.current_recipe((x->>'product_id')::uuid, p_date) loop
          select lg.item_id, lg.qty * q into v_item, g from public._weigh_ledger(p_outlet, ri.ing, ri.qty) lg;
          select mp.raw_id, mp.factor into v_raw, v_f from public._weigh_map(v_org) mp where mp.item_id = v_item;
          return query select coalesce(v_raw, ri.ing), v_item, case k when 'fresh' then 'ly_tuoi' else 'ly_dong' end, null::uuid, null::text, 0::numeric, 0,
                              0::numeric, ri.qty * q, g, g * coalesce(v_f, 1), (x->>'product_id')::uuid, q;
        end loop;
      end loop;
      continue;
    end if;
    if x ? 'lines' or coalesce((x->>'empty')::boolean, false) then
      v_raw := (x->>'ingredient_id')::uuid;
      if not exists (select 1 from ingredients where id = v_raw and org_id = v_org and cooked_of is null and soaked_of is null and frozen_of is null) then
        raise exception 'Nguyên liệu cân không đúng. Tải lại trang rồi cân lại.' using errcode = 'P0001';
      end if;
      if coalesce(jsonb_array_length(x->'lines'), 0) = 0 then
        return query select v_raw, v_raw, 'het', null::uuid, null::text, 0::numeric, 0, 0::numeric, 0::numeric, 0::numeric, 0::numeric, null::uuid, null::int;
        continue;
      end if;
      for l in select * from jsonb_array_elements(x->'lines') loop
        v_st := coalesce(l->>'state', 'goc');
        if v_st not in ('goc', 'ngam', 'san', 'dong') then raise exception 'Trạng thái cân không đúng: %', v_st using errcode = 'P0001'; end if;
        g := coalesce(nullif(l->>'gross', '')::numeric, 0); t := coalesce(nullif(l->>'tare', '')::numeric, 0); n := coalesce(nullif(l->>'n', '')::int, 1);
        if g < 0 or t < 0 or n < 1 then raise exception 'Số cân không được âm, số hộp từ 1' using errcode = 'P0001'; end if;
        if t * n > g then
          raise exception '% cân % g nhẹ hơn % hộp (% g). Cân lại hoặc chọn đúng hộp.', (select name from ingredients where id = v_raw), g, n, t * n using errcode = 'P0001';
        end if;
        select wi.item_id, wi.factor into v_item, v_f from public._weigh_item(p_outlet, v_raw, v_st) wi;
        return query select v_raw, v_item, v_st, nullif(l->>'box_id', '')::uuid, left(nullif(l->>'box_label', ''), 80), t, n, g, g - t * n,
                            (g - t * n) * v_f, (g - t * n) * v_f * (select mp.factor from public._weigh_map(v_org) mp where mp.item_id = v_item), null::uuid, null::int;
      end loop;
      continue;
    end if;
    -- App cũ: một dòng theo mặt hàng đã nấu (hoặc syrup), số cân đã trừ bì
    select * into i from ingredients where id = (x->>'ingredient_id')::uuid;
    if i.id is null or (i.cooked_of is null and i.code <> 'syrup') then
      raise exception 'App đã có bản mới cho bước cân. Tải lại trang rồi cân lại.' using errcode = 'P0001';
    end if;
    g := coalesce(nullif(x->>'gross', '')::numeric, 0); t := coalesce(nullif(x->>'tare', '')::numeric, 0);
    if g < 0 or t < 0 then raise exception 'Số cân không được âm' using errcode = 'P0001'; end if;
    select mp.raw_id, mp.factor into v_raw, v_f from public._weigh_map(v_org) mp where mp.item_id = i.id;
    return query select v_raw, i.id, case when i.cooked_of is not null then 'san' else 'goc' end, null::uuid, null::text, t, 1, g,
                        greatest(g - t, 0), greatest(g - t, 0), greatest(g - t, 0) * v_f, null::uuid, null::int;
  end loop;
end $$;
revoke all on function public._weigh_parts(uuid, date, jsonb) from public, anon, authenticated;

-- 6. Đối chiếu theo tổng quy gốc. Trả mọi nguyên liệu đã cân hoặc bắt buộc cân (counted = false là chưa cân).
drop function if exists public._weigh_calc(uuid, date, jsonb, jsonb, boolean);
create or replace function public._weigh_calc(p_outlet uuid, p_date date, p_lines jsonb, p_weighs jsonb, p_pending_waste boolean)
returns table(ingredient_id uuid, name text, unit text, net_qty numeric, expected_qty numeric, diff_qty numeric, used_qty numeric, limit_qty numeric,
              over boolean, counted boolean, required boolean, parts jsonb, items jsonb)
language plpgsql stable security definer set search_path = public as $$
declare v_pct numeric; v_min numeric; v_org uuid;
begin
  select o.org_id into v_org from outlets o where o.id = p_outlet;
  select coalesce(max(s.diff_pct), 5), coalesce(max(s.diff_min_g), 3) into v_pct, v_min from org_kitchen_settings s where s.org_id = v_org;
  return query
  with it as (select * from public._weigh_items(p_outlet, p_date)),
  mp as (select * from public._weigh_map(v_org)),
  pt as (select * from public._weigh_parts(p_outlet, p_date, p_weighs)),
  need as (
    -- nguyên liệu nằm trong chai tồn (và chai hủy khi chưa trừ kho), theo mặt hàng thật sự bị trừ ở chi nhánh này
    select lg.item_id, sum(case when k.kind = 'left' then lg.qty else 0 end) in_left, sum(case when k.kind = 'waste' then lg.qty else 0 end) in_waste
      from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l
      cross join lateral (values ('left', coalesce((l->>'left_qty')::int, 0)), ('waste', coalesce((l->>'waste_qty')::int, 0))) k(kind, q)
      cross join lateral public._parts_stock_need((l->>'product_id')::uuid, public.current_recipe((l->>'product_id')::uuid, p_date), 'chai', null, k.q) n
      join ingredients ni on ni.id = n.ingredient_id and ni.grp <> 'packaging'
      cross join lateral public._weigh_ledger(p_outlet, n.ingredient_id, n.qty) lg
     where k.q > 0
     group by lg.item_id
  ),
  bk as (
    select m.item_id, coalesce(sum(sm.qty_delta), 0) q,
           coalesce(sum(-sm.qty_delta) filter (where sm.business_date = p_date and sm.reason = 'sale_packaging'), 0) used
      from mp m join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id
       and not (p_pending_waste and exists (select 1 from day_ends d where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active'
                 and ((sm.ref_table = 'day_ends' and sm.ref_id = d.id)
                      or (sm.ref_table = 'stock_transfers' and sm.ref_id in (select t.id from stock_transfers t where t.day_end_id = d.id)))))
     group by m.item_id
  ),
  per_item as (
    select m.raw_id, m.item_id, m.factor,
           coalesce(bk.q, 0) - coalesce(need.in_left, 0) - case when p_pending_waste then coalesce(need.in_waste, 0) else 0 end as expected,
           coalesce(bk.used, 0) used,
           coalesce((select sum(p.item_qty) from pt p where p.item_id = m.item_id and p.state <> 'het'), 0) counted
      from mp m left join bk on bk.item_id = m.item_id left join need on need.item_id = m.item_id
     where m.raw_id in (select it.ingredient_id from it)
  ),
  per_raw as (
    select pi.raw_id, sum(pi.counted * pi.factor) net, sum(pi.expected * pi.factor) expected, sum(pi.used * pi.factor) used,
           jsonb_agg(jsonb_build_object('item_id', pi.item_id, 'counted', pi.counted, 'expected', pi.expected))
             filter (where pi.counted <> 0 or pi.expected <> 0) items
      from per_item pi group by pi.raw_id
  ),
  by_state as (
    select p.ingredient_id raw_id, jsonb_agg(jsonb_build_object('state', s.state, 'net', s.net, 'raw', s.raw) order by s.ord) parts
      from (select p2.ingredient_id, p2.state, sum(p2.net_qty) net, sum(p2.raw_qty) raw,
                   array_position(array['goc', 'ngam', 'san', 'dong', 'ly_tuoi', 'ly_dong', 'het'], p2.state) ord
              from pt p2 group by p2.ingredient_id, p2.state) s
      join (select distinct pt.ingredient_id from pt) p on p.ingredient_id = s.ingredient_id
     group by p.ingredient_id
  )
  select it.ingredient_id, it.name, it.unit, round(pr.net, 1), round(pr.expected, 1), round(pr.net, 1) - round(pr.expected, 1),
         round(pr.used, 1), round(greatest(pr.used * v_pct / 100, v_min), 1),
         abs(round(pr.net, 1) - round(pr.expected, 1)) > round(greatest(pr.used * v_pct / 100, v_min), 1),
         bs.raw_id is not null, it.required, coalesce(bs.parts, '[]'::jsonb), coalesce(pr.items, '[]'::jsonb)
    from it join per_raw pr on pr.raw_id = it.ingredient_id
    left join by_state bs on bs.raw_id = it.ingredient_id
   where bs.raw_id is not null or it.required
   order by it.sort_order, it.name;
end $$;
revoke all on function public._weigh_calc(uuid, date, jsonb, jsonb, boolean) from public, anon, authenticated;

-- 7. Danh sách cân cho app: nguyên liệu, trạng thái, nhãn sẵn dùng, tỷ lệ, có bắt buộc không; lô đã nấu sắp trả về bếp
create or replace function public.fn_day_end_weigh_items(p_outlet uuid, p_date date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.vn_today());
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', i.ingredient_id, 'name', i.name, 'unit', i.unit, 'grp', i.grp,
            'states', to_jsonb(i.states), 'ready_label', i.ready_label, 'ratio', i.ratio, 'required', i.required,
            'cooked_on', lot.cooked_on, 'sell_until', lot.sell_until, 'kitchen', (select name from outlets where id = lot.kitchen_id),
            'returns', lot.sell_until is not null and lot.sell_until <= v_date) order by i.sort_order, i.name)
    from public._weigh_items(p_outlet, v_date) i
    left join lateral (select c.id from ingredients c where c.cooked_of = i.ingredient_id order by c.created_at limit 1) ck on true
    left join lateral public._cooked_last_lot(p_outlet, ck.id) lot on ck.id is not null), '[]'::jsonb);
end $$;

create or replace function public.fn_day_end_weigh_check(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today()); v_miss text;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select string_agg(c.name, ', ') into v_miss
    from public._weigh_calc(v_outlet, v_date, coalesce(p->'lines', '[]'::jsonb), coalesce(p->'weighs', '[]'::jsonb), true) c where not c.counted;
  if v_miss is not null then
    raise exception 'Còn nguyên liệu chưa cân: %. Cân, bấm Hết, hoặc bấm Còn lại coi như hết rồi mới xem được đối chiếu.', v_miss using errcode = 'P0001';
  end if;
  -- money: lệch × giá chuẩn gốc; default_reason: lý do app chọn sẵn cho dòng vượt mức (null = bắt chọn)
  return coalesce((select jsonb_agg(to_jsonb(c) - 'items' - 'counted' - 'required'
                     || jsonb_build_object('money', round(c.diff_qty * coalesce(public._std_unit_cost(c.ingredient_id, v_date), 0)),
                                           'default_reason', (select s.weigh_default_reason from org_kitchen_settings s join outlets o on o.org_id = s.org_id where o.id = v_outlet)))
                     from public._weigh_calc(v_outlet, v_date, coalesce(p->'lines', '[]'::jsonb), coalesce(p->'weighs', '[]'::jsonb), true) c), '[]'::jsonb);
end $$;

-- 8. Lưu lúc ghi cuối ngày
create or replace function public._post_day_end_weighs(p_outlet uuid, p_date date, p_day_end uuid, p_lines jsonb, p_weighs jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare c record; x jsonb; v_over int := 0; v_names text := ''; k record; v_miss text; v_reason text; v_default text; it jsonb; v_org uuid; d numeric;
begin
  if not exists (select 1 from public._weigh_items(p_outlet, p_date)) then return; end if;
  select org_id into v_org from outlets where id = p_outlet;
  select s.weigh_default_reason into v_default from org_kitchen_settings s where s.org_id = v_org;
  select string_agg(cc.name, ', ') into v_miss from public._weigh_calc(p_outlet, p_date, p_lines, p_weighs, false) cc where not cc.counted;
  if v_miss is not null then
    raise exception 'Chưa cân đủ nguyên liệu: %. Quay lại bước Cân nguyên liệu, cân hoặc bấm Hết rồi lưu lại.', v_miss using errcode = 'P0001';
  end if;
  for c in select * from public._weigh_calc(p_outlet, p_date, p_lines, p_weighs, false) loop
    -- lý do, ghi chú: phần tử app gửi cho nguyên liệu này (app mới theo gốc; app cũ theo mặt hàng đã nấu)
    select e into x from jsonb_array_elements(coalesce(p_weighs, '[]'::jsonb)) e
     where (e->>'ingredient_id')::uuid = c.ingredient_id
        or ((e->>'ingredient_id')::uuid in (select mp.item_id from public._weigh_map(v_org) mp where mp.raw_id = c.ingredient_id) and not e ? 'lines')
     limit 1;
    v_reason := left(nullif(btrim(coalesce(x->>'reason', '')), ''), 120);
    if c.over and v_reason is null then v_reason := nullif(btrim(coalesce(v_default, '')), ''); end if;
    if c.over and v_reason is null then
      raise exception '% lệch % %, vượt mức cho phép. Quay lại bước Đối chiếu và chọn lý do cho dòng này.', c.name, round(c.diff_qty), c.unit using errcode = 'P0001';
    end if;
    insert into day_end_weighs (day_end_id, ingredient_id, gross_qty, tare_qty, net_qty, expected_qty, diff_qty, used_qty, limit_qty, over, reason, note, basis)
    select p_day_end, c.ingredient_id, coalesce(sum(p.gross_qty), 0), coalesce(sum(p.tare_each * p.box_count), 0), greatest(c.net_qty, 0), c.expected_qty, c.diff_qty,
           c.used_qty, c.limit_qty, c.over, v_reason, left(nullif(btrim(coalesce(x->>'note', '')), ''), 200), 'raw'
      from public._weigh_parts(p_outlet, p_date, p_weighs) p where p.ingredient_id = c.ingredient_id;
    -- Chỉnh từng sổ trạng thái về đúng số cân của trạng thái đó
    for it in select * from jsonb_array_elements(c.items) loop
      d := round((it->>'counted')::numeric - (it->>'expected')::numeric, 3);
      if d <> 0 then
        insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
        values (p_outlet, (it->>'item_id')::uuid, d, 'count_adjust', 'day_ends', p_day_end, p_date);
      end if;
    end loop;
    if c.over then
      v_over := v_over + 1;
      v_names := v_names || case when v_names = '' then '' else ', ' end || c.name || case when c.diff_qty < 0 then ' thiếu ' else ' thừa ' end
                 || round(abs(c.diff_qty)) || ' ' || c.unit;
    end if;
  end loop;
  insert into day_end_weigh_parts (day_end_id, ingredient_id, item_id, state, box_id, box_label, tare_each, box_count, gross_qty, net_qty, item_qty, raw_qty, product_id, cups)
  select p_day_end, p.ingredient_id, p.item_id, p.state, p.box_id, p.box_label, p.tare_each, p.box_count, p.gross_qty, p.net_qty, p.item_qty, p.raw_qty, p.product_id, p.cups
    from public._weigh_parts(p_outlet, p_date, p_weighs) p
   where p.ingredient_id in (select ingredient_id from day_end_weighs where day_end_id = p_day_end)
     and (p.box_id is null or exists (select 1 from org_boxes b where b.id = p.box_id));
  if v_over > 0 then
    perform public._notify(p_outlet, 'info', 'warn', 'Nguyên liệu lệch vượt mức ngày ' || to_char(p_date, 'DD/MM'), left(v_names, 300), '/bao-cao-ngay', 'weigh-over-' || p_day_end, 'managers');
  end if;

  -- Trả về bếp (0104): mặt hàng đã nấu có lô mới nhất đã hết hạn bán thì trả phần sẵn dùng và phần theo ly tươi vừa cân; cấp đông giữ lại
  for k in
    select lot.kitchen_id, jsonb_agg(jsonb_build_object('ingredient_id', p.item_id, 'qty', round(p.q, 1), 'cooked_on', lot.cooked_on)) as lines
      from (select dp.item_id, sum(dp.item_qty) q from day_end_weigh_parts dp join ingredients ci on ci.id = dp.item_id and ci.cooked_of is not null
             where dp.day_end_id = p_day_end and dp.state in ('san', 'ly_tuoi') group by dp.item_id having round(sum(dp.item_qty), 1) > 0) p
      cross join lateral public._cooked_last_lot(p_outlet, p.item_id) lot
     where lot.sell_until <= p_date
     group by lot.kitchen_id
  loop
    perform public.fn_send_transfer(jsonb_build_object('from_outlet', p_outlet, 'to_outlet', k.kitchen_id, 'kind', 'return_expired', 'day_end_id', p_day_end,
      'client_id', md5('tra-ve-' || p_day_end::text || '-' || k.kitchen_id::text)::uuid, 'lines', k.lines,
      'note', 'Hết hạn bán · ghi cuối ngày ' || to_char(p_date, 'DD/MM')));
  end loop;
end $$;
revoke all on function public._post_day_end_weighs(uuid, date, uuid, jsonb, jsonb) from public, anon, authenticated;

-- 9. Chi tiết phần cân của một lần ghi cuối ngày (màn Báo cáo cuối ngày)
create or replace function public.fn_day_end_weigh_detail(p_day_end uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_outlet uuid;
begin
  select outlet_id into v_outlet from day_ends where id = p_day_end;
  if auth.uid() is null or v_outlet is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', w.ingredient_id, 'name', coalesce(raw.name, i.name), 'unit', i.unit, 'basis', w.basis,
            'net_qty', w.net_qty, 'expected_qty', w.expected_qty, 'diff_qty', w.diff_qty, 'limit_qty', w.limit_qty, 'over', w.over, 'reason', w.reason, 'note', w.note,
            'money', round(w.diff_qty * coalesce(public._std_unit_cost(w.ingredient_id, d.business_date), 0)),
            'parts', coalesce((select jsonb_agg(jsonb_build_object('state', s.state, 'net', s.net, 'raw', s.raw)) from (
                        select p.state, sum(p.net_qty) net, sum(p.raw_qty) raw from day_end_weigh_parts p
                         where p.day_end_id = w.day_end_id and p.ingredient_id = w.ingredient_id group by p.state) s), '[]'::jsonb))
            order by w.over desc, i.sort_order, i.name)
    from day_end_weighs w join day_ends d on d.id = w.day_end_id join ingredients i on i.id = w.ingredient_id left join ingredients raw on raw.id = i.cooked_of
   where w.day_end_id = p_day_end), '[]'::jsonb);
end $$;
grant execute on function public.fn_day_end_weigh_detail(uuid) to authenticated;

-- 10. Hộp dùng chung cả chuỗi (Tùng 17/12 09:41 "Gò Dầu dùng hộp PVH")
create or replace function public.fn_weigh_boxes(p_outlet uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'tare_g', b.tare_g, 'outlet_id', b.outlet_id) order by b.tare_g, b.sort_order, b.name)
    from org_boxes b where b.org_id = (select org_id from outlets where id = p_outlet) and b.status = 'active'), '[]'::jsonb);
end $$;
grant execute on function public.fn_weigh_boxes(uuid) to authenticated;

-- 11. Phiếu giao theo ly (PG02): tách món × số ly thành dòng đồ đã nấu (tươi, kèm ngày nấu) và cấp đông theo công thức hiện hành
create or replace function public.fn_transfer_cup_lines(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_from uuid := (p->>'from_outlet')::uuid; x jsonb; ri record; k text; q int; v_item uuid; v_out jsonb := '[]'::jsonb; v_date date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(v_from) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  for x in select * from jsonb_array_elements(coalesce(p->'cups', '[]'::jsonb)) loop
    foreach k in array array['fresh', 'frozen'] loop
      q := coalesce(nullif(x->>k, '')::int, 0);
      if q < 0 then raise exception 'Số ly không được âm' using errcode = 'P0001'; end if;
      continue when q = 0;
      for ri in select r2.ingredient_id ing, r2.qty from recipe_items r2 join ingredients ii on ii.id = r2.ingredient_id and ii.grp <> 'packaging'
                 where r2.recipe_id = public.current_recipe((x->>'product_id')::uuid, v_date) loop
        if exists (select 1 from ingredients where id = ri.ing and cooked_at_kitchen) then
          v_item := public._cooked_item(ri.ing);
          if k = 'frozen' then v_item := public._frozen_item(v_item); end if;
        else v_item := ri.ing; end if;
        v_out := v_out || jsonb_build_object('ingredient_id', v_item, 'qty', ri.qty * q, 'frozen', k = 'frozen');
      end loop;
    end loop;
  end loop;
  -- Gộp cùng mặt hàng
  return coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', y.id, 'qty', y.q, 'frozen', y.f, 'name', i.name, 'unit', i.unit) order by i.sort_order, i.name)
    from (select (e->>'ingredient_id')::uuid id, sum((e->>'qty')::numeric) q, bool_or((e->>'frozen')::boolean) f from jsonb_array_elements(v_out) e group by 1) y
    join ingredients i on i.id = y.id), '[]'::jsonb);
end $$;
grant execute on function public.fn_transfer_cup_lines(jsonb) to authenticated;
