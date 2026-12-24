-- 0217 (chạy trên production dưới tên khach_hang, chữ 0216 bên trong là số cũ): hồ sơ khách hàng (việc 27, Tùng duyệt 24/12/2026 15:56, K1–K8; đặc tả docs/phan-tich/Thiet_ke_khach_hang_v0.1.md).
-- Đơn cũ không đổi tên, tiền, ngày; chỉ thêm orders.customer_id. Gộp khách chỉ ghi merged_into, không sửa đơn.

create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0216), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

-- ===== 1. Bảng =====
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id),
  outlet_id uuid not null references public.outlets(id),
  is_test boolean not null default false,
  name text not null check (btrim(name) <> '' and char_length(name) <= 80),
  phone text check (phone ~ '^0[0-9]{9,10}$'),
  birth_day smallint check (birth_day between 1 and 31),
  birth_month smallint check (birth_month between 1 and 12),
  birth_year smallint check (birth_year between 1900 and 2100),
  consent_at timestamptz,
  consent_by uuid,
  merged_into uuid references public.customers(id),
  client_id uuid unique,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (merged_into is null or merged_into <> id),
  check ((birth_day is null) = (birth_month is null)),
  check (birth_year is null or birth_day is not null),
  check (consent_at is not null or (phone is null and birth_day is null))
);
comment on table public.customers is '0216: hồ sơ khách. merged_into: đã gộp vào khách nào. App chỉ đọc, ghi qua fn_*, không đọc thẳng bảng vì có số điện thoại';
comment on column public.customers.outlet_id is 'Chi nhánh tạo hồ sơ';
create unique index customers_phone_uq on public.customers (org_id, is_test, phone) where phone is not null and merged_into is null;
create index customers_merged_idx on public.customers (merged_into) where merged_into is not null;

create table public.customer_events (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  kind text not null check (kind in ('create', 'edit', 'merge', 'split')),
  other_id uuid references public.customers(id),
  before jsonb,
  after jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table public.customer_events is '0216: nhật ký hồ sơ khách, chỉ thêm. merge, split: customer_id là khách giữ lại, other_id là khách được gộp vào hoặc tách ra';
create index customer_events_idx on public.customer_events (customer_id, created_at desc);

create table public.customer_not_same (
  a uuid not null references public.customers(id),
  b uuid not null references public.customers(id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
comment on table public.customer_not_same is '0216: cặp chủ đã bấm "Không phải", app không gợi ý gộp lại';

-- Không có policy đọc: số điện thoại chỉ ra ngoài qua hàm có kiểm quyền
alter table public.customers enable row level security;
alter table public.customer_events enable row level security;
alter table public.customer_not_same enable row level security;
revoke all on public.customers, public.customer_events, public.customer_not_same from anon, authenticated;

alter table public.orders add column if not exists customer_id uuid references public.customers(id);
comment on column public.orders.customer_id is '0216: hồ sơ khách lúc ghi đơn; null = khách lẻ. Khách đã gộp thì đi theo customers.merged_into';
create index if not exists orders_customer_idx on public.orders (customer_id) where customer_id is not null;

-- Cờ tính năng: orgs.settings.customers_on
update public.orgs set settings = coalesce(settings, '{}'::jsonb) || '{"customers_on": true}'::jsonb;

-- ===== 2. Hàm dùng chung =====
-- Tên để so: bỏ hoa thường, khoảng trắng thừa; null = khách lẻ
create or replace function public._customer_key(p_name text) returns text language sql immutable set search_path to 'public' as $$
  select case when k in ('', 'khách lẻ') then null else k end
    from (select lower(regexp_replace(btrim(normalize(coalesce(p_name, ''), NFC)), '\s+', ' ', 'g')) as k) s
$$;

-- Khách giữ lại của mỗi hồ sơ (đi hết chuỗi gộp)
create or replace function public._customer_tree(p_org uuid, p_test boolean) returns table (id uuid, root uuid)
language sql stable security definer set search_path to 'public' as $$
  with recursive r as (
    select c.id, c.id as root from customers c where c.org_id = p_org and c.is_test = p_test and c.merged_into is null
    union all
    select c.id, r.root from customers c join r on c.merged_into = r.id)
  select r.id, r.root from r
$$;

create or replace function public._customer_root(p_id uuid) returns uuid language sql stable security definer set search_path to 'public' as $$
  with recursive r as (
    select c.id, c.merged_into from customers c where c.id = p_id
    union all
    select c.id, c.merged_into from customers c join r on c.id = r.merged_into)
  select r.id from r where r.merged_into is null
$$;

-- Mọi hồ sơ nằm trong một khách, gồm cả chính nó
create or replace function public._customer_members(p_root uuid) returns table (id uuid) language sql stable security definer set search_path to 'public' as $$
  with recursive r as (
    select c.id from customers c where c.id = p_root
    union all
    select c.id from customers c join r on c.merged_into = r.id)
  select r.id from r
$$;

-- Chi nhánh của một khách: nơi có đơn chưa hủy và nơi tạo hồ sơ
create or replace function public._customer_outlets(p_root uuid) returns table (outlet_id uuid) language sql stable security definer set search_path to 'public' as $$
  select o.outlet_id from orders o where o.status = 'active' and o.customer_id in (select id from _customer_members(p_root))
  union
  select c.outlet_id from customers c where c.id in (select id from _customer_members(p_root))
$$;

create or replace function public._customer_info(c customers) returns jsonb language sql stable set search_path to 'public' as $$
  select jsonb_build_object('name', c.name, 'phone', c.phone, 'birth_day', c.birth_day, 'birth_month', c.birth_month, 'birth_year', c.birth_year,
                            'consent_at', c.consent_at, 'consent_by', c.consent_by)
$$;

create or replace function public._phone_norm(p text) returns text language plpgsql immutable set search_path to 'public' as $$
declare v text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g');
begin
  if v = '' then
    if btrim(coalesce(p, '')) <> '' then raise exception 'Số điện thoại chỉ gồm chữ số. Sửa lại rồi lưu.' using errcode = 'P0001'; end if;
    return null;
  end if;
  if v like '84%' and length(v) in (11, 12) then v := '0' || substr(v, 3); end if;
  if v !~ '^0[0-9]{9,10}$' then
    raise exception 'Số điện thoại phải có 10 số và bắt đầu bằng 0. Kiểm tra lại số vừa nhập.' using errcode = 'P0001';
  end if;
  return v;
end $$;

-- Khách đang giữ một số điện thoại (kể cả số nằm ở hồ sơ đã gộp vào)
create or replace function public._customer_of_phone(p_org uuid, p_test boolean, p_phone text) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select t.root from customers c join _customer_tree(p_org, p_test) t on t.id = c.id
   where c.phone = p_phone and c.org_id = p_org and c.is_test = p_test order by (c.id = t.root) desc limit 1
$$;

-- Khách trùng tên ở một chi nhánh, tính cả tên của hồ sơ đã gộp (K5)
create or replace function public._customer_by_name(p_outlet uuid, p_name text) returns setof uuid
language sql stable security definer set search_path to 'public' as $$
  select distinct t.root
    from outlets o join customers c on c.org_id = o.org_id and c.is_test = o.is_test
    join _customer_tree(o.org_id, o.is_test) t on t.id = c.id
   where o.id = p_outlet and _customer_key(c.name) = _customer_key(p_name)
     and (c.outlet_id = p_outlet or exists (select 1 from orders r where r.customer_id = c.id and r.outlet_id = p_outlet and r.status = 'active'))
$$;

-- ===== 3. Đơn cũ (K1): mỗi tên trong một chi nhánh thành một hồ sơ =====
do $$
declare r record; v_id uuid;
begin
  for r in
    select o.outlet_id, ou.org_id, ou.is_test, _customer_key(o.customer_name) as k,
           (array_agg(left(regexp_replace(btrim(normalize(o.customer_name, NFC)), '\s+', ' ', 'g'), 80) order by o.placed_at desc))[1] as name
      from orders o join outlets ou on ou.id = o.outlet_id
     where o.status = 'active' and _customer_key(o.customer_name) is not null
     group by 1, 2, 3, 4
  loop
    insert into customers (org_id, outlet_id, is_test, name) values (r.org_id, r.outlet_id, r.is_test, r.name) returning id into v_id;
    insert into customer_events (customer_id, kind, after) values (v_id, 'create', jsonb_build_object('name', r.name, 'from', 'đơn cũ (0216)'));
    update orders o set customer_id = v_id where o.outlet_id = r.outlet_id and o.status <> 'reversal' and _customer_key(o.customer_name) = r.k;
  end loop;
end $$;

-- ===== 4. Ghi đơn: gắn khách (K5) =====
create or replace function public._order_customer() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare ou outlets; c customers; v_ids uuid[];
begin
  if tg_op = 'UPDATE' and new.customer_name is not distinct from old.customer_name and new.customer_id is not distinct from old.customer_id then return new; end if;
  if new.status = 'reversal' then new.customer_id := null; return new; end if;
  select * into ou from outlets where id = new.outlet_id;
  if new.customer_id is not null then
    select * into c from customers where id = _customer_root(new.customer_id);
    if c.id is null or c.org_id <> ou.org_id or c.is_test <> ou.is_test then
      raise exception 'Không tìm thấy khách đã chọn. Chọn lại khách rồi lưu.' using errcode = 'P0001';
    end if;
    new.customer_id := c.id;
    if _customer_key(new.customer_name) is null then new.customer_name := c.name; end if;
    return new;
  end if;
  if _customer_key(new.customer_name) is null then return new; end if;
  -- Hai đơn cùng tên mới ghi cùng lúc: chỉ tạo một hồ sơ
  perform pg_advisory_xact_lock(hashtext('customers' || ou.org_id::text));
  select array_agg(x) into v_ids from _customer_by_name(new.outlet_id, new.customer_name) x;
  if cardinality(v_ids) > 1 then
    raise exception 'Có % khách cùng tên “%”. Chọn đúng khách trong danh sách rồi lưu.', cardinality(v_ids), btrim(new.customer_name)
      using errcode = 'P0001', hint = 'PICK_CUSTOMER';
  end if;
  if cardinality(v_ids) = 1 then new.customer_id := v_ids[1]; return new; end if;
  insert into customers (org_id, outlet_id, is_test, name)
  values (ou.org_id, ou.id, ou.is_test, left(regexp_replace(btrim(normalize(new.customer_name, NFC)), '\s+', ' ', 'g'), 80)) returning * into c;
  insert into customer_events (customer_id, kind, after) values (c.id, 'create', _customer_info(c));
  new.customer_id := c.id;
  return new;
end $$;
create trigger orders_customer before insert or update of customer_name, customer_id on public.orders
  for each row execute function public._order_customer();

select pg_temp.patch('fn_post_order',
  'placed_at, payment_method, customer_name)', 'placed_at, payment_method, customer_name, customer_id)',
  'case when v_gift then null else v_pay end, left(v_cust, 80))', 'case when v_gift then null else v_pay end, left(v_cust, 80), nullif(p->>''customer_id'', '''')::uuid)');

-- Sửa đơn: khách app gửi lên; không gửi mà tên giữ nguyên thì giữ khách cũ
select pg_temp.patch('fn_edit_order',
  '''payment_method'', v_pay, ''customer_name'', v_cust));',
  '''payment_method'', v_pay, ''customer_name'', v_cust,
    ''customer_id'', case when v_cust is null then null when nullif(p->>''customer_id'', '''') is not null then p->>''customer_id''
                        when v_cust is not distinct from v.customer_name then v.customer_id::text end));');

select pg_temp.patch('fn_move_orders',
  'customer_name, discount_vnd, discount_reason, discount_kind, discount_value, source,', 'customer_name, customer_id, discount_vnd, discount_reason, discount_kind, discount_value, source,',
  'v.customer_name, v.discount_vnd,', 'v.customer_name, v.customer_id, v.discount_vnd,');

select pg_temp.patch('fn_set_order_info',
  'set payment_method = v_pay, customer_name = v_cust where', 'set payment_method = v_pay, customer_name = v_cust, customer_id = case when v_cust is not distinct from o.customer_name then o.customer_id end where');

select pg_temp.patch('_order_snapshot', '''customer_name'', o.customer_name,', '''customer_name'', o.customer_name, ''customer_id'', o.customer_id,');

-- ===== 5. Đọc =====
-- Danh sách khách. p_all: mọi chi nhánh người gọi quản lý; không thì chỉ chi nhánh p_outlet và số đơn ở đó (K3).
-- ids gồm cả hồ sơ đã gộp, để báo cáo đếm đơn theo khách giữ lại.
create or replace function public.fn_customers(p_outlet uuid, p_all boolean default false) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare ou outlets; v_ids uuid[];
begin
  if auth.uid() is null or not can_access_outlet(p_outlet) then
    raise exception 'Bạn không có quyền xem khách ở cơ sở này' using errcode = '42501';
  end if;
  select * into ou from outlets where id = p_outlet;
  if p_all then
    select array_agg(id) into v_ids from outlets where org_id = ou.org_id and is_test = ou.is_test and can_manage_outlet(id);
  end if;
  v_ids := coalesce(v_ids, array[p_outlet]);
  return jsonb_build_object(
    'on', coalesce((select (settings->>'customers_on')::boolean from orgs where id = ou.org_id), false),
    'outlets', (select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from outlets where id = any(v_ids) and model <> 'KITCHEN'),
    'not_same', case when p_all then coalesce((select jsonb_agg(jsonb_build_array(a, b)) from customer_not_same n join customers c on c.id = n.a and c.org_id = ou.org_id and c.is_test = ou.is_test), '[]'::jsonb) else '[]'::jsonb end,
    'rows', coalesce((
      with tree as materialized (select * from _customer_tree(ou.org_id, ou.is_test)),
      ord as materialized (
        select t.root, o.customer_id, o.outlet_id, count(*) filter (where not o.is_gift) as n, max(o.business_date) as last, max(o.placed_at) as last_at
          from orders o join tree t on t.id = o.customer_id where o.status = 'active' group by 1, 2, 3),
      seen as (
        select root, outlet_id, sum(n) as n, max(last) as last, max(last_at) as last_at from (
          select root, outlet_id, n, last, last_at from ord
          union all
          select t.root, c.outlet_id, 0, null, null from customers c join tree t on t.id = c.id) x group by 1, 2),
      agg as (
        select s.root, count(*) filter (where s.n > 0) >= 2 as shared,
               sum(s.n) filter (where s.outlet_id = any(v_ids)) as n, max(s.last) filter (where s.outlet_id = any(v_ids)) as last, max(s.last_at) filter (where s.outlet_id = any(v_ids)) as last_at,
               jsonb_agg(jsonb_build_object('id', s.outlet_id, 'orders', s.n)) filter (where s.outlet_id = any(v_ids)) as outs
          from seen s group by 1 having bool_or(s.outlet_id = any(v_ids)))
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'name', c.name, 'phone', c.phone, 'birth_day', c.birth_day, 'birth_month', c.birth_month, 'birth_year', c.birth_year,
               'shared', a.shared, 'orders', a.n, 'last', a.last, 'outlets', a.outs,
               'ids', (select jsonb_agg(t.id) from tree t where t.root = c.id),
               'merged', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'outlet', mo.name) order by m.created_at, m.id)
                                     from tree t join customers m on m.id = t.id join outlets mo on mo.id = m.outlet_id
                                    where t.root = c.id and m.id <> c.id
                                      and (m.outlet_id = any(v_ids) or exists (select 1 from ord where ord.customer_id = m.id and ord.outlet_id = any(v_ids)))), '[]'::jsonb))
             order by a.last_at desc nulls last, c.created_at desc)
        from agg a join customers c on c.id = a.root), '[]'::jsonb));
end $$;

-- Một số điện thoại đủ số đã thuộc khách nào: chỉ trả tên và chi nhánh (K3)
create or replace function public.fn_customer_by_phone(p_outlet uuid, p_phone text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare ou outlets; v_root uuid;
begin
  if auth.uid() is null or not can_access_outlet(p_outlet) then
    raise exception 'Bạn không có quyền xem khách ở cơ sở này' using errcode = '42501';
  end if;
  select * into ou from outlets where id = p_outlet;
  v_root := _customer_of_phone(ou.org_id, ou.is_test, _phone_norm(p_phone));
  if v_root is null then return null; end if;
  return (select jsonb_build_object('id', c.id, 'name', c.name,
            'here', exists (select 1 from _customer_outlets(v_root) x where x.outlet_id = p_outlet),
            'outlets', (select jsonb_agg(o.name order by o.name) from _customer_outlets(v_root) x join outlets o on o.id = x.outlet_id))
            from customers c where c.id = v_root);
end $$;

-- Người gọi gộp, tách được khách này: quản lý mọi chi nhánh của khách (K4)
create or replace function public._customer_can_merge(p_root uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select auth.uid() is not null and exists (select 1 from _customer_outlets(p_root)) and not exists (select 1 from _customer_outlets(p_root) x where not can_manage_outlet(x.outlet_id))
$$;

create or replace function public.fn_customer(p_id uuid, p_outlet uuid, p_all boolean default false) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare c customers; ou outlets; v_ids uuid[]; v_mem uuid[]; v_can boolean;
begin
  select * into ou from outlets where id = p_outlet;
  select * into c from customers where id = _customer_root(p_id);
  if auth.uid() is null or not can_access_outlet(p_outlet) or c.id is null or c.org_id <> ou.org_id or c.is_test <> ou.is_test then
    raise exception 'Không tìm thấy khách này ở cơ sở đang chọn' using errcode = '42501';
  end if;
  if p_all then select array_agg(id) into v_ids from outlets where org_id = ou.org_id and is_test = ou.is_test and can_manage_outlet(id); end if;
  v_ids := coalesce(v_ids, array[p_outlet]);
  if not exists (select 1 from _customer_outlets(c.id) x where x.outlet_id = any(v_ids)) then
    raise exception 'Không tìm thấy khách này ở cơ sở đang chọn' using errcode = '42501';
  end if;
  select array_agg(id) into v_mem from _customer_members(c.id);
  v_can := p_all and _customer_can_merge(c.id);
  return _customer_info(c) || jsonb_build_object(
    'id', c.id, 'consent_name', case when c.consent_by is not null then _person_label(c.consent_by) end,
    'can_merge', v_can,
    'shared', (select count(distinct outlet_id) >= 2 from orders where status = 'active' and not is_gift and customer_id = any(v_mem)),
    'outlets', (select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
                  'orders', (select count(*) from orders r where r.status = 'active' and not r.is_gift and r.outlet_id = o.id and r.customer_id = any(v_mem))) order by o.name)
                  from _customer_outlets(c.id) x join outlets o on o.id = x.outlet_id where o.id = any(v_ids)),
    'merged', case when not v_can then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'into', m.merged_into,
                 'orders', (select count(*) from orders r where r.status = 'active' and not r.is_gift and r.customer_id in (select id from _customer_members(m.id))),
                 'outlets', (select jsonb_agg(o.name order by o.name) from _customer_outlets(m.id) x join outlets o on o.id = x.outlet_id),
                 'at', e.created_at, 'by', case when e.created_by is not null then _person_label(e.created_by) end) order by e.created_at desc nulls last)
          from customers m left join lateral (select * from customer_events e where e.kind = 'merge' and e.other_id = m.id order by e.created_at desc limit 1) e on true
         where m.id = any(v_mem) and m.id <> c.id), '[]'::jsonb) end,
    'recent', coalesce((select jsonb_agg(to_jsonb(q) order by q.placed_at desc) from (
        select r.id, r.outlet_id, o.name as outlet, r.business_date, r.placed_at, r.customer_name, r.total_vnd, r.is_gift,
               (select string_agg(l.qty || ' ' || case l.container when 'coc' then 'cốc' else 'chai' end || ' ' || p.name, ', ' order by p.sort_order) from order_lines l join products p on p.id = l.product_id where l.order_id = r.id) as items
          from orders r join outlets o on o.id = r.outlet_id
         where r.status = 'active' and r.outlet_id = any(v_ids) and r.customer_id = any(v_mem)
         order by r.placed_at desc limit 20) q), '[]'::jsonb));
end $$;

-- ===== 6. Ghi =====
-- Tạo (không có id) hoặc sửa hồ sơ. p: id?, client_id, outlet_id, name, phone, birth_day, birth_month, birth_year, consent
create or replace function public.fn_save_customer(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare ou outlets; c customers; o customers; v_root uuid; v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_name text := left(regexp_replace(btrim(normalize(coalesce(p->>'name', ''), NFC)), '\s+', ' ', 'g'), 80);
  v_phone text := _phone_norm(p->>'phone');
  v_d int := nullif(p->>'birth_day', '')::int; v_m int := nullif(p->>'birth_month', '')::int; v_y int := nullif(p->>'birth_year', '')::int;
  v_ok boolean := coalesce((p->>'consent')::boolean, false); v_taken uuid;
begin
  select * into ou from outlets where id = (p->>'outlet_id')::uuid;
  if auth.uid() is null or ou.id is null or not can_access_outlet(ou.id) then
    raise exception 'Bạn không có quyền ghi khách ở cơ sở này' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('customers' || ou.org_id::text));
  if nullif(p->>'id', '') is null and v_client is not null then
    select * into c from customers where client_id = v_client;
    if found then return _customer_info(c) || jsonb_build_object('id', _customer_root(c.id), 'duplicate', true); end if;
  end if;
  if _customer_key(v_name) is null then raise exception 'Chưa có tên khách. Gõ tên rồi lưu.' using errcode = 'P0001'; end if;
  if (v_d is null) <> (v_m is null) or (v_y is not null and v_d is null) then
    raise exception 'Ngày sinh cần cả ngày và tháng. Không biết thì để trống cả ba ô.' using errcode = 'P0001';
  end if;
  if v_d is not null and (v_m not between 1 and 12 or v_d < 1
      or v_d > extract(day from make_date(coalesce(v_y, 2000), v_m, 1) + interval '1 month' - interval '1 day')) then
    raise exception 'Không có ngày %/%. Kiểm tra lại ngày sinh.', v_d, v_m || coalesce('/' || v_y, '') using errcode = 'P0001';
  end if;
  if v_y is not null and (v_y < 1900 or make_date(v_y, v_m, v_d) > vn_today()) then
    raise exception 'Năm sinh % không đúng. Sửa lại, hoặc để trống ô Năm.', v_y using errcode = 'P0001';
  end if;

  if nullif(p->>'id', '') is not null then
    v_root := _customer_root((p->>'id')::uuid);
    select * into c from customers where id = v_root for update;
    if c.id is null or c.org_id <> ou.org_id or c.is_test <> ou.is_test
       or not exists (select 1 from _customer_outlets(v_root) x where can_access_outlet(x.outlet_id)) then
      raise exception 'Không tìm thấy khách này ở cơ sở của bạn' using errcode = '42501';
    end if;
  end if;
  if (v_phone is not null or v_d is not null) and not v_ok and c.consent_at is null then
    raise exception 'Hỏi khách rồi đánh dấu “Khách đồng ý cho lưu” trước khi lưu số điện thoại hoặc ngày sinh.' using errcode = 'P0001';
  end if;
  if v_phone is not null then
    v_taken := _customer_of_phone(ou.org_id, ou.is_test, v_phone);
    if v_taken is not null and v_taken is distinct from v_root then
      raise exception 'Số này đã có ở khách “%”. Dùng khách đó, hoặc nhập số khác.', (select name from customers where id = v_taken) using errcode = 'P0001', hint = 'PHONE_TAKEN';
    end if;
  end if;

  if c.id is null then
    insert into customers (org_id, outlet_id, is_test, name, phone, birth_day, birth_month, birth_year, consent_at, consent_by, client_id)
    values (ou.org_id, ou.id, ou.is_test, v_name, v_phone, v_d, v_m, v_y,
            case when v_phone is not null or v_d is not null then now() end, case when v_phone is not null or v_d is not null then auth.uid() end, v_client)
    returning * into c;
    insert into customer_events (customer_id, kind, after) values (c.id, 'create', _customer_info(c));
  else
    o := c;
    update customers set name = v_name, phone = v_phone, birth_day = v_d, birth_month = v_m, birth_year = v_y, updated_at = now(),
           consent_at = case when v_phone is null and v_d is null then null else coalesce(consent_at, now()) end,
           consent_by = case when v_phone is null and v_d is null then null when consent_at is null then auth.uid() else consent_by end
     where id = c.id returning * into c;
    if _customer_info(o) <> _customer_info(c) then
      insert into customer_events (customer_id, kind, before, after) values (c.id, 'edit', _customer_info(o), _customer_info(c));
    end if;
  end if;
  return _customer_info(c) || jsonb_build_object('id', c.id);
end $$;

-- Gộp drop vào keep. phone_from, birth_from: 'keep' | 'drop', chỉ cần khi hai bên khác nhau
create or replace function public.fn_save_customer_merge(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare k customers; d customers; o customers; v_pd boolean; v_bd boolean; v_org uuid;
begin
  select org_id into v_org from customers where id = (p->>'keep')::uuid;
  perform pg_advisory_xact_lock(hashtext('customers' || coalesce(v_org::text, '')));
  select * into k from customers where id = (p->>'keep')::uuid for update;
  select * into d from customers where id = (p->>'drop')::uuid for update;
  if k.id is null or d.id is null or k.org_id <> d.org_id or k.is_test <> d.is_test or not _customer_can_merge(_customer_root(k.id)) or not _customer_can_merge(_customer_root(d.id)) then
    raise exception 'Chỉ admin, hoặc chủ quản lý mọi chi nhánh của cả hai khách, mới gộp được' using errcode = '42501';
  end if;
  if k.id = d.id then raise exception 'Chọn hai khách khác nhau để gộp' using errcode = 'P0001'; end if;
  if d.merged_into = k.id then return jsonb_build_object('id', k.id, 'duplicate', true); end if;
  if k.merged_into is not null or d.merged_into is not null then
    raise exception 'Một trong hai khách đã được gộp trước đó. Tải lại danh sách rồi chọn lại.' using errcode = 'P0001';
  end if;
  if k.phone <> d.phone and coalesce(p->>'phone_from', '') not in ('keep', 'drop') then
    raise exception 'Hai khách có số điện thoại khác nhau. Chọn số giữ lại.' using errcode = 'P0001';
  end if;
  if k.birth_day is not null and d.birth_day is not null and (k.birth_day, k.birth_month, coalesce(k.birth_year, 0)) <> (d.birth_day, d.birth_month, coalesce(d.birth_year, 0))
     and coalesce(p->>'birth_from', '') not in ('keep', 'drop') then
    raise exception 'Hai khách có ngày sinh khác nhau. Chọn ngày giữ lại.' using errcode = 'P0001';
  end if;
  v_pd := d.phone is not null and (k.phone is null or p->>'phone_from' = 'drop');
  v_bd := d.birth_day is not null and (k.birth_day is null or p->>'birth_from' = 'drop');
  o := k;
  update customers set merged_into = k.id, updated_at = now() where id = d.id;
  update customers set phone = case when v_pd then d.phone else k.phone end,
         birth_day = case when v_bd then d.birth_day else k.birth_day end, birth_month = case when v_bd then d.birth_month else k.birth_month end, birth_year = case when v_bd then d.birth_year else k.birth_year end,
         consent_at = coalesce(k.consent_at, case when v_pd or v_bd then d.consent_at end), consent_by = case when k.consent_at is not null then k.consent_by when v_pd or v_bd then d.consent_by end, updated_at = now()
   where id = k.id returning * into k;
  insert into customer_events (customer_id, kind, other_id, before, after) values (k.id, 'merge', d.id, _customer_info(o), _customer_info(k));
  return jsonb_build_object('id', k.id);
end $$;

-- Tách một hồ sơ đã gộp. Đơn ghi sau lúc gộp vẫn ở khách giữ lại vì đơn trỏ thẳng tới khách đó.
-- Số điện thoại, ngày sinh lấy từ hồ sơ này lúc gộp thì trả về, khách giữ lại dùng lại số cũ của mình.
create or replace function public.fn_save_customer_split(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare d customers; a customers; o customers; b jsonb; v_root uuid; v_org uuid;
begin
  select org_id into v_org from customers where id = (p->>'id')::uuid;
  perform pg_advisory_xact_lock(hashtext('customers' || coalesce(v_org::text, '')));
  select * into d from customers where id = (p->>'id')::uuid for update;
  v_root := _customer_root(d.id);
  if d.id is null or not _customer_can_merge(v_root) then
    raise exception 'Chỉ admin, hoặc chủ quản lý mọi chi nhánh của khách, mới tách được' using errcode = '42501';
  end if;
  if d.merged_into is null then return jsonb_build_object('id', d.id, 'duplicate', true); end if;
  select * into a from customers where id = d.merged_into for update;
  loop
    o := a;
    if d.phone is not null and a.phone = d.phone then
      select e.before into b from customer_events e where e.customer_id = a.id and e.kind = 'merge' and e.after->>'phone' = d.phone and e.before->>'phone' is distinct from d.phone order by e.created_at desc limit 1;
      a.phone := case when _customer_of_phone(a.org_id, a.is_test, b->>'phone') is null then b->>'phone' end; -- số cũ đã sang khách khác thì để trống
    end if;
    if d.birth_day is not null and (a.birth_day, a.birth_month, coalesce(a.birth_year, 0)) = (d.birth_day, d.birth_month, coalesce(d.birth_year, 0)) then
      select e.before into b from customer_events e where e.customer_id = a.id and e.kind = 'merge'
         and (e.after->>'birth_day', e.after->>'birth_month', e.after->>'birth_year') is not distinct from (d.birth_day::text, d.birth_month::text, d.birth_year::text)
         and (e.before->>'birth_day', e.before->>'birth_month', e.before->>'birth_year') is distinct from (d.birth_day::text, d.birth_month::text, d.birth_year::text)
       order by e.created_at desc limit 1;
      if found then
        a.birth_day := (b->>'birth_day')::smallint; a.birth_month := (b->>'birth_month')::smallint; a.birth_year := (b->>'birth_year')::smallint;
      end if;
    end if;
    if a.phone is null and a.birth_day is null then a.consent_at := null; a.consent_by := null; end if;
    if _customer_info(o) <> _customer_info(a) then
      update customers set phone = a.phone, birth_day = a.birth_day, birth_month = a.birth_month, birth_year = a.birth_year, consent_at = a.consent_at, consent_by = a.consent_by, updated_at = now() where id = a.id;
      if a.id <> d.merged_into then insert into customer_events (customer_id, kind, before, after) values (a.id, 'edit', _customer_info(o), _customer_info(a)); end if;
    end if;
    if a.id = d.merged_into then insert into customer_events (customer_id, kind, other_id, before, after) values (a.id, 'split', d.id, _customer_info(o), _customer_info(a)); end if;
    exit when a.merged_into is null;
    select * into a from customers where id = a.merged_into for update;
  end loop;
  update customers set merged_into = null, updated_at = now() where id = d.id;
  return jsonb_build_object('id', d.id, 'from', v_root);
end $$;

create or replace function public.fn_mark_customers_not_same(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare x uuid := (p->>'a')::uuid; y uuid := (p->>'b')::uuid;
begin
  if x is null or y is null or x = y or not coalesce(_customer_can_merge(_customer_root(x)), false) or not coalesce(_customer_can_merge(_customer_root(y)), false) then
    raise exception 'Chỉ admin, hoặc chủ quản lý mọi chi nhánh của cả hai khách, mới bỏ qua gợi ý được' using errcode = '42501';
  end if;
  insert into customer_not_same (a, b) values (least(x, y), greatest(x, y)) on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- ===== 7. Quyền gọi =====
do $$
declare f text;
begin
  foreach f in array array['_customer_key(text)', '_customer_tree(uuid, boolean)', '_customer_root(uuid)', '_customer_members(uuid)', '_customer_outlets(uuid)', '_customer_info(customers)',
                           '_phone_norm(text)', '_customer_of_phone(uuid, boolean, text)', '_customer_by_name(uuid, text)', '_order_customer()', '_customer_can_merge(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['fn_customers(uuid, boolean)', 'fn_customer_by_phone(uuid, text)', 'fn_customer(uuid, uuid, boolean)', 'fn_save_customer(jsonb)',
                           'fn_save_customer_merge(jsonb)', 'fn_save_customer_split(jsonb)', 'fn_mark_customers_not_same(jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
