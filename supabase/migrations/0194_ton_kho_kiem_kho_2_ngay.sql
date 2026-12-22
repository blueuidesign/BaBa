-- 0194 · Tồn kho, Kiểm kho, Kiểm nguyên liệu tồn (việc 16, thiết kế TK07, TK10–TK19, KO01–KO06, KM01–KM06; Tùng 22/12/2026 20:46, 21:07, 21:13).
-- Vì sao: Tùng 20:46 "2 ngày mới kiểm nguyên liệu tồn một lần", "từng món cũng có chức năng bỏ qua"; "Đúng 1 loại card thôi"; dây gai "tính theo mét. Mỗi lần dùng thì trừ 0.6m";
--   Kiểm kho "chủ chi nhánh cần chọn có ghi Hao hụt không". 21:07 trả lời D1–D7. 21:13 dây gai 570 đ một mét, bắp luộc.
-- Cách làm:
--   * Một loại card (card_moi), dây gai tính mét (day_gai_m). Chai và ly đều trừ 1 card, 0,6 m dây. Card cũ, dây cũ ngừng dùng; đơn cũ không đổi.
--   * Bao bì chai, ly có giá mới từ ngày chạy; đơn đã ghi giữ giá vốn cũ.
--   * Kiểm nguyên liệu tồn: bắt buộc khi lần cân thật gần nhất cách từ weigh_every_days ngày. Ngày không bắt buộc gửi weighs rỗng thì lưu được (day_ends.weigh_skipped).
--   * Bỏ qua một loại (skip): máy chủ tự lấy số cuối ngày hôm qua cộng phần nhận thêm hôm nay, ghi day_end_weighs.estimated; vẫn so với lẽ ra còn; không trả bếp loại này.
--   * Lượng dùng và mức cho phép lệch tính từ lần cân thật gần nhất của từng loại.
--   * Kiểm kho: mode = 'reset' (chỉ chủ, admin) không ghi Hao hụt; loại đếm lần đầu là mốc (baseline), không tính thừa thiếu; nhận cả số cân nguyên liệu (weighs).
-- Tương thích ngược: app cũ gửi đủ số cân như trước vẫn lưu được; fn_post_count không gửi mode thì như cũ.
-- Kiểm thử: tests/db/t_94_kiem_2_ngay_mot_card.sql

-- 1. Đơn vị mét, nhãn chế biến
alter table public.ingredients drop constraint if exists ingredients_unit_check;
alter table public.ingredients add constraint ingredients_unit_check check (unit in ('g', 'ml', 'cai', 'm'));
alter table public.ingredients add column if not exists raw_label text, add column if not exists prep_label text, add column if not exists prep_next text;
comment on column public.ingredients.raw_label is '0194: hàng gốc cần làm gì để dùng được (Ngâm, rồi hấp).';
comment on column public.ingredients.prep_label is '0194: sơ chế của loại này là đã làm gì (đã ngâm); null = không có bước sơ chế.';
comment on column public.ingredients.prep_next is '0194: hàng sơ chế còn phải làm gì (Còn phải hấp).';
comment on column public.ingredients.ready_label is 'Sẵn dùng của loại này là đã làm gì (đã hấp, đã ngâm, đã rang).';

update public.ingredients i set raw_label = v.raw_label, prep_label = v.prep_label, prep_next = v.prep_next, ready_label = v.ready_label
  from (values
    ('dau_do', 'Ngâm, rồi hấp', 'đã ngâm', 'Còn phải hấp', 'đã hấp'),
    ('u_f07d2f0a', 'Ngâm, rồi hấp', 'đã ngâm', 'Còn phải hấp', 'đã hấp'),
    ('dau_den', 'Ngâm, rồi hấp', 'đã ngâm', 'Còn phải hấp', 'đã hấp'),
    ('gao_lut', 'Ngâm, rồi rang', 'đã ngâm', 'Còn phải rang', 'đã rang'),
    ('bap', 'Luộc cả trái, rồi tách hạt', 'đã luộc', 'Còn phải tách hạt', 'đã tách hạt'),
    ('dieu', 'Chỉ ngâm', null, null, 'đã ngâm'),
    ('oc_cho', 'Chỉ ngâm', null, null, 'đã ngâm'),
    ('hanh_nhan', 'Chỉ ngâm', null, null, 'đã ngâm'),
    ('me', 'Chỉ rang', null, null, 'đã rang'),
    ('bi_do', 'Gọt vỏ, bỏ ruột, hấp', null, null, 'đã hấp'),
    ('thanh_long', 'Gọt vỏ, dùng sống', null, null, 'đã gọt vỏ'),
    ('dau_phong', 'Mua đã rang sẵn, dùng ngay', null, null, null),
    ('cacao', 'Dùng ngay', null, null, null),
    ('matcha', 'Dùng ngay', null, null, null)
  ) v(code, raw_label, prep_label, prep_next, ready_label)
 where i.code = v.code and i.cooked_of is null and i.soaked_of is null and i.frozen_of is null;

-- 2. Một loại card, dây gai tính mét
update public.ingredients set code = 'card_moi', sort_order = 52 where code = 'u_ceaa9980'
   and not exists (select 1 from public.ingredients c where c.org_id = ingredients.org_id and c.code = 'card_moi');
insert into public.ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, default_min_qty, sort_order)
select o.id, 'card_moi', 'Card mới', 'packaging', 'cai', 'cai', 1, 'purchased', 0, 52 from public.orgs o
 where not exists (select 1 from public.ingredients c where c.org_id = o.id and c.code = 'card_moi');
insert into public.ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, default_min_qty, default_lead_days, sort_order, storage_note)
select d.org_id, 'day_gai_m', 'Dây gai buộc card', 'packaging', 'm', 'm', 1, 'purchased', 90, d.default_lead_days, 53, 'Mỗi chai, mỗi ly dùng 0,6 m.'
  from public.ingredients d where d.code = 'day_gai'
   and not exists (select 1 from public.ingredients c where c.org_id = d.org_id and c.code = 'day_gai_m');
update public.ingredients set status = 'retired' where status = 'active' and (code in ('card', 'card_trang', 'day_gai') or card_for_product is not null);
update public.packaging_rules r set ingredient_id = n.id, qty_per_unit = case when o.code = 'day_gai' then 0.6 else 1 end
  from public.ingredients o join public.ingredients n on n.org_id = o.org_id
 where o.id = r.ingredient_id and ((o.code = 'day_gai' and n.code = 'day_gai_m') or (o.code in ('card', 'card_trang') and n.code = 'card_moi'));

create or replace function public._parts_stock_need(p_product uuid, p_recipe uuid, p_container text, p_sugar text, p_qty numeric)
returns table(ingredient_id uuid, qty numeric) language sql stable security definer set search_path = public as $$
  select ri.ingredient_id, ri.qty * p_qty from recipe_items ri where ri.recipe_id = p_recipe
  union all
  select i.id, (case when p_sugar = 'less' then least(pd.cost_syrup_ml, 20) else pd.cost_syrup_ml end) * p_qty
    from products pd join ingredients i on i.org_id = pd.org_id and i.code = 'syrup'
   where pd.id = p_product and pd.cost_syrup_ml > 0
  union all
  select i.id, p_qty from products pd join ingredients i on i.org_id = pd.org_id
   where pd.id = p_product and i.code = any (case when coalesce(p_container, 'chai') = 'coc'
         then array['ly_giay', 'ong_hut', 'nhan', 'giay_chong_tran'] else array['chai_330', 'nhan'] end)
  union all
  -- Chai và ly đều buộc 1 card bằng 0,6 m dây (Tùng 22/12 20:46, D5 21:07)
  select i.id, p_qty * case i.code when 'day_gai_m' then 0.6 else 1 end
    from products pd join ingredients i on i.org_id = pd.org_id and i.code in ('card_moi', 'day_gai_m')
   where pd.id = p_product
$$;

-- Giá: dây 570 đ một mét (Tùng 21:13), Card mới 220 đ (D6). Bao bì lấy các khoản khác của bản đang dùng.
insert into public.ingredient_std_costs (org_id, ingredient_id, cost_per_unit, valid_from, note, created_by)
select i.org_id, i.id, case i.code when 'card_moi' then 220 else 570 end, public.vn_today(), '0194: Tùng 22/12/2026', null
  from public.ingredients i where i.code in ('card_moi', 'day_gai_m')
on conflict (org_id, ingredient_id, valid_from) do nothing;
insert into public.container_std_costs (org_id, container, cost_vnd, breakdown, valid_from, note, created_by)
select x.org_id, x.container, (select sum((b->>'cost')::int) from jsonb_array_elements(x.bd) b), x.bd, public.vn_today(),
       '0194: một loại card 220 đ, dây gai 0,6 m × 570 đ (Tùng 22/12/2026)', null
  from (select c.org_id, c.container,
               coalesce((select jsonb_agg(b.e order by b.ord) from jsonb_array_elements(c.breakdown) with ordinality b(e, ord)
                          where b.e->>'name' not ilike 'card%' and b.e->>'name' not ilike 'dây%'), '[]'::jsonb)
               || '[{"name": "Card mới", "cost": 220}, {"name": "Dây gai 0,6 m", "cost": 342}]'::jsonb as bd
          from (select distinct on (org_id, container) * from public.container_std_costs where valid_from <= public.vn_today()
                 order by org_id, container, valid_from desc, created_at desc) c
         where c.container in ('chai', 'coc') and not c.breakdown @> '[{"name": "Card mới"}]') x;

-- 3. Thiết lập
alter table public.org_kitchen_settings add column if not exists weigh_every_days int not null default 2 check (weigh_every_days between 1 and 14);
comment on column public.org_kitchen_settings.weigh_every_days is '0194: ít nhất mấy ngày cân nguyên liệu tồn một lần (1 = ngày nào cũng bắt buộc).';
alter table public.org_kitchen_settings alter column plan_days set default 2;
update public.org_kitchen_settings set plan_days = 2 where plan_days = 3; -- D7

-- 4. Kiểm nguyên liệu tồn
alter table public.day_ends add column if not exists weigh_skipped boolean not null default false;
comment on column public.day_ends.weigh_skipped is '0194: hôm đó không bắt buộc kiểm nguyên liệu tồn và người ghi không kiểm.';
alter table public.day_end_weighs add column if not exists estimated boolean not null default false, add column if not exists since_date date,
  add column if not exists prev_qty numeric, add column if not exists in_qty numeric, add column if not exists other_qty numeric;
comment on column public.day_end_weighs.estimated is '0194: không cân, ước tính như hôm qua (nút Bỏ qua của từng loại).';
comment on column public.day_end_weighs.since_date is '0194: ngày cân thật gần nhất trước đó; lượng dùng, mức cho phép tính từ đó. null = chưa cân lần nào.';

-- Lần cân thật gần nhất của từng nguyên liệu gốc trước một ngày
create or replace function public._last_weighs(p_outlet uuid, p_date date)
returns table(raw_id uuid, day_end_id uuid, business_date date, at timestamptz, net_qty numeric)
language sql stable security definer set search_path = public as $$
  select distinct on (coalesce(i.cooked_of, i.soaked_of, w.ingredient_id)) coalesce(i.cooked_of, i.soaked_of, w.ingredient_id), d.id, d.business_date, d.created_at,
         case when w.basis = 'raw' then w.net_qty else w.net_qty / public._yield(coalesce(i.cooked_of, w.ingredient_id)) end
    from day_ends d join day_end_weighs w on w.day_end_id = d.id and not w.estimated join ingredients i on i.id = w.ingredient_id
   where d.outlet_id = p_outlet and d.status = 'active' and d.business_date < p_date
   order by coalesce(i.cooked_of, i.soaked_of, w.ingredient_id), d.business_date desc, d.created_at desc
$$;

-- Lịch kiểm (D2): bắt buộc khi chưa kiểm lần nào hoặc lần kiểm gần nhất cách từ weigh_every_days ngày
create or replace function public._weigh_schedule(p_outlet uuid, p_date date)
returns table(enabled boolean, due boolean, every_days int, last_date date, last_at timestamptz, next_date date)
language sql stable security definer set search_path = public as $$
  select x.on_, x.on_ and (l.business_date is null or p_date - l.business_date >= x.every), x.every, l.business_date, l.at,
         case when l.business_date is null then p_date else greatest(p_date, l.business_date + x.every) end
    from (select exists (select 1 from public._weigh_items(p_outlet, p_date)) as on_,
                 coalesce((select s.weigh_every_days from org_kitchen_settings s join outlets o on o.org_id = s.org_id where o.id = p_outlet), 2) as every) x
    left join lateral (select w.business_date, w.at from public._last_weighs(p_outlet, p_date) w order by w.business_date desc, w.at desc limit 1) l on true
$$;

create or replace function public.fn_weigh_schedule(p_outlet uuid, p_date date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return (select to_jsonb(s) from public._weigh_schedule(p_outlet, coalesce(p_date, public.vn_today())) s);
end $$;

-- Ước tính như hôm qua (D1): sổ tới hết hôm qua, bỏ phần đang nằm trong chai tồn hôm qua, cộng hàng vào ra hôm nay (không tính bán, hủy, ghi cuối ngày). Không dưới 0.
create or replace function public._weigh_estimate(p_outlet uuid, p_date date)
returns table(raw_id uuid, item_id uuid, state text, item_qty numeric, frozen_qty numeric)
language sql stable security definer set search_path = public as $$
  with o as (select org_id from outlets where id = p_outlet),
  mp as (select m.* from o cross join lateral public._weigh_map(o.org_id) m),
  prev as (select d.id from day_ends d where d.outlet_id = p_outlet and d.status = 'active' and d.business_date = p_date - 1 limit 1),
  bottles as (
    select lg.item_id, sum(lg.qty) q
      from prev join day_end_lines l on l.day_end_id = prev.id and l.left_qty > 0
      cross join lateral public._parts_stock_need(l.product_id, public.current_recipe(l.product_id, p_date - 1), 'chai', null, l.left_qty) n
      join ingredients ni on ni.id = n.ingredient_id and ni.grp <> 'packaging'
      cross join lateral public._weigh_ledger(p_outlet, n.ingredient_id, n.qty) lg
     group by lg.item_id
  ),
  bal as (
    select m.item_id, sum(sm.qty_delta) q
      from mp m join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id
     where sm.business_date < p_date
        or (sm.business_date = p_date and sm.reason not in ('sale_packaging', 'waste') and sm.ref_table not in ('orders', 'day_ends', 'waste_records')
            and not exists (select 1 from stock_transfers t where sm.ref_table = 'stock_transfers' and t.id = sm.ref_id and t.day_end_id is not null))
     group by m.item_id
  ),
  -- phần cấp đông của lần kiểm trước, để giữ đúng chỗ Sẵn dùng, Cấp đông (hai phần này chung một sổ)
  fz as (
    select p.item_id, sum(p.item_qty) q from day_end_weigh_parts p
     where p.state = 'dong' and p.day_end_id = (select d.id from day_ends d where d.outlet_id = p_outlet and d.status = 'active' and d.business_date < p_date
                                                   and exists (select 1 from day_end_weighs w where w.day_end_id = d.id) order by d.business_date desc limit 1)
     group by p.item_id
  )
  select m.raw_id, m.item_id,
         case when m.kind = 'san' and not ('san' = any (coalesce(r.weigh_states, array['goc']))) then 'goc' else m.kind end,
         round(greatest(coalesce(b.q, 0) - coalesce(bt.q, 0), 0), 1), coalesce(fz.q, 0)
    from mp m join ingredients r on r.id = m.raw_id left join bal b on b.item_id = m.item_id left join bottles bt on bt.item_id = m.item_id left join fz on fz.item_id = m.item_id
$$;

-- _weigh_parts nhận thêm {ingredient_id, skip: true}
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public._weigh_parts(uuid,date,jsonb)'::regprocedure) into d;
  n := replace(d, $q$    if x ? 'lines' or coalesce((x->>'empty')::boolean, false) then$q$,
$q$    -- 0194: Bỏ qua = ước tính như hôm qua, trừ phần đã đếm theo ly
    if coalesce((x->>'skip')::boolean, false) then
      v_raw := (x->>'ingredient_id')::uuid;
      return query
        with c as (select pp.item_id cid, sum(pp.item_qty) q from public._weigh_parts(p_outlet, p_date,
                     (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(p_weighs) e where e ? 'product_id')) pp where pp.ingredient_id = v_raw group by pp.item_id),
        e as (select es.item_id eid, es.state st, greatest(es.item_qty - coalesce(c.q, 0), 0) q, es.frozen_qty fq from public._weigh_estimate(p_outlet, p_date) es left join c on c.cid = es.item_id where es.raw_id = v_raw),
        s as (select e.eid, 'dong'::text st, least(e.q, e.fq) q from e where e.st = 'san' and least(e.q, e.fq) > 0
              union all select e.eid, e.st, case when e.st = 'san' then e.q - least(e.q, e.fq) else e.q end from e)
        select v_raw, s.eid, s.st, null::uuid, null::text, 0::numeric, 0, 0::numeric,
               case when s.st = 'goc' and s.eid <> v_raw then s.q / public._yield(v_raw) else s.q end, s.q,
               s.q * (select mp.factor from public._weigh_map(v_org) mp where mp.item_id = s.eid), null::uuid, null::int
          from s where s.q > 0;
      if not found then
        return query select v_raw, v_raw, 'het', null::uuid, null::text, 0::numeric, 0, 0::numeric, 0::numeric, 0::numeric, 0::numeric, null::uuid, null::int;
      end if;
      continue;
    end if;
    if x ? 'lines' or coalesce((x->>'empty')::boolean, false) then$q$);
  if n = d then raise exception 'không vá được _weigh_parts (0194)'; end if;
  execute n;

  -- _weigh_calc: lượng dùng từ lần cân thật gần nhất; trả thêm số lần trước, nhận thêm, thay đổi khác
  select pg_get_functiondef('public._weigh_calc(uuid,date,jsonb,jsonb,boolean)'::regprocedure) into d;
  n := replace(d, 'required boolean, parts jsonb, items jsonb)', 'required boolean, parts jsonb, items jsonb, estimated boolean, since_date date, since_at timestamp with time zone, prev_qty numeric, in_qty numeric, other_qty numeric)');
  if n = d then raise exception 'không vá được _weigh_calc 1 (0194)'; end if; d := n;
  n := replace(d, '  pt as (select * from public._weigh_parts(p_outlet, p_date, p_weighs)),', '  pt as materialized (select * from public._weigh_parts(p_outlet, p_date, p_weighs)),
  lw as materialized (select * from public._last_weighs(p_outlet, p_date)),
  sk as (select distinct (e->>''ingredient_id'')::uuid raw_id from jsonb_array_elements(coalesce(p_weighs, ''[]''::jsonb)) e where coalesce((e->>''skip'')::boolean, false)),');
  if n = d then raise exception 'không vá được _weigh_calc 2 (0194)'; end if; d := n;
  n := replace(d, $q$coalesce(sum(-sm.qty_delta) filter (where sm.business_date = p_date and sm.reason = 'sale_packaging'), 0) used
      from mp m join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id$q$,
$q$coalesce(sum(-sm.qty_delta) filter (where sm.reason = 'sale_packaging' and s.after_last), 0) used,
           coalesce(sum(sm.qty_delta) filter (where sm.reason in ('transfer_in', 'transfer_adjust', 'purchase') and s.after_last), 0) got
      from mp m left join lw on lw.raw_id = m.raw_id join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id
      cross join lateral (select sm.business_date <= p_date and (sm.business_date = p_date or (lw.business_date is not null and
                           (sm.business_date > lw.business_date or (sm.business_date = lw.business_date and sm.created_at > lw.at)))) as after_last) s
     where true$q$);
  if n = d then raise exception 'không vá được _weigh_calc 3 (0194)'; end if; d := n;
  n := replace(d, 'coalesce(bk.used, 0) used,', 'coalesce(bk.used, 0) used, coalesce(bk.got, 0) got,');
  if n = d then raise exception 'không vá được _weigh_calc 4 (0194)'; end if; d := n;
  n := replace(d, 'sum(pi.used * pi.factor) used,', 'sum(pi.used * pi.factor) used, sum(pi.got * pi.factor) got,');
  if n = d then raise exception 'không vá được _weigh_calc 5 (0194)'; end if; d := n;
  n := replace(d, $q$coalesce(pr.items, '[]'::jsonb)
    from it$q$, $q$coalesce(pr.items, '[]'::jsonb),
         it.ingredient_id in (select sk.raw_id from sk), lw.business_date, lw.at, round(lw.net_qty, 1), round(pr.got, 1),
         case when lw.raw_id is not null then round(pr.expected, 1) - round(lw.net_qty, 1) - round(pr.got, 1) + round(pr.used, 1) end
    from it$q$);
  if n = d then raise exception 'không vá được _weigh_calc 6 (0194)'; end if; d := n;
  n := replace(d, '    left join by_state bs on bs.raw_id = it.ingredient_id', '    left join by_state bs on bs.raw_id = it.ingredient_id
    left join lw on lw.raw_id = it.ingredient_id');
  if n = d then raise exception 'không vá được _weigh_calc 7 (0194)'; end if;
  drop function public._weigh_calc(uuid, date, jsonb, jsonb, boolean);
  execute n;
  revoke all on function public._weigh_calc(uuid, date, jsonb, jsonb, boolean) from public, anon, authenticated;

  -- _post_day_end_weighs
  select pg_get_functiondef('public._post_day_end_weighs(uuid,date,uuid,jsonb,jsonb)'::regprocedure) into d;
  n := replace(d, '  select org_id into v_org from outlets where id = p_outlet;', '  -- 0194: ngày không bắt buộc kiểm mà không gửi số nào thì bỏ qua cả phần: không chỉnh sổ, không trả bếp
  if coalesce(jsonb_array_length(p_weighs), 0) = 0 and not (select s.due from public._weigh_schedule(p_outlet, p_date) s) then
    update day_ends set weigh_skipped = true where id = p_day_end;
    return;
  end if;
  select org_id into v_org from outlets where id = p_outlet;');
  if n = d then raise exception 'không vá được _post_day_end_weighs 1 (0194)'; end if; d := n;
  n := replace(d, 'Quay lại bước Cân nguyên liệu, cân hoặc bấm Hết rồi lưu lại.', 'Quay lại bước Kiểm nguyên liệu tồn: cân, bấm Hết hoặc bấm Bỏ qua, rồi lưu lại.');
  if n = d then raise exception 'không vá được _post_day_end_weighs 2 (0194)'; end if; d := n;
  n := replace(d, '    if c.over and v_reason is null then v_reason := nullif', '    if c.estimated then v_reason := ''Chưa cân, ước tính như hôm qua''; end if;
    if c.over and v_reason is null then v_reason := nullif');
  if n = d then raise exception 'không vá được _post_day_end_weighs 3 (0194)'; end if; d := n;
  n := replace(d, 'limit_qty, over, reason, note, basis)', 'limit_qty, over, reason, note, basis, estimated, since_date, prev_qty, in_qty, other_qty)');
  n := replace(n, ', 200), ''raw''', ', 200), ''raw'', c.estimated, c.since_date, c.prev_qty, c.in_qty, c.other_qty');
  if n = d then raise exception 'không vá được _post_day_end_weighs 4 (0194)'; end if; d := n;
  n := replace(d, '|| round(abs(c.diff_qty)) || '' '' || c.unit;', '|| round(abs(c.diff_qty)) || '' '' || c.unit || case when c.estimated then '' (chưa cân, ước tính)'' else '''' end;');
  if n = d then raise exception 'không vá được _post_day_end_weighs 5 (0194)'; end if; d := n;
  n := replace(d, 'dp.state in (''san'', ''ly_tuoi'') group by', 'dp.state in (''san'', ''ly_tuoi'')
               and not exists (select 1 from day_end_weighs ew where ew.day_end_id = p_day_end and ew.ingredient_id = dp.ingredient_id and ew.estimated) group by');
  if n = d then raise exception 'không vá được _post_day_end_weighs 6 (0194)'; end if;
  execute n;

  select pg_get_functiondef('public.fn_day_end_weigh_check(jsonb)'::regprocedure) into d;
  n := replace(d, 'Cân, bấm Hết, hoặc bấm Còn lại coi như hết', 'Cân, bấm Bỏ qua, bấm Hết, hoặc bấm Còn lại coi như hết');
  if n = d then raise exception 'không vá được fn_day_end_weigh_check (0194)'; end if;
  execute n;

  select pg_get_functiondef('public.fn_day_end_weigh_detail(uuid)'::regprocedure) into d;
  n := replace(d, '''over'', w.over,', '''over'', w.over, ''used_qty'', w.used_qty, ''estimated'', w.estimated, ''since_date'', w.since_date, ''prev_qty'', w.prev_qty, ''in_qty'', w.in_qty, ''other_qty'', w.other_qty,');
  if n = d then raise exception 'không vá được fn_day_end_weigh_detail (0194)'; end if;
  execute n;

  -- Danh sách cân: số ước tính như hôm qua theo từng trạng thái, lần cân gần nhất
  select pg_get_functiondef('public.fn_day_end_weigh_items(uuid,date)'::regprocedure) into d;
  n := replace(d, '''returns'', lot.sell_until', '''raw_label'', (select g.raw_label from ingredients g where g.id = i.ingredient_id), ''last_date'', lw.business_date, ''skipped'',
            (select count(*) from day_ends sd join day_end_weighs sw on sw.day_end_id = sd.id where sd.outlet_id = p_outlet and sd.status = ''active'' and sw.estimated and sw.ingredient_id = i.ingredient_id
               and sd.business_date < v_date and sd.business_date > coalesce(lw.business_date, ''2000-01-01'')),
            ''estimate'', coalesce(es.l, ''[]''::jsonb), ''returns'', lot.sell_until');
  if n = d then raise exception 'không vá được fn_day_end_weigh_items 1 (0194)'; end if; d := n;
  n := replace(d, '    left join lateral (select c.id from ingredients c where c.cooked_of = i.ingredient_id', '    left join public._last_weighs(p_outlet, v_date) lw on lw.raw_id = i.ingredient_id
    left join (select e.raw_id, jsonb_agg(jsonb_build_object(''item_id'', e.item_id, ''state'', e.state, ''qty'', e.item_qty)) l from public._weigh_estimate(p_outlet, v_date) e where e.item_qty > 0 group by e.raw_id) es on es.raw_id = i.ingredient_id
    left join lateral (select c.id from ingredients c where c.cooked_of = i.ingredient_id');
  if n = d then raise exception 'không vá được fn_day_end_weigh_items 2 (0194)'; end if;
  execute n;
end $$;

-- 5. Kiểm kho
alter table public.stock_counts add column if not exists guided boolean not null default false;
comment on column public.stock_counts.guided is '0194: người dùng đếm thật ở màn Kiểm kho. Phiếu reset trước 0194 do chạy lệnh đặt về 0, không phải đếm.';
alter table public.stock_count_lines add column if not exists baseline boolean not null default false;
comment on column public.stock_count_lines.baseline is '0194: lần đếm đầu tiên của loại này, chỉ lấy mốc, không tính thừa thiếu.';

create or replace function public._no_loss_move(p_ref_table text, p_ref uuid, p_ing uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_ref_table = 'stock_counts' and exists (select 1 from stock_counts c where c.id = p_ref and (c.kind = 'reset'
            or exists (select 1 from stock_count_lines l where l.stock_count_id = c.id and l.ingredient_id = p_ing and l.baseline)))
$$;

-- Loại này đã được đếm thật lần nào chưa: lần gần nhất là đếm (không phải lệnh đặt về 0), hoặc đã cân ở Ghi cuối ngày
create or replace function public._was_counted(p_outlet uuid, p_ing uuid, p_except uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select c.kind = 'count' or c.guided from stock_count_lines l join stock_counts c on c.id = l.stock_count_id
                    where c.outlet_id = p_outlet and public._dry_of(l.ingredient_id) = public._dry_of(p_ing) and c.id is distinct from p_except order by c.business_date desc, c.counted_at desc limit 1), false)
      or exists (select 1 from public._last_weighs(p_outlet, public.vn_today() + 1) w where w.raw_id = public._dry_of(p_ing))
$$;

create or replace function public.fn_post_count(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_mode text := coalesce(nullif(p->>'mode', ''), 'count');
  v_id uuid; v_date date := public.vn_today(); v_book numeric; v_n int := 0; r record; v_org uuid; v_base boolean; v_loss numeric := 0; v_weighs jsonb := coalesce(p->'weighs', '[]'::jsonb);
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_mode not in ('count', 'reset') then raise exception 'Cách ghi kiểm kho không đúng' using errcode = 'P0001'; end if;
  if v_mode = 'reset' and not public.can_manage_outlet(v_outlet) then
    raise exception 'Chỉ chủ cơ sở và admin được kiểm lại từ đầu, không ghi Hao hụt' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from stock_counts where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  select org_id into v_org from outlets where id = v_outlet;
  if exists (select 1 from jsonb_array_elements(v_weighs) e where coalesce((e->>'skip')::boolean, false)) then
    raise exception 'Kiểm kho không nhận số ước tính. Loại nào chưa cân thì để trống.' using errcode = 'P0001';
  end if;
  insert into stock_counts (outlet_id, client_id, business_date, reason, note, kind, guided)
  values (v_outlet, v_client, v_date, p->>'reason', p->>'note', v_mode, p ? 'mode') returning id into v_id;
  for r in
    select (x->>'ingredient_id')::uuid as ingredient_id, (x->>'qty_actual')::numeric as qty_actual, coalesce(nullif(x->>'reason', ''), p->>'reason') as reason
      from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x
    union all
    -- Nguyên liệu cân theo hộp: mọi sổ của loại đó (gốc, sơ chế, sẵn dùng, cấp đông) về đúng số vừa cân
    select m.item_id, coalesce(sum(pt.item_qty) filter (where pt.state <> 'het'), 0), p->>'reason'
      from public._weigh_map(v_org) m left join public._weigh_parts(v_outlet, v_date, v_weighs) pt on pt.item_id = m.item_id
     where m.raw_id in (select w.ingredient_id from public._weigh_parts(v_outlet, v_date, v_weighs) w)
     group by m.item_id, m.raw_id
    having m.item_id = m.raw_id or count(pt.item_id) > 0 or exists (select 1 from stock_movements sm where sm.outlet_id = v_outlet and sm.ingredient_id = m.item_id)
  loop
    continue when r.qty_actual is null or r.qty_actual < 0;
    v_base := p ? 'mode' and not public._was_counted(v_outlet, r.ingredient_id, v_id);
    select coalesce(sum(qty_delta), 0) into v_book from stock_movements
     where outlet_id = v_outlet and ingredient_id = r.ingredient_id;
    insert into stock_count_lines (stock_count_id, ingredient_id, qty_book, qty_actual, reason, baseline)
    values (v_id, r.ingredient_id, v_book, r.qty_actual,
            case when r.reason in ('shrink','spoiled','purchase_missed','cook_wrong','other') then r.reason end, v_base);
    if r.qty_actual <> v_book then
      insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
      values (v_outlet, r.ingredient_id, r.qty_actual - v_book, 'count_adjust', 'stock_counts', v_id, v_date);
      if v_mode = 'count' and not v_base then v_loss := v_loss - (r.qty_actual - v_book) * coalesce(public._std_unit_cost(r.ingredient_id, v_date), 0); end if;
    end if;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Chưa nhập số thực tế nào' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', v_id, 'lines', v_n, 'loss_vnd', round(v_loss));
end $$;

-- Xem trước khi lưu: số cũ, số mới, tiền lệch; loại đếm lần đầu
create or replace function public.fn_count_preview(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_org uuid; v_date date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = v_outlet;
  return coalesce((
    with pt as materialized (select * from public._weigh_parts(v_outlet, v_date, coalesce(p->'weighs', '[]'::jsonb))),
    mp as materialized (select * from public._weigh_map(v_org)),
    rows as (
      select z.id, z.actual, b.book, (z.actual - b.book) * coalesce(public._std_unit_cost(z.id, v_date), 0) money
        from (select (x->>'ingredient_id')::uuid id, (x->>'qty_actual')::numeric actual from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x) z
        cross join lateral (select coalesce(sum(sm.qty_delta), 0) book from stock_movements sm where sm.outlet_id = v_outlet and sm.ingredient_id = z.id) b
      union all
      -- nguyên liệu: cộng mọi trạng thái về gam gốc
      select q.raw_id, sum(q.actual * q.factor), sum(q.book * q.factor), sum((q.actual - q.book) * coalesce(public._std_unit_cost(q.item_id, v_date), 0))
        from (select m.raw_id, m.item_id, m.factor, coalesce((select sum(pt.item_qty) from pt where pt.item_id = m.item_id and pt.state <> 'het'), 0) actual,
                     coalesce((select sum(sm.qty_delta) from stock_movements sm where sm.outlet_id = v_outlet and sm.ingredient_id = m.item_id), 0) book
                from mp m where m.raw_id in (select pt.ingredient_id from pt)) q
       group by q.raw_id)
    select jsonb_agg(jsonb_build_object('ingredient_id', r.id, 'name', i.name, 'unit', i.unit, 'grp', i.grp, 'book', round(r.book, 1), 'actual', round(r.actual, 1),
             'money', round(r.money), 'priced', public._std_unit_cost(r.id, v_date) is not null, 'baseline', not public._was_counted(v_outlet, r.id)) order by i.grp desc, i.sort_order, i.name)
      from rows r join ingredients i on i.id = r.id), '[]'::jsonb);
end $$;

do $$
declare d text; n text; f text;
begin
  select pg_get_functiondef('public._diff_rows(date,date)'::regprocedure) into d;
  n := replace(d, 'not exists (select 1 from stock_counts c where m.ref_table = ''stock_counts'' and c.id = m.ref_id and c.kind = ''reset'')', 'not public._no_loss_move(m.ref_table, m.ref_id, m.ingredient_id)');
  if n = d then raise exception 'không vá được _diff_rows (0194)'; end if;
  execute n;

  select pg_get_functiondef('public.fn_kitchen_report(uuid,date,date)'::regprocedure) into d;
  n := replace(d, 'reason in (''count_adjust'', ''transfer_adjust'') and not is_frozen)', 'reason in (''count_adjust'', ''transfer_adjust'') and not is_frozen and not public._no_loss_move(ref_table, ref_id, ingredient_id))');
  if n = d then raise exception 'không vá được fn_kitchen_report 1 (0194)'; end if; d := n;
  n := replace(d, 'm.reason in (''count_adjust'', ''transfer_adjust'') and m.business_date', 'm.reason in (''count_adjust'', ''transfer_adjust'') and not public._no_loss_move(m.ref_table, m.ref_id, m.ingredient_id) and m.business_date');
  if n = d then raise exception 'không vá được fn_kitchen_report 2 (0194)'; end if;
  execute n;

  -- Thẻ kho: phần kiểm lại từ đầu ghi riêng (reason count_reset), không gộp vào chênh lệch khi cân
  select pg_get_functiondef('public.fn_stock_card(uuid,uuid,date)'::regprocedure) into d;
  n := replace(d, 'from (select reason, ref_table, sum(qty_delta) q, count(distinct ref_id) n, min(created_at) first_at from stock_movements', 'from (select case when public._no_loss_move(ref_table, ref_id, ingredient_id) then ''count_reset'' else reason end reason, ref_table, sum(qty_delta) q, count(distinct ref_id) n, min(created_at) first_at from stock_movements');
  n := replace(n, 'business_date = p_date group by reason, ref_table) x', 'business_date = p_date group by 1, 2) x');
  if n = d then raise exception 'không vá được fn_stock_card 1 (0194)'; end if; d := n;
  n := replace(d, 'from (select reason, sum(qty_delta) q from stock_movements', 'from (select case when public._no_loss_move(ref_table, ref_id, ingredient_id) then ''count_reset'' else reason end reason, sum(qty_delta) q from stock_movements');
  n := replace(n, 'business_date between v_from and p_date group by reason) x', 'business_date between v_from and p_date group by 1) x');
  if n = d then raise exception 'không vá được fn_stock_card 2 (0194)'; end if; d := n;
  n := replace(d, '''reason'', m.reason, ''ref''', '''reason'', case when public._no_loss_move(m.ref_table, m.ref_id, m.ingredient_id) then ''count_reset'' else m.reason end, ''ref''');
  if n = d then raise exception 'không vá được fn_stock_card 3 (0194)'; end if;
  execute n;

  select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'fn_history_detail';
  n := replace(d, '''diff'', l.qty_actual - l.qty_book, ''reason'', l.reason,', '''diff'', l.qty_actual - l.qty_book, ''baseline'', l.baseline, ''reason'', l.reason,');
  if n = d then raise exception 'không vá được fn_history_detail (0194)'; end if;
  execute n;

  -- Thêm nguyên liệu tính theo mét
  for f in select pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'fn_create_ingredient' loop
    n := replace(replace(f, '''g'', ''ml'', ''cai''', '''g'', ''ml'', ''cai'', ''m'''), '''g'',''ml'',''cai''', '''g'',''ml'',''cai'',''m''');
    if n = f then raise exception 'không vá được fn_create_ingredient (0194)'; end if;
    execute n;
  end loop;

  select pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure) into d;
  n := replace(d, '''plan_days'', k.plan_days,', '''plan_days'', k.plan_days, ''weigh_every_days'', k.weigh_every_days,');
  if n = d then raise exception 'không vá được fn_org_settings (0194)'; end if;
  execute n;
  select pg_get_functiondef('public.fn_set_org_setting(jsonb)'::regprocedure) into d;
  n := replace(d, '(''kitchen.plan_days'', ''org_kitchen_settings'', ''plan_days'', ''int'', 1, 14),', '(''kitchen.plan_days'', ''org_kitchen_settings'', ''plan_days'', ''int'', 1, 14),
    (''kitchen.weigh_every_days'', ''org_kitchen_settings'', ''weigh_every_days'', ''int'', 1, 14),');
  if n = d then raise exception 'không vá được fn_set_org_setting (0194)'; end if;
  execute n;
end $$;

-- 6. Tồn kho: một hàm cho mọi tab, chung chi nhánh và bếp
create or replace function public.fn_stock_overview(p_outlet uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o outlets; v_today date := public.vn_today(); w day_ends; l day_ends; v_cups jsonb; v_ret boolean;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into o from outlets where id = p_outlet;
  -- w: lần kiểm nguyên liệu gần nhất; l: lần ghi cuối ngày gần nhất (chai tồn)
  select d.* into w from day_ends d where d.outlet_id = p_outlet and d.status = 'active' and exists (select 1 from day_end_weighs x where x.day_end_id = d.id) order by d.business_date desc limit 1;
  select d.* into l from day_ends d where d.outlet_id = p_outlet and d.status = 'active' order by d.business_date desc limit 1;
  v_ret := w.id is not null and exists (select 1 from stock_transfers t where t.day_end_id = w.id and public._transfer_state(t.id) <> 'cancelled');
  -- Ly chia sẵn còn lại: bán sau lần đếm trừ chai tồn trước, rồi ly sẵn dùng, rồi ly cấp đông. Phần sẵn dùng đã trả bếp thì không còn.
  select coalesce(jsonb_agg(jsonb_build_object('product_id', y.product_id, 'fresh', y.fresh, 'frozen', y.frozen)) filter (where y.fresh + y.frozen > 0), '[]'::jsonb) into v_cups
    from (select c.product_id, greatest(c.fresh - s.over_, 0) fresh, greatest(c.frozen - greatest(s.over_ - c.fresh, 0), 0) frozen
            from (select p.product_id, case when v_ret then 0 else coalesce(max(p.cups) filter (where p.state = 'ly_tuoi'), 0) end fresh, coalesce(max(p.cups) filter (where p.state = 'ly_dong'), 0) frozen
                    from day_end_weigh_parts p where p.day_end_id = w.id and p.product_id is not null group by p.product_id) c
            cross join lateral (select greatest(coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
                                    where od.outlet_id = p_outlet and od.status = 'active' and ol.product_id = c.product_id and od.created_at > w.created_at), 0)
                                  - coalesce((select dl.left_qty from day_end_lines dl where dl.day_end_id = w.id and dl.product_id = c.product_id), 0), 0)::int over_) s) y;
  return jsonb_build_object(
    'kitchen', o.model = 'KITCHEN',
    'weighed', case when w.id is null then null else jsonb_build_object('date', w.business_date, 'at', w.created_at) end,
    'schedule', (select to_jsonb(s) from public._weigh_schedule(p_outlet, v_today) s),
    'cups', v_cups,
    -- vật tư, bột: đã đếm thật lần nào chưa
    'counted', coalesce((select jsonb_agg(i.id) from ingredients i where i.org_id = o.org_id and i.status = 'active' and i.grp <> 'main' and public._was_counted(p_outlet, i.id)), '[]'::jsonb),
    'items', coalesce((
      with mp as materialized (select * from public._weigh_map(o.org_id)),
      bk as materialized (
        select m.raw_id, m.item_id, m.kind, m.factor, sum(sm.qty_delta) q, min(sm.business_date) d0,
               coalesce(sum(-sm.qty_delta) filter (where sm.reason in ('sale_packaging', 'batch_use', 'transfer_out') and (sm.reason = 'sale_packaging' or o.model = 'KITCHEN')
                 and sm.business_date > v_today - 14), 0) * m.factor used
          from mp m join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id group by m.raw_id, m.item_id, m.kind, m.factor),
      -- phần nằm trong chai tồn chưa bán và trong ly chia sẵn
      held as (
        select lg.item_id, sum(lg.qty) q from (
            select dl.product_id, greatest(dl.left_qty - coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id
                     where od.outlet_id = p_outlet and od.status = 'active' and ol.product_id = dl.product_id and od.created_at > l.created_at), 0), 0) n
              from day_end_lines dl where dl.day_end_id = l.id
            union all select (c->>'product_id')::uuid, (c->>'fresh')::int + (c->>'frozen')::int from jsonb_array_elements(v_cups) c) h
          cross join lateral public._parts_stock_need(h.product_id, public.current_recipe(h.product_id, v_today), 'chai', null, h.n) nd
          join ingredients ni on ni.id = nd.ingredient_id and ni.grp = 'main'
          cross join lateral public._weigh_ledger(p_outlet, nd.ingredient_id, nd.qty) lg
         where h.n > 0 and o.model <> 'KITCHEN' group by lg.item_id),
      cup_g as (
        select lg.item_id, sum(lg.qty) q from jsonb_array_elements(v_cups) c
          cross join lateral public._parts_stock_need((c->>'product_id')::uuid, public.current_recipe((c->>'product_id')::uuid, v_today), 'chai', null, (c->>'fresh')::int + (c->>'frozen')::int) nd
          join ingredients ni on ni.id = nd.ingredient_id and ni.grp = 'main'
          cross join lateral public._weigh_ledger(p_outlet, nd.ingredient_id, nd.qty) lg group by lg.item_id),
      -- Sẵn dùng và cấp đông của chi nhánh chung một sổ: phần cấp đông lấy theo lần kiểm, bán trừ sẵn dùng trước
      fz as (select p.item_id, sum(p.item_qty) q from day_end_weigh_parts p where p.day_end_id = w.id and p.state = 'dong' group by p.item_id),
      x as (
        select bk.raw_id, bk.kind, bk.factor, bk.d0, bk.used, bk.q - coalesce(held.q, 0) q, coalesce(cup_g.q, 0) cup_q,
               case when bk.kind = 'san' and o.model <> 'KITCHEN' then least(coalesce(fz.q, 0), greatest(bk.q - coalesce(held.q, 0), 0)) else 0 end fq
          from bk left join held on held.item_id = bk.item_id left join cup_g on cup_g.item_id = bk.item_id left join fz on fz.item_id = bk.item_id),
      a as (
        select raw_id, min(d0) d0, sum(used) used, sum((q + cup_q) * factor) total,
               sum(q) filter (where kind = 'goc') dry, sum(q) filter (where kind = 'ngam') soaked, sum(q - fq) filter (where kind = 'san') ready,
               sum(case when kind = 'dong' then q else fq end) frozen from x group by raw_id)
      select jsonb_agg(jsonb_build_object('ingredient_id', r.id, 'name', r.name, 'unit', r.unit, 'raw_label', r.raw_label, 'prep_label', r.prep_label, 'prep_next', r.prep_next, 'ready_label', r.ready_label,
               'has_ready', 'san' = any (coalesce(r.weigh_states, array['goc'])) or (o.model = 'KITCHEN' and r.cooked_at_kitchen),
               'soaked_id', (select s.id from ingredients s where s.soaked_of = r.id), 'ready_id', (select c.id from ingredients c where c.cooked_of = r.id),
               'frozen_id', (select f.id from ingredients f join ingredients c on c.id = f.frozen_of where c.cooked_of = r.id),
               'dry', round(case when o.model <> 'KITCHEN' and not ('san' = any (coalesce(r.weigh_states, array['goc']))) then coalesce(a.dry, 0) + coalesce(a.ready, 0) / public._yield(r.id) else coalesce(a.dry, 0) end, 1),
               'soaked', round(coalesce(a.soaked, 0), 1),
               'ready', case when o.model = 'KITCHEN' or 'san' = any (coalesce(r.weigh_states, array['goc'])) then round(coalesce(a.ready, 0), 1) end,
               'frozen', round(coalesce(a.frozen, 0), 1),
               'ratio', public._yield(r.id), 'total_raw', round(coalesce(a.total, 0), 1), 'use_raw', round(coalesce(a.used, 0) / greatest(1, least(14, v_today - coalesce(a.d0, v_today) + 1)), 2),
               -- Tùng 22/12 15:00: hạt ở chi nhánh sắp thiếu khi mọi trạng thái cộng lại không đủ bán 2 ngày
               'low', o.model <> 'KITCHEN' and coalesce(a.used, 0) > 0 and coalesce(a.total, 0) < 2 * a.used / greatest(1, least(14, v_today - coalesce(a.d0, v_today) + 1)))
             order by r.sort_order, r.name)
        from ingredients r left join a on a.raw_id = r.id
       where r.org_id = o.org_id and r.status = 'active' and r.grp = 'main' and r.unit = 'g' and r.cooked_of is null and r.soaked_of is null and r.frozen_of is null), '[]'::jsonb));
end $$;

revoke all on function public._last_weighs(uuid, date) from public, anon, authenticated;
revoke all on function public._weigh_schedule(uuid, date) from public, anon, authenticated;
revoke all on function public._weigh_estimate(uuid, date) from public, anon, authenticated;
revoke all on function public._no_loss_move(text, uuid, uuid) from public, anon, authenticated;
revoke all on function public._was_counted(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.fn_weigh_schedule(uuid, date) from public, anon;
revoke all on function public.fn_count_preview(jsonb) from public, anon;
revoke all on function public.fn_stock_overview(uuid) from public, anon;
grant execute on function public.fn_weigh_schedule(uuid, date), public.fn_count_preview(jsonb), public.fn_stock_overview(uuid) to authenticated;

-- Các hàm này ghép nhiều hàm nhỏ nên Postgres ước tính chi phí rất cao và bật biên dịch JIT, mất 0,6–2,5 giây trong khi phần tính chỉ vài chục mili giây.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
            and p.proname in ('fn_day_end_weigh_check', 'fn_day_end_weigh_items', 'fn_post_day_end', 'fn_stock_overview', 'fn_post_count', 'fn_count_preview') loop
    execute format('alter function %s set jit = off', f);
  end loop;
end $$;
