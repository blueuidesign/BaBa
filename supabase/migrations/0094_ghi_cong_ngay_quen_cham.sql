-- 0094 · Chủ ghi công cho ngày nhân viên quên chấm vào hẳn
-- Nguồn: Tùng 08/12/2026 17:31 (docs/Thong_tin_cung_cap.md): "Chủ có thể ghi".
-- fn_adjust_attendance bỏ điều kiện phải có chấm vào; người được ghi phải đang ở cơ sở. Vẫn bắt buộc lý do, vẫn chỉ thêm dòng.
-- fn_attendance trả thêm các ngày chỉ có dòng chủ ghi (manual = true, không có giờ vào, giờ ra, ảnh).

create or replace function public.fn_adjust_attendance(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid; v_user uuid := (p->>'user_id')::uuid; v_date date := (p->>'business_date')::date;
  v_from time := (p->>'work_from')::time; v_to time := (p->>'work_to')::time; v_reason text := btrim(coalesce(p->>'reason', ''));
  v_client uuid := nullif(p->>'client_id', '')::uuid; v_id uuid; v_min int;
begin
  if auth.uid() is null or not public.can_manage_outlet(v_outlet) then raise exception 'Chỉ chủ cơ sở sửa được giờ công' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from attendance_adjustments where client_id = v_client;
    if v_id is not null then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_from is null or v_to is null then raise exception 'Cần nhập giờ bắt đầu và giờ kết thúc'; end if;
  if v_to < v_from then raise exception 'Giờ kết thúc phải sau giờ bắt đầu'; end if;
  if v_reason = '' then raise exception 'Cần ghi lý do sửa công'; end if;
  if v_date > public.vn_today() then raise exception 'Chưa tới ngày này'; end if;
  -- Ngày quên chấm vào hẳn: chủ vẫn ghi công được (Tùng 08/12/2026 17:31). Người được ghi phải đang ở cơ sở này.
  if not exists (select 1 from attendance_events where outlet_id = v_outlet and user_id = v_user and business_date = v_date and kind = 'in')
     and not exists (select 1 from memberships where outlet_id = v_outlet and user_id = v_user and status = 'active') then
    raise exception 'Người này không ở cơ sở này nên chưa ghi công được';
  end if;
  v_min := (extract(epoch from (v_to - v_from)) / 60)::int;
  insert into attendance_adjustments (outlet_id, user_id, business_date, work_from, work_to, minutes, reason, client_id, created_by)
  values (v_outlet, v_user, v_date, v_from, v_to, v_min, v_reason, v_client, auth.uid()) returning id into v_id;
  if v_user <> auth.uid() then
    perform public._notify(v_outlet, 'info', 'info',
      'Chủ ghi giờ công ngày ' || to_char(v_date, 'DD/MM'),
      to_char(v_from, 'HH24:MI') || ' – ' || to_char(v_to, 'HH24:MI') || ' · ' || public._person_label(auth.uid()) || ': "' || v_reason || '"',
      '/bang-cong', 'att-adj-' || v_id, 'user', v_user);
  end if;
  return jsonb_build_object('id', v_id, 'minutes', v_min);
end $$;

create or replace function public.fn_attendance(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings; v_all boolean; r jsonb;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  s := public._att_settings(p_outlet);
  v_all := public.can_manage_outlet(p_outlet);
  select coalesce(jsonb_agg(x order by (x->>'business_date') desc, x->>'name'), '[]'::jsonb) into r from (
    select jsonb_build_object(
      'user_id', d.user_id, 'name', coalesce(nullif(btrim(pr.full_name), ''), split_part(pr.email, '@', 1)), 'business_date', d.business_date, 'manual', i.id is null,
      'in_id', i.id, 'in_at', i.at, 'in_time', to_char(ti.t, 'HH24:MI'), 'in_note', i.note, 'in_late', coalesce(ti.t > s.checkin_deadline, false),
      'work_from', to_char(coalesce(aj.work_from, public.att_work_from(ti.t, s.checkin_deadline, s.work_start)), 'HH24:MI'),
      'work_minutes', coalesce(aj.minutes, og.m),
      'orig_minutes', og.m,
      'no_credit', aj.id is null and o.id is null and cl.closed,
      'adjusted', aj.id is not null,
      'adjustments', coalesce((select jsonb_agg(jsonb_build_object('work_from', to_char(h.work_from, 'HH24:MI'), 'work_to', to_char(h.work_to, 'HH24:MI'),
          'minutes', h.minutes, 'reason', h.reason, 'by', public._person_label(h.created_by), 'at', h.created_at) order by h.seq desc)
        from attendance_adjustments h where h.outlet_id = p_outlet and h.user_id = d.user_id and h.business_date = d.business_date), '[]'::jsonb),
      'out_id', o.id, 'out_at', o.at, 'out_time', to_char((o.at at time zone 'Asia/Ho_Chi_Minh')::time, 'HH24:MI'),
      'out_late', o.id is not null and (o.at at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_deadline,
      'out_missing', i.id is not null and o.id is null and (i.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_deadline),
      'out_early', o.id is not null and (o.at at time zone 'Asia/Ho_Chi_Minh')::time < s.work_end,
      'day_end_at', de.created_at,
      'day_end_late', de.id is not null and ((de.created_at at time zone 'Asia/Ho_Chi_Minh')::date > d.business_date or (de.created_at at time zone 'Asia/Ho_Chi_Minh')::time > s.day_end_deadline),
      'day_end_missing', de.id is null and (d.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.day_end_deadline),
      'in_photos', coalesce((select jsonb_agg(ph.path order by ph.created_at) from attendance_photos ph where ph.event_id = i.id and ph.removed_at is null), '[]'::jsonb),
      'out_photos', coalesce((select jsonb_agg(ph.path order by ph.created_at) from attendance_photos ph where ph.event_id = o.id and ph.removed_at is null), '[]'::jsonb)) as x
    from (select a.user_id, a.business_date from attendance_events a where a.outlet_id = p_outlet and a.kind = 'in' and a.business_date between p_from and p_to
          union
          select h.user_id, h.business_date from attendance_adjustments h where h.outlet_id = p_outlet and h.business_date between p_from and p_to) d
    left join attendance_events i on i.outlet_id = p_outlet and i.user_id = d.user_id and i.business_date = d.business_date and i.kind = 'in'
    cross join lateral (select (i.at at time zone 'Asia/Ho_Chi_Minh')::time as t) ti
    -- Hết hạn chấm công cuối cùng mà chưa chấm ra thì ngày đó không tính công
    cross join lateral (select (d.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_last) as closed) cl
    join profiles pr on pr.id = d.user_id
    left join attendance_events o on o.outlet_id = p_outlet and o.user_id = d.user_id and o.business_date = d.business_date and o.kind = 'out'
    left join day_ends de on de.outlet_id = p_outlet and de.business_date = d.business_date and de.status = 'active'
    cross join lateral (select case when i.id is null or (o.id is null and cl.closed) then 0
                                    else public.att_work_minutes(ti.t, (o.at at time zone 'Asia/Ho_Chi_Minh')::time, s.checkin_deadline, s.work_start, s.work_end) end as m) og
    left join lateral (select h.* from attendance_adjustments h where h.outlet_id = p_outlet and h.user_id = d.user_id and h.business_date = d.business_date
                       order by h.seq desc limit 1) aj on true
    where (v_all or d.user_id = auth.uid())) q;
  return r;
end $$;
