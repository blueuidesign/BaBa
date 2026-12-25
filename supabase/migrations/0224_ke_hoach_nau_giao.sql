-- 0224 · Kế hoạch nấu-giao, Chế biến (ngâm → nấu → cân → chia ly), Phiếu giao không vượt kho
-- Tùng 25/12/2026 09:21–13:28. Đặc tả: docs/phan-tich/Thiet_ke_ke_hoach_nau_giao_v0.1.md (mục 12–19). Thiết kế CT01–CT14, KG01–KG20, KN01–KN02, LH01.
-- Mọi thứ nằm sau cờ outlets.cook_flow_from của BẾP (null = tắt). Chi nhánh theo cờ của bếp cấp hàng. Tắt cờ thì app chạy như cũ.
--  1. Nguồn từng nguyên liệu ở từng chi nhánh: tự nấu hoặc từ bếp (ingredient_sources, có ngày hiệu lực).
--  2. Kế hoạch có ngày (delivery_plans.for_date), mỗi ngày một kế hoạch, trạng thái 'open' để hàm cũ không lấy nhầm. Chi nhánh tự nấu cũng dùng bảng này, kitchen_id là chính chi nhánh.
--  3. Ngâm: gốc → đang ngâm, tính theo gam khô. Mang đi nấu: trừ kho nguồn. Nấu xong cân: cộng sẵn dùng đúng số cân. Chia ly: trừ sẵn dùng, cộng ly.
--  4. Phiếu giao của bếp: mỗi dòng trừ đúng loại ghi trên phiếu, không quá kho; gửi nhiều phiếu trong một giao dịch.
--  5. Đã kiểm kho sau lúc làm thì không cộng, không hoàn tác được nữa (tránh cộng hai lần).

-- ===== Cột, bảng =====
alter table public.outlets add column if not exists cook_flow_from timestamptz;
comment on column public.outlets.cook_flow_from is 'Bếp bật Kế hoạch nấu-giao, Chế biến kiểu mới từ lúc nào (0224); null = tắt';

alter table public.org_kitchen_settings add column if not exists cook_start time not null default '05:00';
alter table public.org_kitchen_settings add column if not exists soak_hours numeric not null default 8;
alter table public.org_kitchen_settings add column if not exists low_days int not null default 3;
alter table public.org_kitchen_settings add column if not exists weigh_warn_pct numeric not null default 20;

create table if not exists public.ingredient_sources (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  ingredient_id uuid not null references public.ingredients(id),
  source text not null check (source in ('self', 'kitchen')),
  valid_from date not null,
  valid_to date,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists ingredient_sources_outlet on public.ingredient_sources (outlet_id, ingredient_id, valid_from desc);
alter table public.ingredient_sources enable row level security;
drop policy if exists ingredient_sources_read on public.ingredient_sources;
create policy ingredient_sources_read on public.ingredient_sources for select to authenticated using (public.can_access_outlet(outlet_id));
revoke insert, update, delete on public.ingredient_sources from anon, authenticated;

alter table public.delivery_plans add column if not exists for_date date;
alter table public.delivery_plans add column if not exists days int;
alter table public.delivery_plans drop constraint if exists delivery_plans_status_check;
alter table public.delivery_plans add constraint delivery_plans_status_check check (status in ('active', 'replaced', 'deleted', 'open'));
create unique index if not exists delivery_plans_open_day on public.delivery_plans (kitchen_id, for_date) where status = 'open';
alter table public.delivery_plan_cups add column if not exists form text check (form in ('cup', 'gram'));

alter table public.soak_batches add column if not exists started_at timestamptz;
alter table public.cook_batches add column if not exists started_at timestamptz;
alter table public.cook_batches add column if not exists finish_client_id uuid;
alter table public.cook_batches add column if not exists outside_at timestamptz;
alter table public.cook_batches add column if not exists stock_skipped boolean not null default false;
alter table public.cook_batches add column if not exists one_step boolean not null default false;
comment on column public.cook_batches.outside_at is 'Lúc kiểm kho người dùng chọn để nồi này ra ngoài, chưa đếm (0224)';
comment on column public.cook_batches.stock_skipped is 'Số cân đã nằm trong lần kiểm kho sau khi bắc nồi nên không cộng sổ nữa (0224)';
comment on column public.cook_batches.one_step is 'Chỉ ngâm, vớt ra là cân: trừ đang ngâm và cộng sẵn dùng cùng lúc (0224)';

create table if not exists public.cup_batches (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  product_id uuid not null references public.products(id),
  cup_item_id uuid not null references public.ingredients(id),
  cups int not null check (cups > 0),
  made_at timestamptz not null default now(),
  plan_id uuid references public.delivery_plans(id),
  client_id uuid,
  status text not null default 'active' check (status in ('active', 'reversed')),
  reversed_by uuid references public.profiles(id), reversed_at timestamptz, reverse_reason text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (client_id, cup_item_id)
);
create index if not exists cup_batches_outlet on public.cup_batches (outlet_id, created_at desc);
alter table public.cup_batches enable row level security;
drop policy if exists cup_batches_read on public.cup_batches;
create policy cup_batches_read on public.cup_batches for select to authenticated using (public.can_access_outlet(outlet_id));
revoke insert, update, delete on public.cup_batches from anon, authenticated;

-- ===== Hàm phụ =====
create or replace function public._flow_from(p_outlet uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select case when o.model = 'KITCHEN' then o.cook_flow_from when o.sells_cooked then (select k.cook_flow_from from outlets k where k.id = o.kitchen_id) end
    from outlets o where o.id = p_outlet
$$;
create or replace function public._flow_on(p_outlet uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public._flow_from(p_outlet) is not null $$;

-- App hỏi có mở màn mới không
create or replace function public.fn_flow_on(p_outlet uuid) returns boolean
language sql stable security definer set search_path = public as $$ select auth.uid() is not null and public.can_access_outlet(p_outlet) and public._flow_on(p_outlet) $$;

-- Nguồn của một nguyên liệu ở một chi nhánh trong một ngày. Chưa đặt thì tự nấu.
create or replace function public._ing_source(p_outlet uuid, p_raw uuid, p_date date) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select s.source from ingredient_sources s where s.outlet_id = p_outlet and s.ingredient_id = p_raw
                      and s.valid_from <= p_date and (s.valid_to is null or s.valid_to > p_date) order by s.created_at desc limit 1), 'self')
$$;

-- Lô còn lại của một mặt hàng, bỏ các lần đã hoàn tác. Coi như dùng hàng cũ trước, nên phần còn là các lô mới nhất.
create or replace function public._flow_lots(p_outlet uuid, p_item uuid) returns table (lot_date date, expires_at date, qty numeric)
language sql stable security definer set search_path = public as $$
  with bal as (select public._item_bal(p_outlet, p_item) b),
  net as (
    select min(m.business_date) d, max(m.expires_at) e, sum(m.qty_delta) q, max(m.server_seq) s
      from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = p_item and m.reason in ('batch_in', 'transfer_in', 'purchase', 'freeze_in', 'reversal')
     group by m.ref_table, m.ref_id having sum(m.qty_delta) > 0 and bool_or(m.reason <> 'reversal')),
  o as (select n.*, coalesce(sum(n.q) over (order by n.d desc, n.s desc rows between unbounded preceding and 1 preceding), 0) bf from net n)
  select o.d, o.e, least(o.q, (select b from bal) - o.bf) from o where (select b from bal) - o.bf > 0.0005
$$;

-- Lần kiểm kho gần nhất có đếm loại hạt này (Kiểm kho, hoặc bước cân của Ghi cuối ngày)
create or replace function public._last_counted(p_outlet uuid, p_raw uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select greatest(
    (select max(c.counted_at) from stock_counts c join stock_count_lines l on l.stock_count_id = c.id where c.outlet_id = p_outlet and public._dry_of(l.ingredient_id) = p_raw),
    (select max(coalesce(d.weighed_at, d.created_at)) from day_ends d join day_end_weighs w on w.day_end_id = d.id
      where d.outlet_id = p_outlet and d.status = 'active' and not w.estimated and w.ingredient_id = p_raw))
$$;
create or replace function public._last_cup_counted(p_outlet uuid, p_product uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select greatest(
    (select max(c.counted_at) from stock_counts c join stock_count_lines l on l.stock_count_id = c.id join ingredients i on i.id = l.ingredient_id where c.outlet_id = p_outlet and i.cup_of = p_product),
    (select max(coalesce(d.weighed_at, d.created_at)) from day_ends d join day_end_cups w on w.day_end_id = d.id where d.outlet_id = p_outlet and d.status = 'active' and w.product_id = p_product))
$$;

create or replace function public._hm(p timestamptz) returns text language sql stable set search_path = public as $$ select to_char(p at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') $$;
create or replace function public._gam(p numeric) returns text language sql immutable set search_path = public as $$ select replace(replace(replace(regexp_replace(to_char(round(p, 1), 'FM999,999,990.9'), '\.$', ''), ',', '#'), '.', ','), '#', '.') $$;

create or replace function public._flow_move(p_outlet uuid, p_item uuid, p_qty numeric, p_reason text, p_table text, p_ref uuid, p_date date, p_exp date default null) returns void
language sql security definer set search_path = public as $$
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, expires_at, created_by)
  select p_outlet, p_item, round(p_qty, 3), p_reason, p_table, p_ref, p_date, p_exp, auth.uid() where round(p_qty, 3) <> 0
$$;

-- Kiểm quyền, cờ, giờ ghi bù; khóa kho của cơ sở để hai máy cùng ghi thì xếp hàng. Trả về giờ xảy ra.
create or replace function public._flow_begin(p_outlet uuid, p_at text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v timestamptz := coalesce(nullif(p_at, '')::timestamptz, now());
begin
  if auth.uid() is null or p_outlet is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if not public._flow_on(p_outlet) then raise exception 'Cơ sở này chưa bật Chế biến kiểu mới. Tải lại app rồi làm lại.' using hint = 'RELOAD'; end if;
  if v > now() + interval '2 minutes' then raise exception 'Giờ làm chưa tới'; end if;
  if v < now() - interval '48 hours' then raise exception 'Chỉ ghi bù được trong 2 ngày gần nhất. Cũ hơn thì Kiểm kho.'; end if;
  perform pg_advisory_xact_lock(hashtext('transfer-' || p_outlet::text));
  return v;
end $$;

-- Nguyên liệu được nấu ở cơ sở này không
create or replace function public._flow_raw(p_outlet uuid, p_raw uuid, p_date date) returns public.ingredients
language plpgsql stable security definer set search_path = public as $$
declare o outlets; r ingredients;
begin
  select * into o from outlets where id = p_outlet;
  select * into r from ingredients where id = p_raw and org_id = o.org_id;
  if r.id is null or not r.cooked_at_kitchen or r.cooked_of is not null or r.status <> 'active' then raise exception 'Nguyên liệu này không nằm trong danh sách ngâm, nấu'; end if;
  if o.model <> 'KITCHEN' and public._ing_source(p_outlet, p_raw, p_date) = 'kitchen' then
    raise exception '% ở % đang đặt nhận từ bếp nên không ngâm, nấu ở đây. Chủ cơ sở đổi được ở màn Tự nấu hay nhận từ bếp.', r.name, o.name;
  end if;
  return r;
end $$;

create or replace function public._flow_plan_ok(p_outlet uuid, p_plan text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from delivery_plans where id = nullif(p_plan, '')::uuid and kitchen_id = p_outlet and status = 'open'
$$;

-- ===== 1. Bật, tắt; nguồn từng loại =====
create or replace function public.fn_set_cook_flow(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k outlets; v_on boolean := (p->>'on')::boolean;
begin
  select * into k from outlets where id = (p->>'kitchen_id')::uuid;
  if auth.uid() is null or k.id is null or not public.is_org_admin() then raise exception 'Chỉ admin bật, tắt được Kế hoạch nấu-giao' using errcode = '42501'; end if;
  if k.model <> 'KITCHEN' then raise exception 'Chỉ bật ở bếp. Chi nhánh theo bếp cấp hàng của mình.'; end if;
  if v_on = (k.cook_flow_from is not null) then return jsonb_build_object('on', v_on, 'unchanged', true); end if;
  update outlets set cook_flow_from = case when v_on then now() end where id = k.id;
  insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (k.org_id, 'cook_flow:' || k.id, (not v_on)::text, v_on::text, auth.uid());
  return jsonb_build_object('on', v_on);
end $$;

create or replace function public.fn_ingredient_sources(p_kitchen uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k outlets; d date := public.vn_today();
begin
  select * into k from outlets where id = p_kitchen;
  if auth.uid() is null or k.id is null or not public.can_access_outlet(p_kitchen) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return jsonb_build_object('can_edit', public.can_manage_outlet(p_kitchen),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name) order by i.sort_order, i.name) from ingredients i
                        where i.org_id = k.org_id and i.cooked_at_kitchen and i.cooked_of is null and i.status = 'active'), '[]'::jsonb),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
        'src', (select jsonb_object_agg(i.id, public._ing_source(o.id, i.id, d)) from ingredients i where i.org_id = k.org_id and i.cooked_at_kitchen and i.cooked_of is null and i.status = 'active'),
        'log', coalesce((select jsonb_agg(jsonb_build_object('at', x.created_at, 'from', x.valid_from, 'by', public._person_label(x.created_by), 'name', i.name, 'source', x.source) order by x.created_at desc)
                 from (select * from ingredient_sources s where s.outlet_id = o.id order by s.created_at desc limit 40) x join ingredients i on i.id = x.ingredient_id), '[]'::jsonb)) order by o.name)
      from outlets o where o.org_id = k.org_id and o.sells_cooked and o.kitchen_id = k.id), '[]'::jsonb));
end $$;

create or replace function public.fn_save_ingredient_sources(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k uuid := (p->>'kitchen_id')::uuid; o outlets; d date := public.vn_today(); x record; n int := 0;
begin
  if auth.uid() is null or not public.can_manage_outlet(k) then raise exception 'Chỉ chủ cơ sở của bếp và admin đổi được nguồn nguyên liệu' using errcode = '42501'; end if;
  select * into o from outlets where id = (p->>'outlet_id')::uuid and kitchen_id = k and sells_cooked;
  if o.id is null then raise exception 'Chi nhánh này không nhận hàng từ bếp đang chọn'; end if;
  perform pg_advisory_xact_lock(hashtext('nguon-' || o.id::text));
  for x in select e.key::uuid id, e.value src from jsonb_each_text(coalesce(p->'sources', '{}'::jsonb)) e loop
    if x.src not in ('self', 'kitchen') then raise exception 'Nguồn phải là Tự nấu hoặc Từ bếp'; end if;
    if not exists (select 1 from ingredients i where i.id = x.id and i.org_id = o.org_id and i.cooked_at_kitchen and i.cooked_of is null) then raise exception 'Có nguyên liệu không nằm trong danh sách ngâm, nấu'; end if;
    continue when public._ing_source(o.id, x.id, d) = x.src;
    update ingredient_sources set valid_to = d where outlet_id = o.id and ingredient_id = x.id and valid_to is null;
    insert into ingredient_sources (outlet_id, ingredient_id, source, valid_from, created_by) values (o.id, x.id, x.src, d, auth.uid());
    n := n + 1;
  end loop;
  return jsonb_build_object('changed', n);
end $$;

-- ===== 2. Kế hoạch =====
-- p: outlet_id (bếp, hoặc chi nhánh tự nấu), for_date, days, client_id, expected_plan (kế hoạch ngày đó app đang thấy, rỗng nếu chưa có),
--    cups [{outlet_id, product_id, cups, form}], extra [{outlet_id, ingredient_id (gốc), qty}] phần lẻ giao thêm, pack [{outlet_id, ingredient_id, qty}]
create or replace function public.fn_flow_lock_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k outlets; v_k uuid := (p->>'outlet_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; v_day date := (p->>'for_date')::date;
  v_id uuid; v_old uuid; v_seen uuid := nullif(p->>'expected_plan', '')::uuid; d date := public.vn_today(); v_bad text; n int;
begin
  if auth.uid() is null or v_k is null or not public.can_access_outlet(v_k) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from delivery_plans where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  perform public._flow_begin(v_k, null);
  select * into k from outlets where id = v_k;
  if v_day is null or v_day < d or v_day > d + 7 then raise exception 'Chọn ngày từ hôm nay tới 7 ngày sau'; end if;
  select id into v_old from delivery_plans where kitchen_id = v_k and for_date = v_day and status = 'open';
  if v_old is distinct from v_seen then
    raise exception 'Kế hoạch ngày % vừa được máy khác chốt. Mở lại để xem bản mới rồi sửa tiếp.', to_char(v_day, 'DD/MM') using hint = 'RELOAD';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'cups', '[]'::jsonb)) x where (x->>'cups')::numeric < 0 or (x->>'cups')::numeric <> trunc((x->>'cups')::numeric)) then raise exception 'Số ly phải là số nguyên, từ 0'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'pack', '[]'::jsonb) || coalesce(p->'extra', '[]'::jsonb)) x where (x->>'qty')::numeric < 0) then raise exception 'Số lượng không được âm'; end if;

  if v_old is not null then update delivery_plans set status = 'replaced' where id = v_old; end if;
  insert into delivery_plans (kitchen_id, client_id, created_by, status, for_date, days, edit_of) values (v_k, v_client, auth.uid(), 'open', v_day, nullif(p->>'days', '')::int, v_old) returning id into v_id;
  if v_old is not null then
    update soak_batches set plan_id = v_id where plan_id = v_old;
    update cook_batches set plan_id = v_id where plan_id = v_old;
    update cup_batches set plan_id = v_id where plan_id = v_old;
    update stock_transfers set plan_id = v_id where plan_id = v_old;
  end if;

  insert into delivery_plan_cups (plan_id, outlet_id, product_id, cups, form)
  select v_id, o.id, om.product_id, sum((x->>'cups')::int), min(coalesce(nullif(x->>'form', ''), 'cup'))
    from jsonb_array_elements(coalesce(p->'cups', '[]'::jsonb)) x
    join outlets o on o.id = (x->>'outlet_id')::uuid and o.org_id = k.org_id and o.sells_cooked and (o.id = k.id or o.kitchen_id = k.id)
    join outlet_menu om on om.outlet_id = o.id and om.product_id = (x->>'product_id')::uuid and om.enabled
   where (x->>'cups')::int > 0 group by o.id, om.product_id;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Kế hoạch chưa có món nào. Nhập số ly cho ít nhất một món rồi chốt.'; end if;

  if k.model = 'KITCHEN' then
    -- Giao theo ly chỉ khi mọi loại trong món đều nhận từ bếp
    select string_agg(distinct pr.short_name || ' (' || o.name || ')', ', ') into v_bad
      from delivery_plan_cups c join outlets o on o.id = c.outlet_id join products pr on pr.id = c.product_id
     where c.plan_id = v_id and c.form = 'cup' and exists (select 1 from public._cup_need(c.product_id, d) nd join ingredients i on i.id = nd.raw_id and i.cooked_at_kitchen
             where public._ing_source(c.outlet_id, nd.raw_id, d) = 'self');
    if v_bad is not null then raise exception 'Không giao theo ly được: %. Món này có loại chi nhánh tự nấu, đổi sang giao gam.', v_bad; end if;
    -- Dạng gam: cần cho số ly, trừ phần để chung chi nhánh đang còn (không tính hàng đã nhận của chính kế hoạch này, để sửa kế hoạch không trừ hai lần)
    insert into delivery_plan_lines (plan_id, outlet_id, ingredient_id, qty)
    select v_id, z.outlet_id, public._cooked_item(z.raw_id), z.q from (
      select g.outlet_id, g.raw_id, greatest(0, round(g.need - greatest(0, public._item_bal(g.outlet_id, ci.id)
                 - coalesce((select sum(m.qty_delta) from stock_movements m join stock_transfers t on m.ref_table = 'stock_transfers' and t.id = m.ref_id
                              where t.plan_id = v_id and m.outlet_id = g.outlet_id and m.ingredient_id = ci.id), 0)))) + coalesce(ex.q, 0) q
        from (select c.outlet_id, nd.raw_id, sum(c.cups * nd.qty) need from delivery_plan_cups c cross join lateral public._cup_need(c.product_id, d) nd join ingredients i on i.id = nd.raw_id and i.cooked_at_kitchen
               where c.plan_id = v_id and c.form = 'gram' and public._ing_source(c.outlet_id, nd.raw_id, d) = 'kitchen' group by 1, 2) g
        left join ingredients ci on ci.cooked_of = g.raw_id
        left join lateral (select sum((x->>'qty')::numeric) q from jsonb_array_elements(coalesce(p->'extra', '[]'::jsonb)) x where (x->>'outlet_id')::uuid = g.outlet_id and (x->>'ingredient_id')::uuid = g.raw_id) ex on true) z
     where z.q > 0;
    insert into delivery_plan_lines (plan_id, outlet_id, ingredient_id, qty)
    select v_id, o.id, a.id, sum((x->>'qty')::numeric) from jsonb_array_elements(coalesce(p->'pack', '[]'::jsonb)) x
      join outlets o on o.id = (x->>'outlet_id')::uuid and o.kitchen_id = k.id and o.sells_cooked
      join ingredients a on a.id = (x->>'ingredient_id')::uuid and a.org_id = k.org_id and a.grp = 'packaging'
     where (x->>'qty')::numeric > 0 group by o.id, a.id;
    insert into delivery_plan_cook (plan_id, raw_ingredient_id, cooked_ingredient_id, deliver_qty, need_qty)
    select v_id, t.raw_id, ci, t.q, greatest(0, round(t.q - greatest(0, public._item_bal(v_k, ci))))
      from (select u.raw_id, public._cooked_item(u.raw_id) ci, sum(u.q) q from (
              select nd.raw_id, c.cups * nd.qty q from delivery_plan_cups c cross join lateral public._cup_need(c.product_id, d) nd join ingredients i on i.id = nd.raw_id and i.cooked_at_kitchen where c.plan_id = v_id and c.form = 'cup'
              union all select i.cooked_of, l.qty from delivery_plan_lines l join ingredients i on i.id = l.ingredient_id and i.cooked_of is not null where l.plan_id = v_id) u group by u.raw_id) t;
  else
    -- Chi nhánh: chỉ các loại tự nấu. need = cần − sẵn dùng để chung lúc chốt (cộng lại phần đã nấu của chính kế hoạch này khi sửa)
    insert into delivery_plan_cook (plan_id, raw_ingredient_id, cooked_ingredient_id, deliver_qty, need_qty)
    select v_id, t.raw_id, t.ci, t.q, greatest(0, round(t.q - greatest(0, public._item_bal(v_k, t.ci)
             - coalesce((select sum(b.cooked_qty) from cook_batches b where b.plan_id = v_id and b.raw_ingredient_id = t.raw_id and b.status = 'active' and not b.stock_skipped), 0))))
      from (select nd.raw_id, public._cooked_item(nd.raw_id) ci, sum(c.cups * nd.qty) q from delivery_plan_cups c cross join lateral public._cup_need(c.product_id, d) nd join ingredients i on i.id = nd.raw_id and i.cooked_at_kitchen
             where c.plan_id = v_id and public._ing_source(v_k, nd.raw_id, d) = 'self' group by nd.raw_id) t;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- ===== 3. Ngâm, mang đi nấu, cân, chia ly, hoàn tác =====
create or replace function public.fn_flow_soak(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_o uuid := (p->>'outlet_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; q numeric := (p->>'qty')::numeric; at timestamptz; r ingredients; v_id uuid; s uuid; c timestamptz; v_on date;
begin
  at := public._flow_begin(v_o, p->>'at');
  select id into v_id from soak_batches where client_id = v_client;
  if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  v_on := (at at time zone 'Asia/Ho_Chi_Minh')::date;
  r := public._flow_raw(v_o, (p->>'ingredient_id')::uuid, v_on);
  if not r.needs_soak then raise exception '% không cần ngâm. Ghi ở bước Nấu.', r.name; end if;
  if q is null or q <= 0 then raise exception 'Cần số gam mang đi ngâm, là số dương'; end if;
  c := public._last_counted(v_o, r.id);
  if c > at then raise exception 'Đã kiểm kho % lúc %, sau lúc ngâm này, nên phần đó đã nằm trong số đếm. Không ghi nữa để khỏi tính hai lần.', r.name, public._hm(c) using hint = 'COUNTED'; end if;
  s := public._soaked_item(r.id);
  insert into soak_batches (outlet_id, raw_ingredient_id, soaked_ingredient_id, raw_qty, soaked_qty, soaked_on, client_id, created_by, finished_by, finished_at, method, plan_id, started_at)
  values (v_o, r.id, s, q, q, v_on, v_client, auth.uid(), auth.uid(), now(), 'ngam', public._flow_plan_ok(v_o, p->>'plan_id'), at) returning id into v_id;
  perform public._flow_move(v_o, r.id, -q, 'batch_use', 'soak_batches', v_id, v_on);
  perform public._flow_move(v_o, s, q, 'batch_in', 'soak_batches', v_id, v_on);
  return jsonb_build_object('id', v_id);
end $$;

-- Mang đi nấu: loại cần ngâm lấy từ đã ngâm, loại khác lấy từ gốc. Bắp đã luộc từ cách cũ thì lấy được phần đó (from = 'soaked').
create or replace function public.fn_flow_cook(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_o uuid := (p->>'outlet_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; q numeric := (p->>'qty')::numeric; at timestamptz; r ingredients; v_id uuid; s uuid; c timestamptz; v_on date; b numeric; v_soaked boolean;
begin
  at := public._flow_begin(v_o, p->>'at');
  select id into v_id from cook_batches where client_id = v_client;
  if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  v_on := (at at time zone 'Asia/Ho_Chi_Minh')::date;
  r := public._flow_raw(v_o, (p->>'ingredient_id')::uuid, v_on);
  if r.needs_soak and r.prep_next is null then raise exception '% chỉ ngâm, không nấu. Vớt ra thì cân luôn.', r.name; end if;
  if q is null or q <= 0 then raise exception 'Cần số gam mang đi nấu, là số dương'; end if;
  c := public._last_counted(v_o, r.id);
  if c > at then raise exception 'Đã kiểm kho % lúc %, sau lúc mang đi nấu này, nên phần đó đã nằm trong số đếm. Không ghi nữa để khỏi tính hai lần.', r.name, public._hm(c) using hint = 'COUNTED'; end if;
  v_soaked := r.needs_soak or (r.needs_boil and p->>'from' = 'soaked');
  if v_soaked then
    s := public._soaked_item(r.id); b := public._item_bal(v_o, s);
    if q > b + 0.0005 then raise exception '% đang ngâm chỉ còn % g, không mang đi % g được. Quên ghi ngâm thì ghi ở bước Ngâm trước.', r.name, public._gam(greatest(b, 0)), public._gam(q); end if;
  end if;
  insert into cook_batches (outlet_id, raw_ingredient_id, cooked_ingredient_id, raw_qty, cooked_on, client_id, created_by, source_ingredient_id, plan_id, started_at)
  values (v_o, r.id, public._cooked_item(r.id), q, v_on, v_client, auth.uid(), s, public._flow_plan_ok(v_o, p->>'plan_id'), at) returning id into v_id;
  perform public._flow_move(v_o, coalesce(s, r.id), -q, 'batch_use', 'cook_batches', v_id, v_on);
  return jsonb_build_object('id', v_id);
end $$;

-- Cân sau khi nấu (batch_id), hoặc cân loại chỉ ngâm lúc vớt ra (outlet_id, ingredient_id, raw_qty)
create or replace function public.fn_flow_weigh(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_client uuid := nullif(p->>'client_id', '')::uuid; q numeric := (p->>'cooked_qty')::numeric; w numeric := (p->>'raw_qty')::numeric; b cook_batches; r ingredients; v_o uuid; v_id uuid; s uuid; bal numeric; v_keep int; c timestamptz; d date := public.vn_today(); v_skip boolean := false;
begin
  if nullif(p->>'batch_id', '') is not null then select * into b from cook_batches where id = (p->>'batch_id')::uuid; v_o := b.outlet_id; else v_o := (p->>'outlet_id')::uuid; end if;
  perform public._flow_begin(v_o, null);
  if v_client is not null then
    select id into v_id from cook_batches where finish_client_id = v_client or client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if q is null or q <= 0 then raise exception 'Cần số cân được, là số dương'; end if;
  select coalesce((select cooked_sell_days from org_kitchen_settings k join outlets o on o.org_id = k.org_id where o.id = v_o), 2) into v_keep;
  if b.id is null then
    if nullif(p->>'batch_id', '') is not null then raise exception 'Không tìm thấy nồi này'; end if;
    r := public._flow_raw(v_o, (p->>'ingredient_id')::uuid, d);
    if not (r.needs_soak and r.prep_next is null) then raise exception '% phải mang đi nấu rồi mới cân', r.name; end if;
    if w is null or w <= 0 then raise exception 'Cần số gam đã ngâm được vớt ra, là số dương'; end if;
    s := public._soaked_item(r.id); bal := public._item_bal(v_o, s);
    if w > bal + 0.0005 then raise exception '% đang ngâm chỉ còn % g, không vớt % g được. Quên ghi ngâm thì ghi ở bước Ngâm trước.', r.name, public._gam(greatest(bal, 0)), public._gam(w); end if;
    insert into cook_batches (outlet_id, raw_ingredient_id, cooked_ingredient_id, raw_qty, cooked_qty, cooked_on, client_id, created_by, source_ingredient_id, plan_id, started_at, finished_by, finished_at, one_step)
    values (v_o, r.id, public._cooked_item(r.id), w, q, d, v_client, auth.uid(), s, public._flow_plan_ok(v_o, p->>'plan_id'), now(), auth.uid(), now(), true) returning * into b;
    perform public._flow_move(v_o, s, -w, 'batch_use', 'cook_batches', b.id, d);
    perform public._flow_move(v_o, b.cooked_ingredient_id, q, 'batch_in', 'cook_batches', b.id, d, d + v_keep);
    return jsonb_build_object('id', b.id);
  end if;
  select * into b from cook_batches where id = b.id for update;
  if b.status <> 'active' then raise exception 'Nồi này đã hoàn tác rồi'; end if;
  if b.cooked_qty is not null then raise exception 'Nồi này đã cân rồi (% g). Ghi nhầm thì hoàn tác lần cân rồi cân lại.', public._gam(b.cooked_qty) using hint = 'RELOAD'; end if;
  -- Kiểm kho xong mới cân: hỏi lúc đếm nồi này đã nằm trong số đếm chưa
  c := public._last_counted(v_o, b.raw_ingredient_id);
  if c > greatest(coalesce(b.started_at, b.created_at), coalesce(b.outside_at + interval '1 second', '-infinity')) then
    if coalesce(p->>'after_count', '') not in ('outside', 'counted') then
      raise exception 'Đã kiểm kho % lúc %, sau khi mang nồi này đi nấu. Lúc đó đã đếm nồi này chưa?', (select name from ingredients where id = b.raw_ingredient_id), public._hm(c) using hint = 'COUNTED';
    end if;
    v_skip := p->>'after_count' = 'counted';
  end if;
  update cook_batches set cooked_qty = q, finished_by = auth.uid(), finished_at = now(), finish_client_id = v_client, stock_skipped = v_skip where id = b.id;
  if not v_skip then perform public._flow_move(v_o, b.cooked_ingredient_id, q, 'batch_in', 'cook_batches', b.id, d, b.cooked_on + v_keep); end if;
  return jsonb_build_object('id', b.id, 'skipped', v_skip);
end $$;

-- p: outlet_id, lines [{product_id, cups}], frozen, force (vẫn chia khi thiếu hạt), plan_id, at, client_id
create or replace function public.fn_flow_split(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_o uuid := (p->>'outlet_id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; v_frozen boolean := coalesce((p->>'frozen')::boolean, false); at timestamptz; v_on date; v_org uuid; v_keep int; x record; n record; v_id uuid; v_item uuid; v_exp date; v_out jsonb := '[]'::jsonb; v_short jsonb; c timestamptz; v_n int := 0; v_plan uuid;
begin
  at := public._flow_begin(v_o, p->>'at');
  if v_client is not null and exists (select 1 from cup_batches where client_id = v_client) then
    return jsonb_build_object('ids', (select jsonb_agg(id) from cup_batches where client_id = v_client), 'duplicate', true);
  end if;
  v_on := (at at time zone 'Asia/Ho_Chi_Minh')::date; v_plan := public._flow_plan_ok(v_o, p->>'plan_id');
  select org_id into v_org from outlets where id = v_o;
  select coalesce((select cooked_sell_days from org_kitchen_settings where org_id = v_org), 2) into v_keep;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) l where l->>'cups' is null or (l->>'cups')::numeric <= 0 or (l->>'cups')::numeric <> trunc((l->>'cups')::numeric)) then raise exception 'Số ly phải là số nguyên, từ 1'; end if;
  create temp table if not exists _flow_need (product_id uuid, cups int, raw_id uuid, item_id uuid, qty numeric) on commit drop;
  truncate _flow_need;
  for x in select (l->>'product_id')::uuid pid, sum((l->>'cups')::int)::int cups from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) l group by 1 loop
    if not exists (select 1 from products where id = x.pid and org_id = v_org) then raise exception 'Có món không thuộc danh mục'; end if;
    if not exists (select 1 from public._cup_need(x.pid, v_on)) then raise exception '% chưa có công thức nên chưa chia ly được', (select name from products where id = x.pid); end if;
    insert into _flow_need select x.pid, x.cups, i.id, case when i.cooked_at_kitchen then public._cooked_item(i.id) else i.id end, x.cups * case when i.cooked_at_kitchen then nd.qty else nd.qty / public._yield(i.id) end
      from public._cup_need(x.pid, v_on) nd join ingredients i on i.id = nd.raw_id;
    v_n := v_n + x.cups;
  end loop;
  if v_n = 0 then raise exception 'Chưa nhập số ly nào'; end if;
  select max(greatest(public._last_counted(v_o, f.raw_id), public._last_cup_counted(v_o, f.product_id))) into c from _flow_need f;
  if c > at then raise exception 'Đã kiểm kho lúc %, sau lần chia này, nên số ly đó đã nằm trong số đếm. Không ghi nữa để khỏi tính hai lần.', public._hm(c) using hint = 'COUNTED'; end if;
  select jsonb_agg(jsonb_build_object('raw_id', s.raw_id, 'name', s.name, 'need', round(s.need, 1), 'have', round(s.have, 1)) order by s.name) into v_short
    from (select f.raw_id, i.name, sum(f.qty) need, public._item_bal(v_o, f.item_id) have from _flow_need f join ingredients i on i.id = f.raw_id group by f.raw_id, i.name, f.item_id) s where s.need > s.have + 0.05;
  if v_short is not null and not coalesce((p->>'force')::boolean, false) then
    raise exception 'Chưa đủ hàng để chia % ly: %', v_n, (select string_agg(format('%s cần %s g, đang có %s g', z->>'name', public._gam((z->>'need')::numeric), public._gam((z->>'have')::numeric)), '; ') from jsonb_array_elements(v_short) z)
      using hint = 'SHORT', detail = v_short::text;
  end if;
  for x in select distinct f.product_id, f.cups from _flow_need f loop
    v_item := public._cup_item(x.product_id, case when v_frozen then 'frozen' else 'fresh' end);
    v_exp := case when v_frozen then null else coalesce((select min(l.expires_at) from _flow_need f join ingredients i on i.id = f.item_id and i.cooked_of is not null cross join lateral public._flow_lots(v_o, f.item_id) l where f.product_id = x.product_id), v_on + v_keep) end;
    insert into cup_batches (outlet_id, product_id, cup_item_id, cups, made_at, plan_id, client_id, created_by) values (v_o, x.product_id, v_item, x.cups, at, v_plan, v_client, auth.uid()) returning id into v_id;
    perform public._flow_move(v_o, v_item, x.cups, 'batch_in', 'cup_batches', v_id, v_on, v_exp);
    v_out := v_out || to_jsonb(v_id);
  end loop;
  -- Trừ hạt sau khi đã tính hạn cho mọi món
  perform public._flow_move(v_o, f.item_id, -sum(f.qty), 'batch_use', 'cup_batches', cb.id, v_on)
     from _flow_need f join cup_batches cb on cb.id in (select (e#>>'{}')::uuid from jsonb_array_elements(v_out) e) and cb.product_id = f.product_id group by f.item_id, cb.id;
  return jsonb_build_object('ids', v_out, 'cups', v_n);
end $$;

-- p: kind soak | start | weigh | split, id, reason
create or replace function public.fn_flow_undo(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_kind text := p->>'kind'; v_id uuid := (p->>'id')::uuid; v_why text := left(coalesce(nullif(btrim(coalesce(p->>'reason', '')), ''), 'Hoàn tác ở màn Chế biến'), 200); s soak_batches; b cook_batches; u cup_batches; v_o uuid; v_by uuid; v_at timestamptz; c timestamptz; bal numeric; nm text; d date := public.vn_today(); v_codes text;
begin
  if v_kind = 'soak' then select * into s from soak_batches where id = v_id; v_o := s.outlet_id;
  elsif v_kind in ('start', 'weigh') then select * into b from cook_batches where id = v_id; v_o := b.outlet_id;
  elsif v_kind = 'split' then select * into u from cup_batches where id = v_id; v_o := u.outlet_id;
  else raise exception 'Việc cần hoàn tác không hợp lệ'; end if;
  perform public._flow_begin(v_o, null);
  if v_kind = 'soak' then select * into s from soak_batches where id = v_id; v_by := s.created_by; v_at := s.created_at; if s.status <> 'active' then return jsonb_build_object('id', v_id, 'already', true); end if;
  elsif v_kind = 'split' then select * into u from cup_batches where id = v_id; v_by := u.created_by; v_at := u.created_at; if u.status <> 'active' then return jsonb_build_object('id', v_id, 'already', true); end if;
  else select * into b from cook_batches where id = v_id; v_by := case when v_kind = 'weigh' then coalesce(b.finished_by, b.created_by) else b.created_by end; v_at := case when v_kind = 'weigh' then coalesce(b.finished_at, b.created_at) else b.created_at end;
    if b.status <> 'active' or (v_kind = 'weigh' and b.cooked_qty is null) then return jsonb_build_object('id', v_id, 'already', true); end if; end if;
  if not (v_by = auth.uid() or public.can_manage_outlet(v_o)) then raise exception 'Chỉ người ghi hoặc chủ cơ sở mới hoàn tác được' using errcode = '42501'; end if;
  if v_kind = 'split' then
    select max(greatest(public._last_counted(v_o, nd.raw_id), public._last_cup_counted(v_o, u.product_id))) into c from public._cup_need(u.product_id, d) nd;
  else c := public._last_counted(v_o, coalesce(s.raw_ingredient_id, b.raw_ingredient_id)); end if;
  if c > v_at then raise exception 'Đã kiểm kho lúc %, sau lần ghi này, nên không hoàn tác được nữa. Số trong kho chưa đúng thì Kiểm kho lại.', public._hm(c) using hint = 'COUNTED'; end if;

  if v_kind = 'soak' then
    select name into nm from ingredients where id = s.raw_ingredient_id; bal := public._item_bal(v_o, s.soaked_ingredient_id);
    if bal < s.soaked_qty - 0.0005 then raise exception '% đã ngâm chỉ còn % g vì đã mang đi nấu. Hoàn tác lần nấu trước rồi mới hoàn tác lần ngâm này.', nm, public._gam(greatest(bal, 0)); end if;
    perform public._flow_move(v_o, s.soaked_ingredient_id, -s.soaked_qty, 'reversal', 'soak_batches', v_id, d);
    perform public._flow_move(v_o, s.raw_ingredient_id, s.raw_qty, 'reversal', 'soak_batches', v_id, d);
    update soak_batches set status = 'reversed', reversed_by = auth.uid(), reversed_at = now(), reverse_reason = v_why where id = v_id;
  elsif v_kind = 'start' then
    if b.cooked_qty is not null then raise exception 'Nồi này đã cân. Hoàn tác lần cân trước rồi mới hoàn tác mang đi nấu.'; end if;
    perform public._flow_move(v_o, coalesce(b.source_ingredient_id, b.raw_ingredient_id), b.raw_qty, 'reversal', 'cook_batches', v_id, d);
    update cook_batches set status = 'reversed', reversed_by = auth.uid(), reversed_at = now(), reverse_reason = v_why where id = v_id;
  elsif v_kind = 'weigh' then
    if not b.stock_skipped then
      select name into nm from ingredients where id = b.raw_ingredient_id; bal := public._item_bal(v_o, b.cooked_ingredient_id);
      if bal < b.cooked_qty - 0.0005 then raise exception '% sẵn dùng chỉ còn % g vì đã chia ly, giao hoặc bán. Hoàn tác lần chia ly, hủy phiếu giao trước.', nm, public._gam(greatest(bal, 0)); end if;
      perform public._flow_move(v_o, b.cooked_ingredient_id, -b.cooked_qty, 'reversal', 'cook_batches', v_id, d);
    end if;
    if b.one_step then
      perform public._flow_move(v_o, b.source_ingredient_id, b.raw_qty, 'reversal', 'cook_batches', v_id, d);
      update cook_batches set status = 'reversed', reversed_by = auth.uid(), reversed_at = now(), reverse_reason = v_why where id = v_id;
    else
      update cook_batches set cooked_qty = null, finished_by = null, finished_at = null, finish_client_id = null, stock_skipped = false where id = v_id;
    end if;
  else
    bal := public._item_bal(v_o, u.cup_item_id); select name into nm from products where id = u.product_id;
    if bal < u.cups then
      select string_agg(distinct t.code, ', ') into v_codes from stock_transfers t join stock_transfer_lines l on l.transfer_id = t.id where t.from_outlet = v_o and l.ingredient_id = u.cup_item_id and t.created_at >= u.created_at and public._transfer_state(t.id) = 'sent';
      raise exception '% chỉ còn % ly trong kho, lần này chia % ly. %', nm, greatest(bal, 0)::int, u.cups, case when v_codes is null then 'Ly đã giao hoặc đã bán nên không hoàn tác được.' else 'Hủy phiếu ' || v_codes || ' trước.' end;
    end if;
    perform public._flow_move(v_o, m.ingredient_id, -sum(m.qty_delta), 'reversal', 'cup_batches', v_id, d) from stock_movements m where m.ref_table = 'cup_batches' and m.ref_id = v_id group by m.ingredient_id;
    update cup_batches set status = 'reversed', reversed_by = auth.uid(), reversed_at = now(), reverse_reason = v_why where id = v_id;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- Kiểm kho, Ghi cuối ngày: người dùng chọn để nồi ra ngoài
create or replace function public._flow_pots_out(p_outlet uuid, p_ids jsonb) returns void
language sql security definer set search_path = public as $$
  update cook_batches set outside_at = now() where outlet_id = p_outlet and status = 'active' and cooked_qty is null and id in (select x::uuid from jsonb_array_elements_text(coalesce(p_ids, '[]'::jsonb)) x)
$$;

-- Đang đếm loại nào mà loại đó còn nồi chưa cân, chưa chọn để ra ngoài thì chặn: đếm trước cân sau là cộng hai lần
create or replace function public._flow_pots_check(p_outlet uuid, p_items jsonb) returns void
language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  if not public._flow_on(p_outlet) then return; end if;
  select string_agg(distinct i.name, ', ') into v from cook_batches b join ingredients i on i.id = b.raw_ingredient_id
   where b.outlet_id = p_outlet and b.status = 'active' and b.cooked_qty is null and b.outside_at is null and b.created_at >= public._flow_from(p_outlet)
     and b.raw_ingredient_id in (select public._dry_of((e->>'ingredient_id')::uuid) from jsonb_array_elements(p_items) e where e->>'ingredient_id' is not null);
  if v is not null then raise exception 'Còn nồi đang nấu chưa cân: %. Cân luôn, hoặc chọn để nồi ra ngoài rồi lưu lại.', v using hint = 'POTS'; end if;
end $$;

-- ===== Dữ liệu màn Chế biến, Kế hoạch =====
create or replace function public.fn_flow(p_outlet uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o outlets; d date := public.vn_today(); f timestamptz := public._flow_from(p_outlet); v_k uuid; v_kit boolean; st org_kitchen_settings;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if f is null then return jsonb_build_object('on', false); end if;
  select * into o from outlets where id = p_outlet;
  v_kit := o.model = 'KITCHEN'; v_k := case when v_kit then o.id else o.kitchen_id end;
  select * into st from org_kitchen_settings where org_id = o.org_id;
  perform public._cooked_item(i.id) from ingredients i where i.org_id = o.org_id and i.cooked_at_kitchen and i.cooked_of is null and i.status = 'active' and not exists (select 1 from ingredients c where c.cooked_of = i.id);
  return jsonb_build_object('on', true, 'kitchen', v_kit, 'kitchen_id', v_k, 'today', d, 'now', now(),
    'set', jsonb_build_object('cook_start', to_char(st.cook_start, 'HH24:MI'), 'soak_hours', st.soak_hours, 'low_days', st.low_days, 'warn_pct', st.weigh_warn_pct, 'sell_days', st.cooked_sell_days, 'plan_days', st.plan_days),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'unit', i.unit, 'ratio', public._yield(i.id), 'needs_soak', i.needs_soak, 'soak_only', i.needs_soak and i.prep_next is null, 'needs_boil', i.needs_boil,
          'final', i.prep_final, 'piece_g', i.piece_g, 'ready_label', i.ready_label, 'ready_id', c.id, 'src', case when v_kit then 'self' else public._ing_source(p_outlet, i.id, d) end,
          'raw', public._item_bal(p_outlet, i.id), 'soaked', coalesce(public._item_bal(p_outlet, s.id), 0), 'ready', public._item_bal(p_outlet, c.id), 'frozen', coalesce(public._item_bal(p_outlet, (select z.id from ingredients z where z.frozen_of = c.id limit 1)), 0),
          'lots', coalesce((select jsonb_agg(jsonb_build_object('exp', l.expires_at, 'qty', l.qty) order by l.expires_at) from public._flow_lots(p_outlet, c.id) l), '[]'::jsonb),
          -- lần ngâm còn hạt trong chậu: hạt ngâm trước mang đi trước, nên phần còn là các lần mới nhất
          'soaks', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'left', least(z.raw_qty, z.bal - z.bf), 'at', z.at, 'plan_id', z.plan_id) order by z.at) from (
                select b.id, b.raw_qty, b.plan_id, coalesce(b.started_at, b.created_at) at, public._item_bal(p_outlet, s.id) bal, coalesce(sum(b.raw_qty) over (order by coalesce(b.started_at, b.created_at) desc, b.id rows between unbounded preceding and 1 preceding), 0) bf
                  from soak_batches b where b.outlet_id = p_outlet and b.raw_ingredient_id = i.id and b.status = 'active' and b.soaked_on >= d - 30) z where z.bal - z.bf > 0.0005), '[]'::jsonb)) order by i.sort_order, i.name)
        from ingredients i join ingredients c on c.cooked_of = i.id left join ingredients s on s.soaked_of = i.id
       where i.org_id = o.org_id and i.cooked_at_kitchen and i.cooked_of is null and i.status = 'active'), '[]'::jsonb),
    -- nguyên liệu không ngâm, không nấu mà công thức có dùng: bột, đậu phộng, thanh long (trừ thẳng từ gốc lúc chia ly)
    'others', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'unit', i.unit, 'grp', i.grp, 'ratio', public._yield(i.id), 'qty', public._item_bal(p_outlet, i.id)) order by i.sort_order, i.name)
        from ingredients i where i.org_id = o.org_id and i.status = 'active' and not i.cooked_at_kitchen and i.grp <> 'packaging' and i.unit = 'g' and i.cooked_of is null and i.soaked_of is null and i.frozen_of is null and i.cup_of is null
         and exists (select 1 from recipe_items ri join outlet_menu om on om.enabled join outlets x on x.id = om.outlet_id and (x.id = p_outlet or x.kitchen_id = p_outlet) where ri.ingredient_id = i.id and ri.recipe_id = public.current_recipe(om.product_id, d))), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.name, 'short', pr.short_name, 'fresh', public._item_bal(p_outlet, cf.id), 'frozen', coalesce(public._item_bal(p_outlet, cz.id), 0),
          'lots', coalesce((select jsonb_agg(jsonb_build_object('exp', l.expires_at, 'qty', l.qty) order by l.expires_at) from public._flow_lots(p_outlet, cf.id) l), '[]'::jsonb),
          'recipe', (select jsonb_agg(jsonb_build_object('id', nd.raw_id, 'g', nd.qty)) from public._cup_need(pr.id, d) nd)) order by pr.sort_order, pr.name)
        from products pr left join ingredients cf on cf.cup_of = pr.id and cf.cup_state = 'fresh' left join ingredients cz on cz.cup_of = pr.id and cz.cup_state = 'frozen'
       where pr.org_id = o.org_id and not pr.is_custom and pr.status <> 'retired' and exists (select 1 from public._cup_need(pr.id, d))
         and exists (select 1 from outlet_menu om join outlets x on x.id = om.outlet_id and (x.id = p_outlet or x.kitchen_id = p_outlet) where om.product_id = pr.id and om.enabled)), '[]'::jsonb),
    'cooking', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'raw_id', b.raw_ingredient_id, 'qty', b.raw_qty, 'soaked', b.source_ingredient_id is not null, 'at', coalesce(b.started_at, b.created_at), 'by', public._person_label(b.created_by), 'plan_id', b.plan_id) order by coalesce(b.started_at, b.created_at))
        from cook_batches b where b.outlet_id = p_outlet and b.status = 'active' and b.cooked_qty is null and b.created_at >= f), '[]'::jsonb),
    'done', jsonb_build_object(
      'soaks', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'raw_id', b.raw_ingredient_id, 'qty', b.raw_qty, 'at', coalesce(b.started_at, b.created_at), 'by', public._person_label(b.created_by), 'plan_id', b.plan_id) order by b.created_at desc) from soak_batches b where b.outlet_id = p_outlet and b.status = 'active' and b.created_at >= greatest(f, now() - interval '40 hours')), '[]'::jsonb),
      'weighs', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'raw_id', b.raw_ingredient_id, 'qty', b.raw_qty, 'out', b.cooked_qty, 'soaked', b.source_ingredient_id is not null, 'one', b.one_step, 'skipped', b.stock_skipped, 'at', b.finished_at, 'by', public._person_label(b.finished_by), 'plan_id', b.plan_id) order by b.finished_at desc) from cook_batches b where b.outlet_id = p_outlet and b.status = 'active' and b.cooked_qty is not null and b.created_at >= f and b.finished_at >= now() - interval '24 hours'), '[]'::jsonb),
      'splits', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'product_id', b.product_id, 'cups', b.cups, 'frozen', i.cup_state = 'frozen', 'at', b.made_at, 'by', public._person_label(b.created_by), 'plan_id', b.plan_id) order by b.created_at desc) from cup_batches b join ingredients i on i.id = b.cup_item_id where b.outlet_id = p_outlet and b.status = 'active' and b.created_at >= now() - interval '24 hours'), '[]'::jsonb)),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', pl.id, 'for_date', pl.for_date, 'days', pl.days, 'at', pl.created_at, 'by', public._person_label(pl.created_by),
          'cups', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', c.outlet_id, 'product_id', c.product_id, 'cups', c.cups, 'form', coalesce(c.form, 'cup'))) from delivery_plan_cups c where c.plan_id = pl.id), '[]'::jsonb),
          'lines', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', l.outlet_id, 'item_id', l.ingredient_id, 'raw_id', i.cooked_of, 'qty', l.qty)) from delivery_plan_lines l join ingredients i on i.id = l.ingredient_id where l.plan_id = pl.id), '[]'::jsonb),
          'cook', coalesce((select jsonb_agg(jsonb_build_object('raw_id', c.raw_ingredient_id, 'total', c.deliver_qty, 'need', c.need_qty,
                     'made', coalesce((select sum(b.cooked_qty) from cook_batches b where b.plan_id = pl.id and b.raw_ingredient_id = c.raw_ingredient_id and b.status = 'active'), 0))) from delivery_plan_cook c where c.plan_id = pl.id), '[]'::jsonb),
          'split', coalesce((select jsonb_object_agg(z.product_id, z.n) from (select b.product_id, sum(b.cups) n from cup_batches b where b.plan_id = pl.id and b.status = 'active' group by 1) z), '{}'::jsonb),
          'sent', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', z.to_outlet, 'item_id', z.ingredient_id, 'product_id', z.cup_of, 'raw_id', z.cooked_of, 'qty', z.q, 'got', z.got)) from (
                select t.to_outlet, l.ingredient_id, i.cup_of, i.cooked_of, sum(l.qty) q, coalesce(sum(l.qty) filter (where public._transfer_state(t.id) = 'received'), 0) got from stock_transfers t join stock_transfer_lines l on l.transfer_id = t.id join ingredients i on i.id = l.ingredient_id
                 where t.plan_id = pl.id and public._transfer_state(t.id) <> 'cancelled' and (i.cup_of is not null or i.cooked_of is not null or i.grp = 'packaging') group by 1, 2, 3, 4) z), '[]'::jsonb)) order by pl.for_date)
        from delivery_plans pl where pl.kitchen_id = p_outlet and pl.status = 'open' and pl.for_date >= d - 1), '[]'::jsonb),
    -- hàng bếp sẽ giao cho chi nhánh này
    'incoming', case when v_kit then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('for_date', pl.for_date, 'raw_id', z.raw_id, 'qty', z.q, 'ready', public._item_bal(v_k, ci.id) >= z.q) order by pl.for_date)
        from delivery_plans pl cross join lateral (select u.raw_id, sum(u.q) q from (
               select i.cooked_of raw_id, l.qty q from delivery_plan_lines l join ingredients i on i.id = l.ingredient_id and i.cooked_of is not null where l.plan_id = pl.id and l.outlet_id = p_outlet
               union all select nd.raw_id, c.cups * nd.qty from delivery_plan_cups c cross join lateral public._cup_need(c.product_id, d) nd join ingredients i on i.id = nd.raw_id and i.cooked_at_kitchen where c.plan_id = pl.id and c.outlet_id = p_outlet and c.form = 'cup') u group by u.raw_id) z
        join ingredients ci on ci.cooked_of = z.raw_id
       where pl.kitchen_id = v_k and pl.status = 'open' and pl.for_date >= d
         and not exists (select 1 from stock_transfers t where t.plan_id = pl.id and t.to_outlet = p_outlet and public._transfer_state(t.id) = 'received')), '[]'::jsonb) end,
    'pending', (select count(*) from stock_transfers t where t.to_outlet = p_outlet and public._transfer_state(t.id) = 'sent'),
    'packs', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'unit', a.unit, 'qty', public._item_bal(p_outlet, a.id)) order by a.sort_order, a.name) from ingredients a where a.org_id = o.org_id and a.grp = 'packaging' and a.status = 'active'), '[]'::jsonb),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name,
          'src', (select jsonb_object_agg(i.id, public._ing_source(x.id, i.id, d)) from ingredients i where i.org_id = o.org_id and i.cooked_at_kitchen and i.cooked_of is null and i.status = 'active'),
          'ready', (select jsonb_object_agg(i.cooked_of, public._item_bal(x.id, i.id)) from ingredients i join ingredients r on r.id = i.cooked_of and r.cooked_at_kitchen where i.org_id = o.org_id),
          'closed', exists (select 1 from day_ends de where de.outlet_id = x.id and de.business_date = d and de.status = 'active'),
          'products', coalesce((select jsonb_agg(jsonb_build_object('id', pr.id,
                'avg', round(coalesce((select sum(ol.qty) from orders od join order_lines ol on ol.order_id = od.id where od.outlet_id = x.id and od.status = 'active' and od.business_date between d - 7 and d - 1 and ol.product_id = pr.id), 0) / 7.0, 2),
                'cups', coalesce((select sum(m.qty_delta) from stock_movements m join ingredients ci on ci.id = m.ingredient_id and ci.cup_of = pr.id where m.outlet_id = x.id), 0))) from outlet_menu om join products pr on pr.id = om.product_id
             where om.outlet_id = x.id and om.enabled and not pr.is_custom and exists (select 1 from public._cup_need(pr.id, d))), '[]'::jsonb),
          'supplies', coalesce((select jsonb_object_agg(a.id, jsonb_build_object('qty', public._item_bal(x.id, a.id), 'use', round(coalesce((select sum(-m.qty_delta) from stock_movements m where m.outlet_id = x.id and m.ingredient_id = a.id and m.reason = 'sale_packaging' and m.business_date between d - 14 and d - 1), 0)
                  / greatest(1, least(14, d - coalesce((select min(m.business_date) from stock_movements m where m.outlet_id = x.id and m.ingredient_id = a.id and m.reason = 'sale_packaging'), d - 1))), 2)))
               from ingredients a where a.org_id = o.org_id and a.status = 'active' and (a.grp = 'packaging' or a.code in ('cacao', 'matcha'))), '{}'::jsonb)) order by x.name)
        from outlets x where x.org_id = o.org_id and x.sells_cooked and (x.id = p_outlet or (v_kit and x.kitchen_id = p_outlet))), '[]'::jsonb),
    'powders', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'g', (select max(nd.qty) from outlet_menu om join outlets x on x.id = om.outlet_id and (x.id = p_outlet or x.kitchen_id = p_outlet) cross join lateral public._cup_need(om.product_id, d) nd where om.enabled and nd.raw_id = a.id),
          'products', (select jsonb_agg(distinct om.product_id) from outlet_menu om join outlets x on x.id = om.outlet_id and (x.id = p_outlet or x.kitchen_id = p_outlet) cross join lateral public._cup_need(om.product_id, d) nd where om.enabled and nd.raw_id = a.id)) order by a.sort_order)
        from ingredients a where a.org_id = o.org_id and a.code in ('cacao', 'matcha') and a.status = 'active'), '[]'::jsonb));
end $$;

-- Các lần ghi của một loại hạt, mới nhất trước (CT08)
create or replace function public.fn_flow_history(p_outlet uuid, p_raw uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(z) order by z.seq desc) from (
    select max(m.server_seq) seq, m.ref_table tbl, m.ref_id ref, m.reason, m.created_at at, public._person_label(max(m.created_by::text)::uuid) "by",
           jsonb_agg(jsonb_build_object('state', case when i.id = p_raw then 'goc' when i.soaked_of is not null then 'ngam' when i.cooked_of is not null then 'san' else 'dong' end, 'qty', m.qty_delta) order by m.qty_delta) moves,
           case m.ref_table when 'cup_batches' then (select jsonb_build_object('cups', c.cups, 'product', pr.short_name, 'active', c.status = 'active') from cup_batches c join products pr on pr.id = c.product_id where c.id = m.ref_id)
             when 'cook_batches' then (select jsonb_build_object('raw', c.raw_qty, 'out', c.cooked_qty, 'one', c.one_step, 'active', c.status = 'active') from cook_batches c where c.id = m.ref_id)
             when 'soak_batches' then (select jsonb_build_object('raw', c.raw_qty, 'active', c.status = 'active') from soak_batches c where c.id = m.ref_id)
             when 'stock_transfers' then (select jsonb_build_object('code', t.code) from stock_transfers t where t.id = m.ref_id) end info
      from stock_movements m join ingredients i on i.id = m.ingredient_id
     where m.outlet_id = p_outlet and public._dry_of(m.ingredient_id) = p_raw and i.cup_of is null and m.created_at > now() - interval '14 days'
     group by m.ref_table, m.ref_id, m.reason, m.created_at order by 1 desc limit 40) z), '[]'::jsonb);
end $$;

-- ===== 4. Phiếu giao =====
-- Kho đang có theo đúng mặt hàng của từng dòng; dòng nào quá kho thì từ chối cả phiếu. Hàng tươi chưa ghi ngày làm thì lấy theo lô cũ nhất còn trong kho.
create or replace function public._flow_check_lines(p_from uuid, p_to uuid, p_lines jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_keep int; v_bad text; v_new jsonb;
begin
  select org_id into v_org from outlets where id = p_from;
  select coalesce((select cooked_sell_days from org_kitchen_settings where org_id = v_org), 2) into v_keep;
  create temp table if not exists _flow_lines (ord int, line jsonb, item uuid, qty numeric) on commit drop;
  truncate _flow_lines;
  insert into _flow_lines
  select e.ord, e.x, case when nullif(e.x->>'product_id', '') is not null then public._cup_item((e.x->>'product_id')::uuid, coalesce(e.x->>'state', 'fresh'))
      when nullif(e.x->>'raw_id', '') is not null then case e.x->>'state' when 'ngam' then public._soaked_item((e.x->>'raw_id')::uuid) when 'dong' then public._frozen_item(public._cooked_item((e.x->>'raw_id')::uuid)) when 'san' then public._cooked_item((e.x->>'raw_id')::uuid) else (e.x->>'raw_id')::uuid end
      else (e.x->>'ingredient_id')::uuid end, (e.x->>'qty')::numeric
    from jsonb_array_elements(p_lines) with ordinality e(x, ord);
  select string_agg(z.name || ' giao ' || public._gam(z.q) || ' ' || z.u || ', kho còn ' || public._gam(greatest(z.b, 0)) || ' ' || z.u, '; ' order by z.name) into v_bad from (
    select case when i.cup_of is not null then (select p.name from products p where p.id = i.cup_of) || case when i.cup_state = 'frozen' then ' cấp đông' else '' end else i.name end as name,
           case i.unit when 'cai' then 'cái' else i.unit end u, sum(f.qty) q, public._item_bal(p_from, f.item) b
      from _flow_lines f join ingredients i on i.id = f.item where f.qty > 0 group by i.id, f.item) z where z.q > z.b + 0.0005;
  if v_bad is not null then
    raise exception 'Giao nhiều hơn kho: %. Bớt số giao cho vừa kho rồi gửi lại. Đã nấu, đã chia ly mà chưa ghi thì ghi ở Chế biến trước.', v_bad using hint = 'OVER_STOCK';
  end if;
  select jsonb_agg(case when nullif(f.line->>'cooked_on', '') is null and ((i.cup_of is not null and i.cup_state = 'fresh') or i.cooked_of is not null)
      then f.line || jsonb_build_object('cooked_on', coalesce((select min(l.expires_at) - v_keep from public._flow_lots(p_from, f.item) l), public.vn_today())) else f.line end order by f.ord) into v_new
    from _flow_lines f left join ingredients i on i.id = f.item;
  return v_new;
end $$;

-- Phiếu riêng có ly hoặc đồ đã nấu cho chi nhánh đang có kế hoạch mở thì tính vào kế hoạch đó
create or replace function public._flow_open_plan(p_from uuid, p_to uuid, p_lines jsonb) returns uuid
language sql stable security definer set search_path = public as $$
  select pl.id from delivery_plans pl
   where pl.kitchen_id = p_from and pl.status = 'open' and pl.for_date >= public.vn_today() and exists (select 1 from delivery_plan_cups c where c.plan_id = pl.id and c.outlet_id = p_to)
     and exists (select 1 from jsonb_array_elements(p_lines) x where nullif(x->>'product_id', '') is not null or x->>'state' = 'san' or exists (select 1 from ingredients i where i.id = nullif(x->>'ingredient_id', '')::uuid and i.cooked_of is not null))
   order by pl.for_date limit 1
$$;

create or replace function public.fn_send_transfers(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x jsonb; v_out jsonb := '[]'::jsonb; v_from uuid := (p->>'from_outlet')::uuid;
begin
  if auth.uid() is null or v_from is null or not public.can_access_outlet(v_from) then raise exception 'Bạn không có quyền lập phiếu ở cơ sở này' using errcode = '42501'; end if;
  if jsonb_array_length(coalesce(p->'transfers', '[]'::jsonb)) = 0 then raise exception 'Chưa có phiếu nào để gửi'; end if;
  perform pg_advisory_xact_lock(hashtext('transfer-' || v_from::text));
  -- Đủ kho cho cả lô trước, để câu báo nói đúng tổng chứ không phải phần còn lại sau phiếu đầu
  if public._flow_on(v_from) and not exists (select 1 from stock_transfers t where t.client_id in (select nullif(y->>'client_id', '')::uuid from jsonb_array_elements(p->'transfers') y)) then
    perform public._flow_check_lines(v_from, null, (select jsonb_agg(l) from jsonb_array_elements(p->'transfers') y cross join lateral jsonb_array_elements(coalesce(y->'lines', '[]'::jsonb)) l));
  end if;
  for x in select * from jsonb_array_elements(p->'transfers') loop
    v_out := v_out || public.fn_send_transfer(x || jsonb_build_object('from_outlet', v_from, 'kind', 'deliver'));
  end loop;
  return jsonb_build_object('transfers', v_out);
end $$;

do $$ declare f text; begin
  foreach f in array array['_flow_from(uuid)', '_flow_on(uuid)', '_ing_source(uuid,uuid,date)', '_flow_lots(uuid,uuid)', '_last_counted(uuid,uuid)', '_last_cup_counted(uuid,uuid)', '_hm(timestamptz)', '_gam(numeric)',
    '_flow_move(uuid,uuid,numeric,text,text,uuid,date,date)', '_flow_begin(uuid,text)', '_flow_raw(uuid,uuid,date)', '_flow_plan_ok(uuid,text)', '_flow_pots_out(uuid,jsonb)', '_flow_pots_check(uuid,jsonb)', '_flow_check_lines(uuid,uuid,jsonb)', '_flow_open_plan(uuid,uuid,jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['fn_set_cook_flow(jsonb)', 'fn_ingredient_sources(uuid)', 'fn_save_ingredient_sources(jsonb)', 'fn_flow_lock_plan(jsonb)', 'fn_flow_soak(jsonb)', 'fn_flow_cook(jsonb)', 'fn_flow_weigh(jsonb)', 'fn_flow_split(jsonb)',
    'fn_flow_undo(jsonb)', 'fn_flow(uuid)', 'fn_flow_on(uuid)', 'fn_flow_history(uuid,uuid)', 'fn_send_transfers(jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

-- ===== 5. Vá các hàm đang chạy (chỉ có tác dụng khi bật cờ, trừ chỗ ghi rõ) =====
create function pg_temp.va224(p_fn text, p_from text, p_to text) returns void language plpgsql as $f$
declare d text; n int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.proname = p_fn and p.pronamespace = 'public'::regnamespace;
  n := (length(d) - length(replace(d, p_from, ''))) / length(p_from);
  if n <> 1 then raise exception '%: thấy % chỗ, cần 1: %', p_fn, n, left(p_from, 120); end if;
  execute replace(d, p_from, p_to);
end $f$;
do $do$
begin
  -- Bếp đã bật: phiếu giao không quá kho, gắn kế hoạch đang mở, tự điền ngày làm. Đặt sau khóa kho để số kho là số mới nhất.
  perform pg_temp.va224('fn_send_transfer', $x$perform pg_advisory_xact_lock(hashtext('transfer-' || v_from::text));$x$,
    $x$perform pg_advisory_xact_lock(hashtext('transfer-' || v_from::text));
  if v_down and public._flow_on(v_from) then
    -- Hai lần gửi cùng một phiếu chờ nhau ở khóa: lần sau trả lại phiếu vừa ghi, không báo thiếu kho oan
    select id, code into v_id, v_code from stock_transfers where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'code', v_code, 'duplicate', true); end if;
    v_lines := public._flow_check_lines(v_from, v_to, v_lines);
    if nullif(p->>'plan_id', '') is null then p := p || jsonb_build_object('plan_id', public._flow_open_plan(v_from, v_to, v_lines)); end if;
  end if;$x$);
  -- App bản cũ còn mở khi bếp đã bật cách mới
  perform pg_temp.va224('fn_lock_delivery_plan', $x$if k.model <> 'KITCHEN' then$x$, $x$if public._flow_on(v_kitchen) then raise exception 'Bếp đã chuyển sang Kế hoạch nấu-giao mới. Tải lại app rồi lập lại.' using hint = 'RELOAD'; end if;
  if k.model <> 'KITCHEN' then$x$);
  perform pg_temp.va224('trg_cook_batch_plan', 'if new.plan_id is null then', 'if new.plan_id is null and not public._flow_on(new.outlet_id) then');
  perform pg_temp.va224('trg_soak_batch_plan', 'if new.plan_id is null then', 'if new.plan_id is null and not public._flow_on(new.outlet_id) then');
  -- Màn Bán: tính cả ly, hạt chi nhánh tự làm (trước đây chỉ có hàng nhận từ bếp mới hiện)
  perform pg_temp.va224('fn_sale_availability', $x$m.ingredient_id = c.id and m.reason = 'transfer_in'$x$, $x$m.ingredient_id = c.id and m.reason in ('transfer_in', 'batch_in')$x$);
  perform pg_temp.va224('fn_sale_availability', $x$bool_or(m.reason = 'transfer_in')$x$, $x$bool_or(m.reason in ('transfer_in', 'batch_in'))$x$);
  -- Tồn kho: một hạt đi qua ngâm, nấu, chia, giao chỉ tính là dùng một lần, lúc rời kho gốc; thêm phần đang nấu
  perform pg_temp.va224('fn_stock_overview', $x$coalesce(sum(-sm.qty_delta) filter (where sm.reason in ('sale_packaging', 'batch_use', 'transfer_out')$x$,
    $x$coalesce(sum(-sm.qty_delta) filter (where (o.model <> 'KITCHEN' or o.cook_flow_from is null or m.kind = 'goc') and (sm.reason in ('sale_packaging', 'batch_use', 'transfer_out') or (sm.reason = 'reversal' and o.cook_flow_from is not null and sm.ref_table in ('soak_batches', 'cook_batches', 'cup_batches', 'stock_transfers')))$x$);
  perform pg_temp.va224('fn_stock_overview', $x$'kitchen', o.model = 'KITCHEN',$x$, $x$'kitchen', o.model = 'KITCHEN',
    'cooking', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'raw_id', b.raw_ingredient_id, 'name', i.name, 'qty', b.raw_qty, 'at', coalesce(b.started_at, b.created_at)) order by b.created_at) from cook_batches b join ingredients i on i.id = b.raw_ingredient_id
        where b.outlet_id = p_outlet and b.status = 'active' and b.cooked_qty is null and b.created_at >= public._flow_from(p_outlet)), '[]'::jsonb),$x$);
  -- Hạn bán ở chi nhánh: thêm phần tự nấu, tự chia
  perform pg_temp.va224('_fresh_lots', $x$group by 1, 2, 3, 4, 5),$x$, $x$group by 1, 2, 3, 4, 5
    union all
    select null::uuid, null::text, null::date, m.expires_at - o.keep, m.expires_at, sum(m.qty_delta)
      from o join stock_movements m on m.outlet_id = o.id and m.ingredient_id = p_item and m.ref_table in ('cook_batches', 'cup_batches') and m.reason in ('batch_in', 'reversal') and m.business_date > public.vn_today() - 60
     where o.model <> 'KITCHEN' group by m.ref_id, m.expires_at, o.keep having sum(m.qty_delta) filter (where m.reason = 'batch_in') > 0
       and coalesce((select sum(r.qty_delta) from stock_movements r where r.ref_id = m.ref_id and r.ingredient_id = p_item), 0) > 0.0005),$x$);
  -- Kiểm kho: còn nồi chưa cân của loại đang đếm thì phải chọn cân luôn hay để ra ngoài
  perform pg_temp.va224('fn_post_count', $x$select org_id into v_org from outlets where id = v_outlet;$x$, $x$select org_id into v_org from outlets where id = v_outlet;
  if public._flow_on(v_outlet) then
    perform public._flow_pots_out(v_outlet, p->'pots_out');
    perform public._flow_pots_check(v_outlet, v_weighs || coalesce(p->'lines', '[]'::jsonb));
  end if;$x$);
  perform pg_temp.va224('fn_post_day_end', $x$if v_date > public.vn_today() then$x$, $x$if p ? 'pots_out' then perform public._flow_pots_out(v_outlet, p->'pots_out'); end if;
  -- Báo cáo của ngày cũ thì cân từ hôm đó, không dính nồi đang nấu hôm nay
  if v_date = public.vn_today() then perform public._flow_pots_check(v_outlet, coalesce(p->'weighs', '[]'::jsonb)); end if;
  if v_date > public.vn_today() then$x$);
  -- Lịch sử kế hoạch, phiếu giao: ngày của kế hoạch là ngày giao
  perform pg_temp.va224('fn_delivery_plans', $x$'date', (p.created_at at time zone 'Asia/Ho_Chi_Minh')::date,$x$, $x$'date', coalesce(p.for_date, (p.created_at at time zone 'Asia/Ho_Chi_Minh')::date), 'for_date', p.for_date,$x$);
  perform pg_temp.va224('fn_stock_transfers', $x$'date', (dp.created_at at time zone 'Asia/Ho_Chi_Minh')::date,$x$, $x$'date', coalesce(dp.for_date - 1, (dp.created_at at time zone 'Asia/Ho_Chi_Minh')::date),$x$);
  -- App hiện các ngày bán từ hôm sau "date"; kế hoạch mới bán ngay từ ngày giao
  perform pg_temp.va224('fn_stock_transfers', $x$'days', coalesce((select s.plan_days$x$, $x$'days', coalesce(dp.days, (select s.plan_days$x$);
  perform pg_temp.va224('fn_chain_overview', $x$from delivery_plans where kitchen_id = o.id and status = 'active')$x$, $x$from delivery_plans where kitchen_id = o.id and status = case when public._flow_on(o.id) then 'open' else 'active' end)$x$);
  -- Báo cáo bếp: lần cân đã hoàn tác không tính là đã nấu (áp cả khi chưa bật)
  perform pg_temp.va224('fn_kitchen_report', $x$filter (where reason = 'batch_in' and outlet_id = p_kitchen) as made$x$, $x$filter (where (reason = 'batch_in' or (reason = 'reversal' and ref_table = 'cook_batches')) and outlet_id = p_kitchen) as made$x$);
  -- Thiết lập: giờ bắt đầu nấu, mức nhắc sắp hết
  perform pg_temp.va224('fn_set_org_setting', $x$('kitchen.weigh_every_days', 'org_kitchen_settings', 'weigh_every_days', 'int', 1, 14),$x$, $x$('kitchen.weigh_every_days', 'org_kitchen_settings', 'weigh_every_days', 'int', 1, 14),
    ('kitchen.cook_start', 'org_kitchen_settings', 'cook_start', 'time', null, null),
    ('kitchen.low_days', 'org_kitchen_settings', 'low_days', 'int', 1, 30),
    ('kitchen.weigh_warn_pct', 'org_kitchen_settings', 'weigh_warn_pct', 'num', 1, 100),$x$);
  perform pg_temp.va224('fn_org_settings', $x$'weigh_every_days', k.weigh_every_days,$x$, $x$'weigh_every_days', k.weigh_every_days, 'cook_start', to_char(k.cook_start, 'HH24:MI'), 'low_days', k.low_days, 'weigh_warn_pct', k.weigh_warn_pct,$x$);
  perform pg_temp.va224('fn_org_settings', $x$'sells_cooked', o.sells_cooked,$x$, $x$'sells_cooked', o.sells_cooked, 'flow', public._flow_on(o.id),$x$);
end $do$;
