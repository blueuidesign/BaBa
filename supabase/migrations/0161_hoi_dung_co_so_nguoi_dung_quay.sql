-- 0161 (Tùng 11/12 12:16): "Gò Dầu thì Hà là chủ cơ sở nhưng chính là nhân viên, tôi là admin vào thì vẫn phải hỏi".
-- Chi nhánh "có người đứng quầy" khi có người khác (không phải mình) là nhân viên đang hoạt động,
-- HOẶC người khác đã chấm công ở chi nhánh đó trong 14 ngày gần đây (cách A, Tùng duyệt 11/12 11:04).
-- Nhờ vậy: Hà mở Gò Dầu không bị hỏi (chỉ Hà chấm công ở đó); Tùng (admin) mở Gò Dầu thì hỏi.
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

  select exists (select 1 from memberships where user_id = auth.uid() and outlet_id = p_outlet
                  and status = 'active' and role = 'staff') into v_is_staff;
  if v_is_staff then return jsonb_build_object('ask', false); end if;

  with people as (
    select m.user_id, m.created_at as since from memberships m
     where m.outlet_id = p_outlet and m.status = 'active' and m.role = 'staff' and m.user_id <> auth.uid()
    union all
    select e.user_id, min(e.at) from attendance_events e
     where e.outlet_id = p_outlet and e.kind = 'in' and e.business_date >= vn_today() - 13 and e.user_id <> auth.uid()
     group by e.user_id
  ), u as (select user_id, min(since) since from people group by user_id)
  select coalesce(jsonb_agg(coalesce(nullif(p.full_name, ''), split_part(p.email, '@', 1)) order by u.since), '[]'::jsonb)
    into v_staff from u join profiles p on p.id = u.user_id;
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
