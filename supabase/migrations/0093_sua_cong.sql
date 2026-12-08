-- 0093 · Chủ sửa giờ công (thiết kế CC06)
-- Nguồn: thiết kế CC06 trong artifact "Kho BaBa – Thiết kế app bản 1.1" (Tùng 08/12/2026 duyệt làm):
--   chủ sửa được giờ công và phải ghi lý do; bản gốc vẫn nằm trong lịch sử.
-- Mỗi lần sửa là một dòng mới trong attendance_adjustments; lần sửa mới nhất có hiệu lực. Không sửa, không xóa dòng nào.
-- Chỉ sửa được ngày người đó đã chấm công vào. Nhân viên nhận thông báo khi công của mình bị sửa.

create table if not exists public.attendance_adjustments (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  outlet_id uuid not null references public.outlets(id),
  user_id uuid not null references public.profiles(id),
  business_date date not null,
  work_from time not null,
  work_to time not null,
  minutes integer not null check (minutes >= 0),
  reason text not null check (btrim(reason) <> ''),
  client_id uuid unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  check (work_to >= work_from)
);
create index if not exists attendance_adjustments_day on public.attendance_adjustments (outlet_id, business_date, user_id, seq desc);
alter table public.attendance_adjustments enable row level security;
create policy attendance_adjustments_read on public.attendance_adjustments for select to authenticated
  using (public.can_manage_outlet(outlet_id) or user_id = auth.uid());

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
  if not exists (select 1 from attendance_events where outlet_id = v_outlet and user_id = v_user and business_date = v_date and kind = 'in') then
    raise exception 'Ngày này người đó chưa chấm công vào nên chưa sửa công được';
  end if;
  v_min := (extract(epoch from (v_to - v_from)) / 60)::int;
  insert into attendance_adjustments (outlet_id, user_id, business_date, work_from, work_to, minutes, reason, client_id, created_by)
  values (v_outlet, v_user, v_date, v_from, v_to, v_min, v_reason, v_client, auth.uid()) returning id into v_id;
  if v_user <> auth.uid() then
    perform public._notify(v_outlet, 'info', 'info',
      'Chủ sửa giờ công ngày ' || to_char(v_date, 'DD/MM'),
      to_char(v_from, 'HH24:MI') || ' – ' || to_char(v_to, 'HH24:MI') || ' · ' || public._person_label(auth.uid()) || ': "' || v_reason || '"',
      '/bang-cong', 'att-adj-' || v_id, 'user', v_user);
  end if;
  return jsonb_build_object('id', v_id, 'minutes', v_min);
end $$;
revoke all on function public.fn_adjust_attendance(jsonb) from public, anon;
grant execute on function public.fn_adjust_attendance(jsonb) to authenticated;

-- Bảng công: thêm giờ công đã sửa. work_minutes là số có hiệu lực; orig_minutes là số app tự tính.
create or replace function public.fn_attendance(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings; v_all boolean; r jsonb;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  s := public._att_settings(p_outlet);
  v_all := public.can_manage_outlet(p_outlet);
  select coalesce(jsonb_agg(x order by (x->>'business_date') desc, x->>'name'), '[]'::jsonb) into r from (
    select jsonb_build_object(
      'user_id', i.user_id, 'name', coalesce(nullif(btrim(pr.full_name), ''), split_part(pr.email, '@', 1)), 'business_date', i.business_date,
      'in_id', i.id, 'in_at', i.at, 'in_time', to_char(ti.t, 'HH24:MI'), 'in_note', i.note, 'in_late', ti.t > s.checkin_deadline,
      'work_from', to_char(coalesce(aj.work_from, public.att_work_from(ti.t, s.checkin_deadline, s.work_start)), 'HH24:MI'),
      'work_minutes', coalesce(aj.minutes, og.m),
      'orig_minutes', og.m,
      'no_credit', aj.id is null and o.id is null and cl.closed,
      'adjusted', aj.id is not null,
      'adjustments', coalesce((select jsonb_agg(jsonb_build_object('work_from', to_char(h.work_from, 'HH24:MI'), 'work_to', to_char(h.work_to, 'HH24:MI'),
          'minutes', h.minutes, 'reason', h.reason, 'by', public._person_label(h.created_by), 'at', h.created_at) order by h.seq desc)
        from attendance_adjustments h where h.outlet_id = i.outlet_id and h.user_id = i.user_id and h.business_date = i.business_date), '[]'::jsonb),
      'out_id', o.id, 'out_at', o.at, 'out_time', to_char((o.at at time zone 'Asia/Ho_Chi_Minh')::time, 'HH24:MI'),
      'out_late', o.id is not null and (o.at at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_deadline,
      'out_missing', o.id is null and (i.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_deadline),
      'out_early', o.id is not null and (o.at at time zone 'Asia/Ho_Chi_Minh')::time < s.work_end,
      'day_end_at', de.created_at,
      'day_end_late', de.id is not null and ((de.created_at at time zone 'Asia/Ho_Chi_Minh')::date > i.business_date or (de.created_at at time zone 'Asia/Ho_Chi_Minh')::time > s.day_end_deadline),
      'day_end_missing', de.id is null and (i.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.day_end_deadline),
      'in_photos', coalesce((select jsonb_agg(ph.path order by ph.created_at) from attendance_photos ph where ph.event_id = i.id and ph.removed_at is null), '[]'::jsonb),
      'out_photos', coalesce((select jsonb_agg(ph.path order by ph.created_at) from attendance_photos ph where ph.event_id = o.id and ph.removed_at is null), '[]'::jsonb)) as x
    from attendance_events i
    cross join lateral (select (i.at at time zone 'Asia/Ho_Chi_Minh')::time as t) ti
    -- Hết hạn chấm công cuối cùng mà chưa chấm ra thì ngày đó không tính công
    cross join lateral (select (i.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_last) as closed) cl
    join profiles pr on pr.id = i.user_id
    left join attendance_events o on o.outlet_id = i.outlet_id and o.user_id = i.user_id and o.business_date = i.business_date and o.kind = 'out'
    left join day_ends de on de.outlet_id = i.outlet_id and de.business_date = i.business_date and de.status = 'active'
    cross join lateral (select case when o.id is null and cl.closed then 0
                                    else public.att_work_minutes(ti.t, (o.at at time zone 'Asia/Ho_Chi_Minh')::time, s.checkin_deadline, s.work_start, s.work_end) end as m) og
    left join lateral (select h.* from attendance_adjustments h where h.outlet_id = i.outlet_id and h.user_id = i.user_id and h.business_date = i.business_date
                       order by h.seq desc limit 1) aj on true
    where i.outlet_id = p_outlet and i.kind = 'in' and i.business_date between p_from and p_to
      and (v_all or i.user_id = auth.uid())) q;
  return r;
end $$;
