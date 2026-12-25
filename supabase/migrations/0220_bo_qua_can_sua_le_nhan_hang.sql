-- 0220 (Tùng 24/12 17:07, duyệt màn NH01–NH07 25/12 08:15):
-- (1) D5: bấm Bỏ qua lúc kiểm nguyên liệu thì sổ giữ số đã trừ phần bán, không quay về số hôm qua, không tính lệch.
-- (2) D1: lúc kiểm, nguyên liệu nằm trong sữa lẻ để sang mai được tính như nằm trong chai tồn.
-- (3) B10: màn Bán biết phiếu nào chưa nhận, gồm những gì, đã bán bao nhiêu ly khi chưa nhận.

-- Hàm trên production không giữ chú thích, nên chỗ vá phải là mã, không phải chú thích.
create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0220), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

-- (1) Số trên sổ lúc này theo từng trạng thái, đã trừ phần bán (trước 0220 là số cuối ngày hôm qua)
create or replace function public._weigh_estimate(p_outlet uuid, p_date date)
returns table(raw_id uuid, item_id uuid, state text, item_qty numeric, frozen_qty numeric)
language sql stable security definer set search_path to 'public' as $$
  with o as (select org_id from outlets where id = p_outlet),
  mp as (select m.* from o cross join lateral public._weigh_map(o.org_id) m),
  bal as (
    select m.item_id, sum(sm.qty_delta) q
      from mp m join stock_movements sm on sm.outlet_id = p_outlet and sm.ingredient_id = m.item_id
     where sm.business_date <= p_date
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
         round(greatest(coalesce(b.q, 0), 0), 1), coalesce(fz.q, 0)
    from mp m join ingredients r on r.id = m.raw_id left join bal b on b.item_id = m.item_id left join fz on fz.item_id = m.item_id
$$;

-- Phần của một loại bấm Bỏ qua: số lẽ ra còn trên từng sổ (p_items của _weigh_calc), chia Sẵn dùng, Cấp đông như lần kiểm trước
create or replace function public._skip_parts(p_outlet uuid, p_date date, p_raw uuid, p_items jsonb)
returns table(item_id uuid, state text, net_qty numeric, item_qty numeric, raw_qty numeric)
language sql stable security definer set search_path to 'public' as $$
  with e as (
    select es.item_id id, es.state st, es.frozen_qty fq, (x->>'counted')::numeric q, mp.factor f
      from jsonb_array_elements(p_items) x
      join public._weigh_estimate(p_outlet, p_date) es on es.item_id = (x->>'item_id')::uuid
      join outlets o on o.id = p_outlet cross join lateral public._weigh_map(o.org_id) mp
     where mp.item_id = es.item_id and (x->>'counted')::numeric > 0),
  s as (select id, 'dong'::text st, least(q, fq) q, f from e where st = 'san' and least(q, fq) > 0
        union all select id, st, case when st = 'san' then q - least(q, fq) else q end, f from e)
  select id, st, round(case when st = 'goc' and id <> p_raw then q / public._yield(p_raw) else q end, 3), round(q, 3), round(q * f, 3) from s where q > 0
$$;
revoke all on function public._skip_parts(uuid, date, uuid, jsonb) from public, anon, authenticated;

-- (2) Sữa lẻ: dòng thêm vào danh sách chai gửi cho _weigh_calc. left: sữa để sang mai; out: sữa hôm trước hủy hôm nay mà chưa trừ sổ (chỉ lúc xem Đối chiếu)
create or replace function public._milk_lines(p_outlet uuid, p_date date, p jsonb, p_pending boolean) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('product_id', m.pid, 'milk_ml', m.ml, 'milk', m.k)), '[]'::jsonb) from (
    select (x->>'product_id')::uuid pid, coalesce(nullif(x->>'ml', '')::numeric, 0) ml, 'left' k from jsonb_array_elements(coalesce(p->'leftovers', '[]'::jsonb)) x
    union all
    select lp.product_id, lp.ml, 'out' from public._leftover_prev(p_outlet, p_date) lp
     where p_pending and exists (select 1 from jsonb_array_elements(coalesce(p->'leftover_uses', '[]'::jsonb)) u where (u->>'product_id')::uuid = lp.product_id and u->>'action' = 'discard')) m
   where m.ml > 0
$$;
revoke all on function public._milk_lines(uuid, date, jsonb, boolean) from public, anon, authenticated;
-- Cùng cách tính với lúc hủy sữa lẻ (0126): công thức một chai × ml ÷ 330
create or replace function public._milk_need(p_outlet uuid, p_date date, p_lines jsonb) returns table(item_id uuid, kind text, qty numeric)
language sql stable security definer set search_path to 'public' as $$
  select lg.item_id, l->>'milk', sum(lg.qty)
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l
    cross join lateral (
      select ri.ingredient_id, ri.qty * (l->>'milk_ml')::numeric / 330.0 q from recipe_items ri join ingredients i on i.id = ri.ingredient_id and i.grp <> 'packaging'
       where ri.recipe_id = public.current_recipe((l->>'product_id')::uuid, p_date)
      union all
      select i.id, pd.cost_syrup_ml * (l->>'milk_ml')::numeric / 330.0 from products pd join ingredients i on i.org_id = pd.org_id and i.code = 'syrup'
       where pd.id = (l->>'product_id')::uuid and pd.cost_syrup_ml > 0) n
    cross join lateral public._weigh_ledger(p_outlet, n.ingredient_id, n.q) lg
   where l ? 'milk_ml'
   group by 1, 2
$$;
revoke all on function public._milk_need(uuid, date, jsonb) from public, anon, authenticated;

select pg_temp.patch('_weigh_calc',
  'need as (', 'need0 as (',
  'bk as (', E'need as (select n0.item_id, sum(n0.in_left) in_left, sum(n0.in_waste) in_waste, sum(n0.in_extra) in_extra\n             from (select * from need0 union all select ml.item_id, ml.qty, 0, 0 from public._milk_need(p_outlet, p_date, p_lines) ml) n0 group by n0.item_id),\n  bk as (',
  'from per_item pi group by pi.raw_id', E'from (select i0.raw_id, i0.item_id, i0.expected, i0.factor, i0.used, i0.got, i0.has_extra,\n                   case when i0.raw_id in (select sk.raw_id from sk) then i0.expected else i0.counted end counted from per_item i0) pi group by pi.raw_id',
  'coalesce(bs.parts, ''[]''::jsonb)', E'case when it.ingredient_id in (select sk.raw_id from sk)\n           then coalesce((select jsonb_agg(jsonb_build_object(''state'', z.state, ''net'', z.net_qty, ''raw'', z.raw_qty)) from public._skip_parts(p_outlet, p_date, it.ingredient_id, coalesce(pr.items, ''[]''::jsonb)) z), jsonb_build_array(jsonb_build_object(''state'', ''het'', ''net'', 0, ''raw'', 0)))\n           else coalesce(bs.parts, ''[]''::jsonb) end');

select pg_temp.patch('_post_day_end_weighs',
  'v_reason := ''Chưa cân, ước tính như hôm qua''', 'v_reason := ''Chưa cân, app tự tính''',
  'for it in select * from jsonb_array_elements(c.items) loop', E'if c.estimated then\n      insert into day_end_weigh_parts (day_end_id, ingredient_id, item_id, state, tare_each, box_count, gross_qty, net_qty, item_qty, raw_qty)\n      select p_day_end, c.ingredient_id, z.item_id, z.state, 0, 0, 0, z.net_qty, z.item_qty, z.raw_qty from public._skip_parts(p_outlet, p_date, c.ingredient_id, c.items) z;\n    end if;\n    for it in select * from jsonb_array_elements(c.items) loop',
  'where p.ingredient_id in (select ingredient_id from day_end_weighs where day_end_id = p_day_end)', 'where p.ingredient_id in (select ingredient_id from day_end_weighs where day_end_id = p_day_end and not estimated)');

select pg_temp.patch('fn_post_day_end',
  'perform public._post_day_end_weighs(v_outlet, v_date, v_id, coalesce(p->''lines'', ''[]''::jsonb),', 'perform public._post_day_end_weighs(v_outlet, v_date, v_id, coalesce(p->''lines'', ''[]''::jsonb) || public._milk_lines(v_outlet, v_date, p, false),');

-- Đơn bán trước giờ đong mà ghi, sửa, hủy muộn: loại bấm Bỏ qua không có số cân để giữ, sổ cứ trừ theo đơn.
-- Từ 0219 (việc 19) đoạn này nằm ở _sale_absorb. Chạy lại được nhiều lần: 0219 chạy sau 0220 thì chạy lại khối này.
do $do$
declare f text := case when exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = '_sale_absorb') then '_sale_absorb' else 'trg_sale_before_weigh' end;
  d text; a text; b text; r text;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f;
  if d like '%and w.estimated%' then return; end if;
  if f = '_sale_absorb' then a := 's'; b := 'p_de'; r := 'true'; else a := 'new'; b := 'v_de'; r := 'null'; end if;
  if (length(d) - length(replace(d, 'and w.ingredient_id = m.raw_id) then return ', ''))) <> length('and w.ingredient_id = m.raw_id) then return ') then raise exception 'không vá được % (0220)', f; end if;
  d := regexp_replace(d, '(and w\.ingredient_id = m\.raw_id\) then return (null|false); end if;)', format(E'\\1\n  q := round(%s.qty_delta * m.factor, 1);\n  update day_end_weighs w set expected_qty = w.expected_qty + q, net_qty = greatest(w.expected_qty + w.diff_qty + q, 0), used_qty = greatest(w.used_qty - q, 0)\n   where w.day_end_id = %s and w.ingredient_id = m.raw_id and w.estimated;\n  if found then return %s; end if;', a, b, r));
  if d not like '%and w.estimated%' then raise exception 'không vá được % (0220)', f; end if;
  execute d;
end $do$;

-- Màn Đối chiếu: tính cả sữa lẻ, trả thêm phần nằm trong sữa lẻ để sang mai
create or replace function public.fn_day_end_weigh_check(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today()); v_miss text; v_lines jsonb; v_c jsonb;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  v_lines := coalesce(p->'lines', '[]'::jsonb) || public._milk_lines(v_outlet, v_date, p, true);
  -- tính một lần, dùng cho cả phần kiểm thiếu và phần trả về
  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb), string_agg(c.name, ', ') filter (where not c.counted) into v_c, v_miss
    from public._weigh_calc(v_outlet, v_date, v_lines, coalesce(p->'weighs', '[]'::jsonb), true, public._weigh_at(v_date, p->>'weighed_at')) c;
  if v_miss is not null then
    raise exception 'Còn nguyên liệu chưa cân: %. Cân, bấm Bỏ qua, bấm Hết, hoặc bấm Còn lại coi như hết rồi mới xem được đối chiếu.', v_miss using errcode = 'P0001';
  end if;
  -- damage (0214): hàng hỏng ghi ở bước trước, app bản cũ không gửi thì tính như trước
  -- money: lệch × giá chuẩn gốc; default_reason: lý do app chọn sẵn cho dòng vượt mức (null = bắt chọn)
  -- Bỏ qua (0220): số còn chính là lẽ ra còn, không lệch
  return coalesce((select jsonb_agg(to_jsonb(c) - 'items' - 'counted' - 'required'
                     || jsonb_build_object('expected_qty', n.e, 'net_qty', n.net, 'diff_qty', n.net - n.e, 'over', abs(n.net - n.e) > c.limit_qty and not b.baseline, 'baseline', b.baseline, 'other_qty', c.other_qty + n.e - c.expected_qty,
                                           'milk_qty', coalesce(mk.qty, 0), 'milk_ml', coalesce(mk.ml, 0),
                                           'money', round((n.net - n.e) * coalesce(public._std_unit_cost(c.ingredient_id, v_date), 0)),
                                           'default_reason', (select s.weigh_default_reason from org_kitchen_settings s join outlets o on o.org_id = s.org_id where o.id = v_outlet)))
                     from jsonb_to_recordset(v_c) c(ingredient_id uuid, name text, unit text, net_qty numeric, expected_qty numeric, diff_qty numeric, used_qty numeric, limit_qty numeric, over boolean, counted boolean, required boolean,
                       parts jsonb, items jsonb, estimated boolean, since_date date, since_at timestamptz, prev_qty numeric, in_qty numeric, other_qty numeric)
                     left join (select * from public._weigh_pending_damage(v_outlet, v_date, p->'damage') where p ? 'damage') g on g.raw_id = c.ingredient_id
                     left join (select mp.raw_id, round(sum(mn.qty * mp.factor), 1) qty, sum((e->>'milk_ml')::numeric) ml
                                  from jsonb_array_elements(v_lines) e cross join lateral public._milk_need(v_outlet, v_date, jsonb_build_array(e)) mn
                                  join outlets o on o.id = v_outlet cross join lateral public._weigh_map(o.org_id) mp
                                 where e->>'milk' = 'left' and mp.item_id = mn.item_id group by mp.raw_id) mk on mk.raw_id = c.ingredient_id
                     cross join lateral (select round(c.expected_qty - coalesce(g.qty, 0), 1) e, case when c.estimated then round(c.expected_qty - coalesce(g.qty, 0), 1) else c.net_qty end net) n
                     cross join lateral (select not c.estimated and public._weigh_start(v_outlet, v_date, c.ingredient_id, n.net - n.e, public._weigh_at(v_date, p->>'weighed_at')) baseline) b), '[]'::jsonb);
end $$;

-- Phép tính hiện cho nhân viên khi bấm Bỏ qua, theo gam gốc: đầu ngày, nhận thêm, đã bán, khoản khác
create or replace function public._weigh_today(p_outlet uuid, p_date date) returns table(raw_id uuid, open numeric, got numeric, sold numeric, other numeric)
language sql stable security definer set search_path to 'public' as $$
  select x.raw_id, round(x.o, 1), round(x.g, 1), round(x.s, 1), round(x.t, 1) - round(x.o, 1) - round(x.g, 1) + round(x.s, 1) from (
    select m.raw_id, sum(sm.qty_delta * m.factor) t, coalesce(sum(sm.qty_delta * m.factor) filter (where sm.business_date < p_date), 0) o,
           coalesce(sum(sm.qty_delta * m.factor) filter (where sm.business_date = p_date and sm.reason in ('transfer_in', 'transfer_adjust', 'purchase')), 0) g,
           coalesce(sum(-sm.qty_delta * m.factor) filter (where sm.business_date = p_date and sm.ref_table = 'orders'), 0) s
      from outlets o cross join lateral public._weigh_map(o.org_id) m join stock_movements sm on sm.outlet_id = o.id and sm.ingredient_id = m.item_id
     where o.id = p_outlet and sm.business_date <= p_date
       and not exists (select 1 from day_ends d where sm.ref_table = 'day_ends' and d.id = sm.ref_id and d.business_date = p_date and d.status = 'active')
     group by m.raw_id) x
$$;
revoke all on function public._weigh_today(uuid, date) from public, anon, authenticated;
select pg_temp.patch('fn_day_end_weigh_items',
  '''estimate'', coalesce(es.l, ''[]''::jsonb),', '''estimate'', coalesce(es.l, ''[]''::jsonb), ''today'', (select to_jsonb(td) - ''raw_id'' from public._weigh_today(p_outlet, v_date) td where td.raw_id = i.ingredient_id),');

-- (3) Phiếu chưa nhận: gồm những gì (chỉ vật tư thì màn Bán không hỏi), ai đã chọn Bán trước cho phiếu nào, số ly đã bán từ lúc phiếu gửi
select pg_temp.patch('fn_sale_availability',
  'if not o.sells_cooked then return jsonb_build_object(''enabled'', false); end if;', '',
  '''enabled'', true,', '''enabled'', coalesce(o.sells_cooked, false),',
  '''lines'', (select count(*) from stock_transfer_lines l where l.transfer_id = t.id)', E'''lines'', (select count(*) from stock_transfer_lines l where l.transfer_id = t.id),\n                 ''cups'', (select coalesce(sum(l.qty), 0)::int from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id and i.cup_of is not null where l.transfer_id = t.id),\n                 ''foods'', (select count(*) from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id and i.cup_of is null and i.grp <> ''packaging'' where l.transfer_id = t.id),\n                 ''packs'', (select count(*) from stock_transfer_lines l join ingredients i on i.id = l.ingredient_id and i.cup_of is null and i.grp = ''packaging'' where l.transfer_id = t.id),\n                 ''acked'', exists (select 1 from stock_out_sales so where so.transfer_id = t.id and so.kind = ''not_received''),\n                 ''sold'', (select coalesce(sum(ol.qty), 0)::int from orders od join order_lines ol on ol.order_id = od.id where od.outlet_id = p_outlet and od.status = ''active'' and od.business_date = v_today and od.placed_at > t.created_at)',
  'where om.outlet_id = p_outlet and om.enabled and (', 'where o.sells_cooked and om.outlet_id = p_outlet and om.enabled and (');
