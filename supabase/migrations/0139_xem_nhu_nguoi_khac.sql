-- 0139 (Tùng 10/12/2026 11:05): admin "chuyển sang tài khoản người khác" để xem họ thấy gì. Tùng chọn: chỉ xem, không ghi được gì;
-- chỉ riêng mr.tungvx@gmail.com dùng được (không mở cho admin khác). Nằm ở Tài khoản.
-- Cách làm: không đăng nhập bằng tài khoản người kia. App lấy cơ sở, vai trò, hồ sơ của người được chọn qua fn_view_as_context
-- rồi dựng giao diện theo đó; dữ liệu vẫn đọc bằng quyền admin của Tùng. Mọi lệnh ghi bị app chặn khi đang xem.
-- Mỗi lần mở xem ghi một dòng view_as_logs (ai xem ai, lúc nào).

create table if not exists public.view_as_admins (
  user_id uuid primary key references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.view_as_admins enable row level security;
insert into public.view_as_admins (user_id)
  select id from auth.users where lower(email) = 'mr.tungvx@gmail.com'
  on conflict do nothing;

create table if not exists public.view_as_logs (
  id uuid primary key default gen_random_uuid(),
  viewer_id uuid not null references auth.users(id),
  target_id uuid not null references auth.users(id),
  at timestamptz not null default now()
);
alter table public.view_as_logs enable row level security;

create or replace function public.fn_can_view_as() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from view_as_admins where user_id = auth.uid())
$$;

-- Danh sách người để chọn: mọi người còn hoạt động ở một cơ sở hoặc trong chuỗi, kèm cơ sở và vai trò
create or replace function public.fn_view_as_users() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not fn_can_view_as() then raise exception 'Chỉ tài khoản được Tùng cho phép mới xem như người khác được.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(u order by u->>'name') from (
      select jsonb_build_object('id', p.id, 'email', p.email, 'name', coalesce(nullif(p.full_name, ''), p.email),
        'admin', exists (select 1 from org_memberships om where om.user_id = p.id and om.status = 'active' and om.role = 'admin'),
        'outlets', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'role', m.role) order by o.name)
           from memberships m join outlets o on o.id = m.outlet_id where m.user_id = p.id and m.status = 'active'), '[]'::jsonb)) u
        from profiles p
       where p.id <> auth.uid()
         and (exists (select 1 from memberships m where m.user_id = p.id and m.status = 'active')
              or exists (select 1 from org_memberships om where om.user_id = p.id and om.status = 'active'))
    ) x), '[]'::jsonb);
end $$;

-- Hồ sơ, quyền admin và cơ sở của người được chọn; ghi nhật ký
create or replace function public.fn_view_as_context(p_user uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare r jsonb;
begin
  if not fn_can_view_as() then raise exception 'Chỉ tài khoản được Tùng cho phép mới xem như người khác được.' using errcode = '42501'; end if;
  select jsonb_build_object('profile', jsonb_build_object('id', p.id, 'email', p.email, 'full_name', p.full_name),
    'admin', exists (select 1 from org_memberships om where om.user_id = p.id and om.status = 'active' and om.role = 'admin'),
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', m.outlet_id, 'role', m.role)) from memberships m where m.user_id = p.id and m.status = 'active'), '[]'::jsonb))
    into r from profiles p where p.id = p_user;
  if r is null then raise exception 'Không tìm thấy người này.'; end if;
  insert into view_as_logs (viewer_id, target_id) values (auth.uid(), p_user);
  return r;
end $$;

revoke all on function public.fn_view_as_users() from public, anon;
revoke all on function public.fn_view_as_context(uuid) from public, anon;
grant execute on function public.fn_can_view_as(), public.fn_view_as_users(), public.fn_view_as_context(uuid) to authenticated;
