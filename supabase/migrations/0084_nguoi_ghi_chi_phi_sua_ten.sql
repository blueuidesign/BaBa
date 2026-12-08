-- 0084 (08/12/2026, Tùng): Chi phí hiện tên người ghi, lọc theo người ghi; admin sửa tên người dùng.
-- Chạy ở: migration production (chờ Tùng duyệt). Không đổi bảng, chỉ thêm 2 hàm.

-- Tên của mọi người đã ghi khoản chi ở một cơ sở (gồm cả admin không có membership,
-- vì RLS profiles không cho nhân viên đọc hồ sơ admin). Ai vào được cơ sở thì xem được.
create or replace function public.fn_expense_people(p_outlet uuid)
returns table (user_id uuid, name text)
language plpgsql stable security definer set search_path to 'public' as $fn$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then
    raise exception 'Bạn không có quyền xem cơ sở này' using errcode = '42501';
  end if;
  return query
  select pr.id, coalesce(nullif(btrim(pr.full_name), ''), split_part(pr.email, '@', 1))
    from profiles pr
   where pr.id in (select distinct e.created_by from expenses e where e.outlet_id = p_outlet and e.created_by is not null)
   order by 2;
end $fn$;
revoke all on function public.fn_expense_people(uuid) from public, anon;
grant execute on function public.fn_expense_people(uuid) to authenticated;

-- Admin đổi tên hiển thị của một người dùng. Email đăng nhập không đổi.
create or replace function public.fn_set_profile_name(p_user uuid, p_name text)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare v_name text := btrim(coalesce(p_name, ''));
begin
  if auth.uid() is null or not public.is_org_admin() then
    raise exception 'Chỉ admin đổi được tên người dùng' using errcode = '42501';
  end if;
  if v_name = '' then raise exception 'Nhập tên hiển thị' using errcode = 'P0001'; end if;
  if char_length(v_name) > 60 then raise exception 'Tên dài quá 60 ký tự' using errcode = 'P0001'; end if;
  update profiles set full_name = v_name where id = p_user;
  if not found then raise exception 'Không tìm thấy người dùng này' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', p_user, 'full_name', v_name);
end $fn$;
revoke all on function public.fn_set_profile_name(uuid, text) from public, anon;
grant execute on function public.fn_set_profile_name(uuid, text) to authenticated;
