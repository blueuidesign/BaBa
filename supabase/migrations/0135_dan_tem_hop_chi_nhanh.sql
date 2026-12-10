-- 0135 (Tùng 10/12/2026 08:56, trả lời 09:1x)
-- 1. Dán tem vào ly, chai: bước mới ở thẻ Hôm nay của chi nhánh. Nhân viên ghi số ly, số chai đã dán tem, ghi được nhiều lần trong ngày.
--    Chỉ để báo cáo, so với số ly, chai đã bán (Tùng chọn). Không trừ kho: bán vẫn trừ "Tem dán ly" như cũ.
--    Sổ chỉ thêm: ghi sai thì hoàn tác bằng dòng đảo, có lý do.
-- 2. Hộp theo từng chi nhánh: org_boxes.outlet_id. Nhân viên chỉ thấy hộp của chi nhánh mình; chủ cơ sở ở bếp chính
--    đặt hộp cho từng chi nhánh của bếp. Nạp hộp Tùng gửi: Phan Văn Hớn 3 hộp, Gò Dầu 5 hộp.
--    Cân nhiều hộp một lần, một nguyên liệu cân nhiều lần: app cộng ở máy rồi gửi tổng cân, tổng bì như cũ, không đổi hàm cân.

-- 1. Dán tem
create table if not exists public.label_logs (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  business_date date not null,
  cups integer not null check (cups >= 0),
  bottles integer not null check (bottles >= 0),
  reversal_of uuid references public.label_logs(id),
  reason text,
  client_id uuid unique,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create unique index if not exists label_logs_one_reversal on public.label_logs (reversal_of) where reversal_of is not null;
create index if not exists label_logs_outlet_date on public.label_logs (outlet_id, business_date);
alter table public.label_logs enable row level security;
create policy label_logs_read on public.label_logs for select to authenticated using (public.can_access_outlet(outlet_id));

create or replace function public.fn_post_label(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_cups int := coalesce(nullif(p->>'cups', '')::int, 0);
  v_bottles int := coalesce(nullif(p->>'bottles', '')::int, 0); v_client uuid := nullif(p->>'client_id', '')::uuid; v_id uuid;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from label_logs where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id); end if;
  end if;
  if (select model from outlets where id = v_outlet) = 'KITCHEN' then raise exception 'Bếp không bán nên không ghi dán tem. Đổi sang chi nhánh rồi ghi lại.'; end if;
  if v_cups < 0 or v_bottles < 0 then raise exception 'Số ly, số chai không được âm'; end if;
  if v_cups + v_bottles = 0 then raise exception 'Chưa có số: nhập số ly hoặc số chai đã dán tem'; end if;
  insert into label_logs (outlet_id, business_date, cups, bottles, client_id, created_by)
  values (v_outlet, public.vn_today(), v_cups, v_bottles, v_client, auth.uid()) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.fn_post_label(jsonb) from public, anon;
grant execute on function public.fn_post_label(jsonb) to authenticated;

create or replace function public.fn_reverse_label(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l label_logs; v_id uuid;
begin
  select * into l from label_logs where id = p_id and reversal_of is null;
  if l.id is null or auth.uid() is null or not public.can_access_outlet(l.outlet_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'Cần lý do hoàn tác, ví dụ gõ nhầm số'; end if;
  if exists (select 1 from label_logs where reversal_of = p_id) then raise exception 'Lần ghi này đã hoàn tác rồi'; end if;
  insert into label_logs (outlet_id, business_date, cups, bottles, reversal_of, reason, created_by)
  values (l.outlet_id, l.business_date, l.cups, l.bottles, l.id, left(btrim(p_reason), 200), auth.uid()) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.fn_reverse_label(uuid, text) from public, anon;
grant execute on function public.fn_reverse_label(uuid, text) to authenticated;

-- Dán tem trong một ngày: các lần ghi, tổng đã dán, số ly và chai đã bán (đơn còn hiệu lực) để so
create or replace function public.fn_label_day(p_outlet uuid, p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.vn_today());
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return jsonb_build_object(
    'date', v_date,
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'cups', l.cups, 'bottles', l.bottles, 'at', l.created_at,
                  'by', (select coalesce(pr.full_name, pr.email) from profiles pr where pr.id = l.created_by),
                  'reversed', r.id is not null, 'reason', r.reason) order by l.created_at desc)
                from label_logs l left join label_logs r on r.reversal_of = l.id
               where l.outlet_id = p_outlet and l.business_date = v_date and l.reversal_of is null), '[]'::jsonb),
    'cups', coalesce((select sum(l.cups) from label_logs l where l.outlet_id = p_outlet and l.business_date = v_date and l.reversal_of is null
                        and not exists (select 1 from label_logs r where r.reversal_of = l.id)), 0),
    'bottles', coalesce((select sum(l.bottles) from label_logs l where l.outlet_id = p_outlet and l.business_date = v_date and l.reversal_of is null
                        and not exists (select 1 from label_logs r where r.reversal_of = l.id)), 0),
    'sold_cups', coalesce((select sum(ol.qty) from orders o join order_lines ol on ol.order_id = o.id
                            where o.outlet_id = p_outlet and o.business_date = v_date and o.status = 'active' and ol.container = 'coc'), 0),
    'sold_bottles', coalesce((select sum(ol.qty) from orders o join order_lines ol on ol.order_id = o.id
                            where o.outlet_id = p_outlet and o.business_date = v_date and o.status = 'active' and coalesce(ol.container, 'chai') = 'chai'), 0));
end $$;
revoke all on function public.fn_label_day(uuid, date) from public, anon;
grant execute on function public.fn_label_day(uuid, date) to authenticated;

-- 2. Hộp theo chi nhánh
alter table public.org_boxes add column if not exists outlet_id uuid references public.outlets(id);

-- Ai thấy hộp của một chi nhánh: người ở chi nhánh đó; chủ bếp cấp hàng cho chi nhánh đó. Hộp chung (outlet_id trống) ai cũng thấy.
create or replace function public._can_see_box(p_outlet uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_outlet is null or public.can_access_outlet(p_outlet)
      or exists (select 1 from outlets o where o.id = p_outlet and o.kitchen_id is not null and public.can_manage_outlet(o.kitchen_id))
$$;
revoke all on function public._can_see_box(uuid) from public, anon;
grant execute on function public._can_see_box(uuid) to authenticated;

-- Ai đặt hộp cho một chi nhánh: admin, chủ chi nhánh đó, chủ bếp cấp hàng cho chi nhánh đó
create or replace function public._can_edit_box(p_outlet uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_org_admin() or public.can_manage_outlet(p_outlet)
      or exists (select 1 from outlets o where o.id = p_outlet and o.kitchen_id is not null and public.can_manage_outlet(o.kitchen_id))
$$;
revoke all on function public._can_edit_box(uuid) from public, anon, authenticated;

drop policy if exists org_boxes_read on public.org_boxes;
create policy org_boxes_read on public.org_boxes for select to authenticated
  using (exists (select 1 from public.outlets o where o.org_id = org_boxes.org_id and public.can_access_outlet(o.id)) and public._can_see_box(outlet_id));

-- Thêm, sửa, bỏ hộp. p: outlet_id (cơ sở đang dùng), box_outlet (chi nhánh của hộp; trống là hộp chung như cũ), id, name, tare_g, retire
create or replace function public.fn_save_box(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_org uuid; v_id uuid := nullif(p->>'id', '')::uuid; v_new uuid; b org_boxes;
  v_box_outlet uuid := nullif(p->>'box_outlet', '')::uuid; v_where text;
  v_name text := btrim(coalesce(p->>'name', '')); v_tare numeric := nullif(replace(coalesce(p->>'tare_g', ''), ',', '.'), '')::numeric;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = v_outlet;
  if v_id is not null then
    select * into b from org_boxes where id = v_id and org_id = v_org and status = 'active';
    if b.id is null then raise exception 'Không thấy hộp này, có thể đã bỏ'; end if;
    v_box_outlet := b.outlet_id;
  end if;
  if v_box_outlet is not null then
    if not exists (select 1 from outlets where id = v_box_outlet and org_id = v_org) then raise exception 'Không thấy chi nhánh của hộp'; end if;
    if not public._can_edit_box(v_box_outlet) then raise exception 'Chỉ admin, chủ chi nhánh và chủ bếp chính sửa được hộp của chi nhánh này' using errcode = '42501'; end if;
  elsif not public._can_edit_org_settings(v_org) then raise exception 'Chỉ admin và chủ cơ sở sửa được danh sách hộp' using errcode = '42501';
  end if;
  v_where := coalesce(' (' || (select name from outlets where id = v_box_outlet) || ')', '');
  if v_id is not null then
    update org_boxes set status = 'retired' where id = v_id;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by)
    values (v_org, 'box', b.name || ' ' || b.tare_g || ' g' || v_where, case when coalesce((p->>'retire')::boolean, false) then null else v_name || ' ' || v_tare || ' g' || v_where end, auth.uid());
    if coalesce((p->>'retire')::boolean, false) then return jsonb_build_object('id', v_id, 'retired', true); end if;
  end if;
  if v_name = '' then raise exception 'Cần tên hộp, ví dụ Hộp vuông lớn'; end if;
  if v_tare is null or v_tare < 0 then raise exception 'Khối lượng hộp phải là số không âm'; end if;
  insert into org_boxes (org_id, outlet_id, name, tare_g, sort_order, created_by)
  values (v_org, v_box_outlet, left(v_name, 60), v_tare,
          coalesce(b.sort_order, (select coalesce(max(x.sort_order), 0) + 1 from org_boxes x where x.org_id = v_org and x.outlet_id is not distinct from v_box_outlet)), auth.uid())
  returning id into v_new;
  if v_id is null then insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, 'box', null, v_name || ' ' || v_tare || ' g' || v_where, auth.uid()); end if;
  return jsonb_build_object('id', v_new);
end $$;
revoke all on function public.fn_save_box(jsonb) from public, anon;
grant execute on function public.fn_save_box(jsonb) to authenticated;

-- Thiết lập trả hộp kèm chi nhánh, chỉ những hộp người đang xem được thấy
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$jsonb_build_object('id', b.id, 'name', b.name, 'tare_g', b.tare_g)$a$,
                          $a$jsonb_build_object('id', b.id, 'name', b.name, 'tare_g', b.tare_g, 'outlet_id', b.outlet_id)$a$);
  v_new := replace(v_new, $a$from org_boxes b where b.org_id = v_org and b.status = 'active'$a$,
                          $a$from org_boxes b where b.org_id = v_org and b.status = 'active' and public._can_see_box(b.outlet_id)$a$);
  if v_new = v_def or length(v_new) - length(v_def) <> length(', ''outlet_id'', b.outlet_id') + length(' and public._can_see_box(b.outlet_id)') then
    raise exception 'không vá được fn_org_settings';
  end if;
  execute v_new;
end $$;

-- Hộp Tùng gửi 10/12 08:56 (Phan Văn Hớn: inox, trắng trung, trắng nhỏ; Gò Dầu: bộ 5 hộp theo dung tích)
insert into public.org_boxes (org_id, outlet_id, name, tare_g, sort_order)
select o.org_id, o.id, v.name, v.tare, v.ord
  from public.outlets o
  join (values ('Phan Văn Hớn', 'Hộp inox', 140.2, 1), ('Phan Văn Hớn', 'Hộp trắng trung', 37.2, 2), ('Phan Văn Hớn', 'Hộp trắng nhỏ', 15.4, 3),
               ('Gò Dầu', 'Hộp 1290 ml', 79.1, 1), ('Gò Dầu', 'Hộp 780 ml', 61.9, 2), ('Gò Dầu', 'Hộp 490 ml', 38.1, 3),
               ('Gò Dầu', 'Hộp 280 ml', 27.2, 4), ('Gò Dầu', 'Hộp 150 ml', 16.7, 5)) v(outlet, name, tare, ord) on v.outlet = o.name
 where not exists (select 1 from public.org_boxes b where b.outlet_id = o.id and b.name = v.name and b.status = 'active');
