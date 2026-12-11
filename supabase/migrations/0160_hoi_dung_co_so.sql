-- 0160 (Tùng 11/12 11:11–11:42, thiết kế KC01–KC02, đề xuất docs/phan-tich/De_xuat_canh_bao_khac_co_so.md v0.4):
-- chủ (hoặc admin) mở chức năng ghi ở chi nhánh có nhân viên thì app hỏi "Bạn đang làm cho <cơ sở>?".
-- Database chỉ trả thông tin để hỏi; đếm số lần hỏi (tối đa 2 mỗi lượt vào cơ sở) làm ở máy. Không chặn ghi.

alter table public.org_attendance_settings add column if not exists warn_other_outlet boolean not null default true;
comment on column public.org_attendance_settings.warn_other_outlet is
  'Cờ tính năng 0160: hỏi chủ có đúng đang làm cho chi nhánh có nhân viên không, khi mở chức năng ghi';

-- Trả: ask (có hỏi không), staff (tên nhân viên đang hoạt động, trừ mình),
-- here_id/here_name/here_at (lần chấm vào hôm nay ở cơ sở khác mà chưa chấm ra, nếu có).
create or replace function public.fn_outlet_check(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_org uuid; v_on boolean; v_staff jsonb; v_is_staff boolean; r record;
begin
  if auth.uid() is null or not can_access_outlet(p_outlet) then
    return jsonb_build_object('ask', false);
  end if;
  select org_id into v_org from outlets where id = p_outlet;
  select coalesce(s.warn_other_outlet, true) into v_on from org_attendance_settings s where s.org_id = v_org;
  if not coalesce(v_on, true) then return jsonb_build_object('ask', false); end if;

  -- Người hỏi là nhân viên của chính cơ sở này thì không hỏi
  select exists (select 1 from memberships where user_id = auth.uid() and outlet_id = p_outlet
                  and status = 'active' and role = 'staff') into v_is_staff;
  if v_is_staff then return jsonb_build_object('ask', false); end if;

  select coalesce(jsonb_agg(coalesce(nullif(p.full_name, ''), split_part(p.email, '@', 1)) order by m.created_at), '[]'::jsonb)
    into v_staff
    from memberships m join profiles p on p.id = m.user_id
   where m.outlet_id = p_outlet and m.status = 'active' and m.role = 'staff' and m.user_id <> auth.uid();
  if jsonb_array_length(v_staff) = 0 then return jsonb_build_object('ask', false); end if;

  select e.outlet_id, o.name, e.at into r
    from attendance_events e join outlets o on o.id = e.outlet_id
   where e.user_id = auth.uid() and e.business_date = vn_today() and e.kind = 'in' and e.outlet_id <> p_outlet
     and not exists (select 1 from attendance_events x where x.user_id = e.user_id and x.outlet_id = e.outlet_id
                       and x.business_date = e.business_date and x.kind = 'out')
   order by e.at desc limit 1;

  return jsonb_build_object('ask', true, 'staff', v_staff,
    'here_id', r.outlet_id, 'here_name', r.name, 'here_at', r.at);
end $$;
revoke all on function public.fn_outlet_check(uuid) from public;
grant execute on function public.fn_outlet_check(uuid) to authenticated;
