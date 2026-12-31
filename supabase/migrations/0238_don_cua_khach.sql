-- 0238: xem các đơn của từng khách từ báo cáo (Tùng 31/12/2026 21:07, duyệt 21:30; thiết kế KQ18–KQ21).
-- fn_customer trả thêm 'orders'. Quyền giữ nguyên như 0217: nhân viên chỉ thấy đơn ở chi nhánh mình.
-- 'recent' giữ lại cho máy chưa tải bản app mới. Chỉ đọc, không đổi dữ liệu.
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
    -- 0238: mọi đơn chưa hủy (kể cả đơn tặng), kèm từng món. dish = món sau khi gộp (0185), để cộng theo món như báo cáo
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'outlet_id', r.outlet_id, 'outlet', o.name, 'business_date', r.business_date, 'placed_at', r.placed_at,
                 'customer_name', r.customer_name, 'total_vnd', r.total_vnd, 'discount_vnd', r.discount_vnd, 'is_gift', r.is_gift, 'backdated', coalesce(r.backdated, false), 'lines', coalesce(l.lines, '[]'::jsonb))
                 order by r.business_date desc, r.placed_at desc)
          from orders r join outlets o on o.id = r.outlet_id
          left join lateral (select jsonb_agg(jsonb_build_object('qty', x.qty, 'container', x.container, 'name', p.name, 'dish', coalesce(k.name, p.name)) order by p.sort_order, p.name) as lines
                               from order_lines x join products p on p.id = x.product_id left join products k on k.id = p.merged_into where x.order_id = r.id) l on true
         where r.status = 'active' and r.outlet_id = any(v_ids) and r.customer_id = any(v_mem)), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(to_jsonb(q) order by q.placed_at desc) from (
        select r.id, r.outlet_id, o.name as outlet, r.business_date, r.placed_at, r.customer_name, r.total_vnd, r.is_gift,
               (select string_agg(l.qty || ' ' || case l.container when 'coc' then 'cốc' else 'chai' end || ' ' || p.name, ', ' order by p.sort_order) from order_lines l join products p on p.id = l.product_id where l.order_id = r.id) as items
          from orders r join outlets o on o.id = r.outlet_id
         where r.status = 'active' and r.outlet_id = any(v_ids) and r.customer_id = any(v_mem)
         order by r.placed_at desc limit 20) q), '[]'::jsonb));
end $$;
