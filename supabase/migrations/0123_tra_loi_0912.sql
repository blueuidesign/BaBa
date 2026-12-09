-- 0123: các câu Tùng trả lời 09/12/2026 16:36 (docs/Cau_hoi_cho_Tung.md)
--  1. Báo chấm công trễ, sớm, ra muộn gửi cho bếp mà chi nhánh thuộc về (outlets.kitchen_id); chưa gắn bếp thì gửi chủ chi nhánh như cũ.
--  6. Tỷ lệ nấu từng loại hạt chỉ admin sửa.
--  7. Bấm Sao chép báo cáo cuối ngày thì bước Báo cáo cuối ngày tính là xong (bảng day_end_copies).
--  9. Đồ cấp đông để quá 30 ngày thì báo chủ bếp, hiện ở Cần xử lý (số ngày ở Thiết lập: frozen_alert_days).
-- 14. Mỗi cơ sở mỗi ngày chỉ một người chấm công.
-- 18. Lương theo giờ, tạm 30.000 đ/giờ, sửa ở Thiết lập (hourly_wage_vnd). App tính: giờ công × lương giờ − tiền trừ.
-- Các hàm cũ được vá bằng pg_get_functiondef + replace để không chép lại cả thân hàm; vá không được thì dừng migration.

alter table public.org_attendance_settings add column if not exists hourly_wage_vnd integer not null default 30000 check (hourly_wage_vnd >= 0);
alter table public.org_kitchen_settings add column if not exists frozen_alert_days integer not null default 30 check (frozen_alert_days between 1 and 365);

-- 7. Lần sao chép báo cáo cuối ngày (chỉ thêm)
create table if not exists public.day_end_copies (
  id uuid primary key default gen_random_uuid(),
  day_end_id uuid not null references public.day_ends(id),
  outlet_id uuid not null references public.outlets(id),
  business_date date not null,
  user_id uuid not null default auth.uid(),
  at timestamptz not null default now(),
  client_id uuid unique
);
create index if not exists day_end_copies_outlet_date on public.day_end_copies (outlet_id, business_date);
alter table public.day_end_copies enable row level security;
drop policy if exists day_end_copies_select on public.day_end_copies;
create policy day_end_copies_select on public.day_end_copies for select using (public.can_access_outlet(outlet_id));

create or replace function public.fn_mark_report_copied(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_de day_ends; v_client uuid := nullif(p->>'client_id', '')::uuid; v_id uuid;
begin
  select * into v_de from day_ends where id = (p->>'day_end_id')::uuid;
  if not found then raise exception 'Không tìm thấy báo cáo cuối ngày' using errcode = 'P0001'; end if;
  if auth.uid() is null or not public.can_access_outlet(v_de.outlet_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from day_end_copies where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  insert into day_end_copies (day_end_id, outlet_id, business_date, client_id)
  values (v_de.id, v_de.outlet_id, v_de.business_date, v_client) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;
revoke all on function public.fn_mark_report_copied(jsonb) from public, anon;
grant execute on function public.fn_mark_report_copied(jsonb) to authenticated;

-- 1. Báo chấm công gửi bếp của chi nhánh
create or replace function public.trg_attendance_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare s org_attendance_settings; v_t time; v_to uuid; v_pre text; v_link text;
begin
  s := public._att_settings(new.outlet_id);
  v_t := (new.at at time zone 'Asia/Ho_Chi_Minh')::time;
  -- Tùng 09/12 16:36: thông báo chấm vào trễ gửi bếp chính
  select o.kitchen_id, case when o.kitchen_id is not null then o.name || ': ' else '' end into v_to, v_pre from outlets o where o.id = new.outlet_id;
  v_to := coalesce(v_to, new.outlet_id);
  v_link := '/bang-cong?o=' || new.outlet_id;
  if new.kind = 'in' and v_t > s.late_cutoff then
    perform public._notify(v_to, 'attendance_pending', 'warn',
      v_pre || public._person_label(new.user_id) || ' chấm vào trễ ' || to_char(v_t, 'HH24:MI'),
      'Sau ' || to_char(s.late_cutoff, 'HH24:MI') || ' nên ngày này chưa tính công, chờ chủ duyệt ở Bảng công.' || coalesce(' "' || new.note || '"', ''),
      v_link, 'att-late-' || new.id, 'managers');
  elsif new.kind = 'in' and v_t > s.checkin_deadline then
    perform public._notify(v_to, 'attendance_late', 'warn',
      v_pre || public._person_label(new.user_id) || ' chấm vào trễ ' || to_char(v_t, 'HH24:MI'),
      'Hạn ' || to_char(s.checkin_deadline, 'HH24:MI') || '. Trừ ' || public._vnd(s.late_penalty_vnd) || '.' || coalesce(' "' || new.note || '"', ''),
      v_link, 'att-late-' || new.id, 'managers');
  elsif new.kind = 'in' and v_t < s.checkin_earliest then
    perform public._notify(v_to, 'attendance_pending', 'warn',
      v_pre || public._person_label(new.user_id) || ' chấm vào sớm ' || to_char(v_t, 'HH24:MI'),
      'Trước ' || to_char(s.checkin_earliest, 'HH24:MI') || ' nên ngày này chờ chủ duyệt mới tính công. Duyệt ở Bảng công.' || coalesce(' "' || new.note || '"', ''),
      v_link, 'att-early-' || new.id, 'managers');
  elsif new.kind = 'out' and v_t > s.checkout_deadline then
    perform public._notify(v_to, 'attendance_pending', 'warn',
      v_pre || public._person_label(new.user_id) || ' chấm ra muộn ' || to_char(v_t, 'HH24:MI'),
      'Sau ' || to_char(s.checkout_deadline, 'HH24:MI') || ' nên ngày này chờ chủ duyệt mới tính công. Duyệt ở Bảng công.' || coalesce(' "' || new.note || '"', ''),
      v_link, 'att-outlate-' || new.id, 'managers');
  end if;
  return new;
end $$;

do $mig$
declare d text; n text;
begin
  -- 14. Một người chấm công mỗi cơ sở mỗi ngày
  d := pg_get_functiondef('public.fn_check_attendance(jsonb)'::regprocedure);
  if position('chỉ một người chấm công' in d) = 0 then
    n := replace(d, $r$    if v_kind = 'in' then
      v_pending := public._att_pending_day(v_outlet);$r$, $r$    if v_kind = 'in' then
      -- Mỗi cơ sở mỗi ngày chỉ một người chấm công (Tùng 09/12 16:36)
      if exists (select 1 from attendance_events x where x.outlet_id = v_outlet and x.business_date = v_date and x.kind = 'in' and x.user_id <> auth.uid()) then
        raise exception 'Hôm nay % đã chấm công ở cơ sở này lúc %. Mỗi ngày chỉ một người chấm công.',
          (select public._person_label(x.user_id) from attendance_events x where x.outlet_id = v_outlet and x.business_date = v_date and x.kind = 'in' order by x.at limit 1),
          (select to_char(x.at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') from attendance_events x where x.outlet_id = v_outlet and x.business_date = v_date and x.kind = 'in' order by x.at limit 1)
          using errcode = 'P0001';
      end if;
      v_pending := public._att_pending_day(v_outlet);$r$);
    if n = d then raise exception 'không vá được fn_check_attendance'; end if;
    execute n;
  end if;

  -- 6, 9, 18. Thiết lập
  d := pg_get_functiondef('public.fn_set_org_setting(jsonb)'::regprocedure);
  if position('hourly_wage_vnd' in d) = 0 then
    n := replace(d, $r$  if v_key like 'cook_ratio:%' then
$r$, $r$  if v_key like 'cook_ratio:%' then
    -- Tỷ lệ nấu chỉ admin đặt (Tùng 09/12 16:36)
    if not public.is_org_admin() then raise exception 'Chỉ admin sửa được tỷ lệ nấu' using errcode = '42501'; end if;
$r$);
    n := replace(n, $r$    ('cash.keep_vnd', 'org_cash_settings', 'keep_vnd', 'int', 0, 10000000)$r$,
                    $r$    ('cash.keep_vnd', 'org_cash_settings', 'keep_vnd', 'int', 0, 10000000),
    ('attendance.hourly_wage_vnd', 'org_attendance_settings', 'hourly_wage_vnd', 'int', 0, 10000000),
    ('kitchen.frozen_alert_days', 'org_kitchen_settings', 'frozen_alert_days', 'int', 1, 365)$r$);
    if position('Chỉ admin sửa được tỷ lệ nấu' in n) = 0 or position('hourly_wage_vnd' in n) = 0 then raise exception 'không vá được fn_set_org_setting'; end if;
    execute n;
  end if;

  d := pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure);
  if position('hourly_wage_vnd' in d) = 0 then
    n := replace(d, $r$'late_penalty_vnd', a.late_penalty_vnd,$r$, $r$'late_penalty_vnd', a.late_penalty_vnd, 'hourly_wage_vnd', a.hourly_wage_vnd,$r$);
    n := replace(n, $r$'plan_days', k.plan_days)$r$, $r$'plan_days', k.plan_days, 'frozen_alert_days', k.frozen_alert_days)$r$);
    if position('hourly_wage_vnd' in n) = 0 or position('frozen_alert_days' in n) = 0 then raise exception 'không vá được fn_org_settings'; end if;
    execute n;
  end if;

  d := pg_get_functiondef('public.fn_attendance_settings(uuid)'::regprocedure);
  if position('hourly_wage_vnd' in d) = 0 then
    n := replace(d, $r$'late_penalty_vnd', s.late_penalty_vnd,$r$, $r$'late_penalty_vnd', s.late_penalty_vnd, 'hourly_wage_vnd', s.hourly_wage_vnd,$r$);
    if n = d then raise exception 'không vá được fn_attendance_settings'; end if;
    execute n;
  end if;

  -- 9. Cần xử lý: đồ cấp đông để quá số ngày
  d := pg_get_functiondef('public.fn_attention(date)'::regprocedure);
  if position('cấp đông quá' in d) = 0 then
    n := replace(d, $r$  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind,$r$, $r$    union all
    -- Đồ cấp đông để quá frozen_alert_days ngày (Tùng 09/12 16:36)
    select 'han', 2, m.id, m.name,
           m.name || ': ' || f.name || ' cấp đông quá ' || ks.frozen_alert_days || ' ngày',
           round(l.qty)::text || ' ' || f.unit || ' · cấp đông ' || to_char(l.lot_date, 'DD/MM') || ' (' || (v_date - l.lot_date) || ' ngày)',
           '/kho', (l.lot_date::timestamp at time zone 'Asia/Ho_Chi_Minh')
      from mine m join outlets o on o.id = m.id and o.model = 'KITCHEN'
      join org_kitchen_settings ks on ks.org_id = m.org_id
      join ingredients f on f.org_id = m.org_id and f.frozen_of is not null
      cross join lateral public._stock_lots(m.id, f.id) l
     where l.qty > 0 and l.lot_date <= v_date - ks.frozen_alert_days
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind,$r$);
    -- Dòng chấm vào trễ mở Bảng công của đúng chi nhánh (bếp xem được việc của chi nhánh mình)
    n := replace(n, $r$           '/bang-cong', e.at$r$, $r$           '/bang-cong?o=' || m.id, e.at$r$);
    if n = d or position('/bang-cong?o=' in n) = 0 then raise exception 'không vá được fn_attention'; end if;
    execute n;
  end if;

  -- 9. Báo chủ bếp mỗi lô cấp đông quá hạn một lần
  d := pg_get_functiondef('public.fn_job_ops_reminders(timestamp with time zone)'::regprocedure);
  if position('frozen-old-' in d) = 0 then
    n := replace(d, $r$  select count(*) - v_before into v_n from notifications;$r$, $r$  -- Đồ cấp đông để quá frozen_alert_days ngày: báo chủ bếp một lần cho mỗi lô (Tùng 09/12 16:36)
  perform public._notify(k.id, 'expiry', 'warn', f.name || ' cấp đông quá ' || ks.frozen_alert_days || ' ngày',
            round(l.qty)::text || ' ' || f.unit || ' cấp đông ' || to_char(l.lot_date, 'DD/MM') || '. Dùng hoặc hủy ở Kho bếp.', '/kho',
            'frozen-old-' || k.id || '-' || f.id || '-' || l.lot_date, 'managers')
    from outlets k join org_kitchen_settings ks on ks.org_id = k.org_id
    join ingredients f on f.org_id = k.org_id and f.frozen_of is not null
    cross join lateral public._stock_lots(k.id, f.id) l
   where k.model = 'KITCHEN' and k.status = 'active' and l.qty > 0
     and l.lot_date <= (p_now at time zone 'Asia/Ho_Chi_Minh')::date - ks.frozen_alert_days;
  select count(*) - v_before into v_n from notifications;$r$);
    if n = d then raise exception 'không vá được fn_job_ops_reminders'; end if;
    execute n;
  end if;
end $mig$;
