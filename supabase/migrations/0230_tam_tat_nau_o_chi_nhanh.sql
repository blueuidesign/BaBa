-- Tùng 28/12 09:57: tạm tắt lập kế hoạch nấu ở Gò Dầu, Phan Văn Hớn. Bếp chính 01 giữ nguyên.
-- Trước đây chi nhánh luôn theo cờ của bếp cấp hàng; nay tắt riêng được từng chi nhánh.
-- Bật lại: update outlets set cook_flow_off = false where name = '...'
alter table public.outlets add column if not exists cook_flow_off boolean not null default false;
comment on column public.outlets.cook_flow_off is 'Chi nhánh tạm không dùng Kế hoạch nấu, Chế biến kiểu mới dù bếp cấp hàng đã bật (0230)';

create or replace function public._flow_from(p_outlet uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select case when o.model = 'KITCHEN' then o.cook_flow_from
              when o.sells_cooked and not o.cook_flow_off then (select k.cook_flow_from from outlets k where k.id = o.kitchen_id) end
    from outlets o where o.id = p_outlet
$$;

update public.outlets set cook_flow_off = true where name in ('Gò Dầu', 'Phan Văn Hớn') and model <> 'KITCHEN';
