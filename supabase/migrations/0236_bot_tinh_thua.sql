-- 0236 (30/12/2026, Tùng 14:49, 15:15): Trang chủ mở chậm vì database làm thừa. Không đổi ai được xem gì, không đổi số nào.
-- 1. Quyền đọc sổ kho, đơn, dòng đơn, thông báo: trước đây gọi hàm kiểm quyền cho TỪNG dòng (sổ kho hơn 8.000 dòng, càng bán càng nhiều).
--    Nay lấy danh sách cơ sở được xem một lần cho mỗi lượt đọc rồi so. Danh sách này đúng bằng can_access_outlet / can_manage_outlet.
-- 2. fn_stock_overview: "vật tư nào đã đếm thật" tính một lần cho cả cơ sở, thay vì tính lại từ đầu cho từng vật tư.

create or replace function public.my_access_outlets() returns setof uuid
language sql stable security definer set search_path = public as $$
  select o.id from outlets o where public.is_org_admin()
  union
  select m.outlet_id from memberships m where m.user_id = auth.uid() and m.status = 'active'
$$;
comment on function public.my_access_outlets() is '0236: mọi cơ sở người đang đăng nhập được xem, bằng đúng can_access_outlet. Dùng trong RLS: outlet_id in (select my_access_outlets()) để chỉ tính một lần mỗi lượt đọc.';

create or replace function public.my_manage_outlets() returns setof uuid
language sql stable security definer set search_path = public as $$
  select o.id from outlets o where public.is_org_admin()
  union
  select m.outlet_id from memberships m where m.user_id = auth.uid() and m.role = 'owner' and m.status = 'active'
$$;
comment on function public.my_manage_outlets() is '0236: mọi cơ sở người đang đăng nhập được quản lý, bằng đúng can_manage_outlet.';

revoke all on function public.my_access_outlets(), public.my_manage_outlets() from public, anon;
grant execute on function public.my_access_outlets(), public.my_manage_outlets() to authenticated;

alter policy movements_read on public.stock_movements using (outlet_id in (select public.my_access_outlets()));
alter policy orders_read on public.orders using (outlet_id in (select public.my_access_outlets()));
alter policy order_lines_read on public.order_lines
  using (exists (select 1 from public.orders o where o.id = order_id and o.outlet_id in (select public.my_access_outlets())));
alter policy notifications_read on public.notifications using (
  outlet_id in (select public.my_access_outlets()) and (
    audience = 'all'
    or outlet_id in (select public.my_manage_outlets())
    or (audience = 'user' and target_user = (select auth.uid()))));

-- Mọi mặt hàng của chuỗi đã được đếm thật ở một cơ sở: cùng nghĩa với _was_counted(p_outlet, mặt hàng), tính một lần cho tất cả
create or replace function public._counted_items(p_outlet uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  with dry as materialized (
    select i.id, coalesce(i.soaked_of, i.cooked_of, f.cooked_of, i.id) raw from ingredients i left join ingredients f on f.id = i.frozen_of),
  lc as (
    select distinct on (d.raw) d.raw, coalesce(c.kind = 'count' or c.guided, false) ok
      from stock_counts c join stock_count_lines l on l.stock_count_id = c.id join dry d on d.id = l.ingredient_id
     where c.outlet_id = p_outlet order by d.raw, c.business_date desc, c.counted_at desc),
  ok as (
    select raw from lc where ok
    union
    select w.raw_id from public._last_weighs(p_outlet, public.vn_today() + 1) w)
  select d.id from dry d where d.raw in (select raw from ok)
$$;
revoke all on function public._counted_items(uuid) from public, anon, authenticated;

do $do$
declare d text; a text := 'public._was_counted(p_outlet, i.id)';
begin
  select pg_get_functiondef('public.fn_stock_overview(uuid)'::regprocedure) into d;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'không vá được fn_stock_overview (0236)'; end if;
  execute replace(d, a, 'i.id in (select public._counted_items(p_outlet))');
end $do$;
