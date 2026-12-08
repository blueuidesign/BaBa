-- 0092 · Thông báo giữa chủ và nhân viên (thiết kế BK16, BK18, CN17)
-- Nguồn: Tùng 08/12/2026 15:30, 15:56, 16:16, 16:25 (docs/Thong_tin_cung_cap.md):
--   · tập trung vận hành chủ và nhân viên; chưa nhắc nhập hàng;
--   · 14:00 nhắc nhân viên chưa ghi cuối ngày, 15:00 báo thêm cho chủ;
--   · ngày không ai chấm công đầu ngày là ngày nghỉ bán: chỉ báo chưa chấm công, không báo chưa ghi cuối ngày;
--   · chưa cần nhắc chủ khi chưa bấm nhận tiền.
-- Mỗi thông báo là một dòng trong notifications; trigger notifications_push (0015) tự gửi thông báo đẩy.
-- Thêm người nhận: 'all' mọi người ở cơ sở, 'managers' chỉ chủ cơ sở, 'user' một người (chủ cơ sở cũng xem được).

alter table public.notifications add column if not exists audience text not null default 'all' check (audience in ('all', 'managers', 'user'));
alter table public.notifications add column if not exists target_user uuid references public.profiles(id);
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in
  ('reorder', 'expiry', 'day_close_missing', 'count_diff', 'invite', 'info',
   'attendance_missing', 'attendance_late', 'checkout_missing', 'day_end_missing', 'day_end_posted', 'day_end_edit', 'cash_handover', 'cash_open'));

drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated using (
  public.can_access_outlet(outlet_id) and (
    audience = 'all'
    or public.can_manage_outlet(outlet_id)
    or (audience = 'user' and target_user = auth.uid())));

create or replace function public._notify(p_outlet uuid, p_kind text, p_severity text, p_title text, p_body text, p_link text, p_dedupe text,
                                          p_audience text default 'all', p_user uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (outlet_id, kind, severity, title, body, link, dedupe_key, audience, target_user)
  values (p_outlet, p_kind, p_severity, p_title, p_body, p_link, p_dedupe, p_audience, p_user)
  on conflict (dedupe_key) do nothing;
end $$;
revoke all on function public._notify(uuid, text, text, text, text, text, text, text, uuid) from public, anon, authenticated;

create or replace function public._person_label(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(nullif(btrim(full_name), ''), split_part(email, '@', 1)) from profiles where id = p_user), 'Nhân viên')
$$;
revoke all on function public._person_label(uuid) from public, anon, authenticated;

create or replace function public._vnd(p integer) returns text
language sql immutable as $$ select replace(to_char(coalesce(p, 0), 'FM999G999G999G990'), ',', '.') $$;

-- Chấm vào trễ: báo chủ ngay
create or replace function public.trg_attendance_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare s org_attendance_settings; v_t time;
begin
  if new.kind <> 'in' then return new; end if;
  s := public._att_settings(new.outlet_id);
  v_t := (new.at at time zone 'Asia/Ho_Chi_Minh')::time;
  if v_t > s.checkin_deadline then
    perform public._notify(new.outlet_id, 'attendance_late', 'warn',
      public._person_label(new.user_id) || ' chấm vào trễ ' || to_char(v_t, 'HH24:MI'),
      'Hạn ' || to_char(s.checkin_deadline, 'HH24:MI') || '. Công tính từ giờ chấm.' || coalesce(' "' || new.note || '"', ''),
      '/bang-cong', 'att-late-' || new.id, 'managers');
  end if;
  return new;
end $$;
create trigger attendance_notify after insert on public.attendance_events for each row execute function public.trg_attendance_notify();

-- Đã ghi cuối ngày: báo chủ kèm doanh thu và tình trạng két
create or replace function public.trg_day_end_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_diff int; v_again boolean;
begin
  v_again := exists (select 1 from day_ends where outlet_id = new.outlet_id and business_date = new.business_date and id <> new.id);
  v_diff := case when new.cash_counted_vnd is null then null else new.cash_counted_vnd - coalesce(new.cash_open_vnd, 0) - coalesce(new.expected_cash_vnd, 0) end;
  perform public._notify(new.outlet_id, 'day_end_posted', case when coalesce(v_diff, 0) <> 0 then 'warn' else 'ok' end,
    case when v_again then 'Đã ghi lại cuối ngày ' else 'Đã ghi cuối ngày ' end || to_char(new.business_date, 'DD/MM'),
    public._person_label(new.created_by) || ' · doanh thu ' || public._vnd(coalesce(new.expected_cash_vnd, 0) + coalesce(new.expected_transfer_vnd, 0)) || ' · két ' ||
      case when v_diff is null then 'chưa đếm' when v_diff = 0 then 'khớp' when v_diff < 0 then 'thiếu ' || public._vnd(-v_diff) else 'thừa ' || public._vnd(v_diff) end,
    '/bao-cao-ngay', 'day-end-' || new.id, 'managers');
  return new;
end $$;
create trigger day_end_notify after insert on public.day_ends for each row execute function public.trg_day_end_notify();

-- Nhân viên báo giao tiền: báo chủ
create or replace function public.trg_cash_handover_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.declared_vnd > 0 and not new.self_received then
    perform public._notify(new.outlet_id, 'cash_handover', 'info',
      public._person_label(new.created_by) || ' báo giao ' || public._vnd(new.declared_vnd) || ' tiền mặt',
      'Ngày ' || to_char(new.business_date, 'DD/MM') || ' · để lại ' || public._vnd(new.keep_vnd) || ' trong két · bấm để nhận',
      '/tien-mat', 'cash-' || new.id, 'managers');
  end if;
  return new;
end $$;
create trigger cash_handover_notify after insert on public.cash_handovers for each row execute function public.trg_cash_handover_notify();

-- Chủ nhận tiền, ghi thiếu, đổi thành chưa nhận: báo người đã giao
create or replace function public.trg_cash_event_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare h cash_handovers; v_who text;
begin
  select * into h from cash_handovers where id = new.handover_id;
  if h.self_received and new.kind = 'received' and not exists (select 1 from cash_handover_events where handover_id = h.id and id <> new.id) then return new; end if;
  if new.kind = 'cancelled' then return new; end if;
  v_who := public._person_label(new.created_by);
  perform public._notify(h.outlet_id, 'cash_handover', case when new.kind = 'received' then 'ok' else 'warn' end,
    case new.kind when 'received' then v_who || ' đã nhận đủ ' || public._vnd(new.received_vnd)
                  when 'short' then v_who || ' nhận ' || public._vnd(new.received_vnd) || ', thiếu ' || public._vnd(h.declared_vnd - new.received_vnd)
                  when 'over' then v_who || ' nhận ' || public._vnd(new.received_vnd) || ', thừa ' || public._vnd(new.received_vnd - h.declared_vnd)
                  else v_who || ' đổi thành chưa nhận ' || public._vnd(h.declared_vnd) end,
    'Tiền giao ngày ' || to_char(h.business_date, 'DD/MM') || coalesce(' · "' || new.note || '"', ''),
    '/tien-mat', 'cash-ev-' || new.id, 'user', h.created_by);
  return new;
end $$;
create trigger cash_event_notify after insert on public.cash_handover_events for each row execute function public.trg_cash_event_notify();

-- Két đầu ngày khác số để lại: báo chủ
create or replace function public.trg_cash_open_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.expected_vnd is not null and new.amount_vnd <> new.expected_vnd then
    perform public._notify(new.outlet_id, 'cash_open', 'warn',
      'Két đầu ngày ' || case when new.amount_vnd < new.expected_vnd then 'thiếu ' || public._vnd(new.expected_vnd - new.amount_vnd) else 'thừa ' || public._vnd(new.amount_vnd - new.expected_vnd) end,
      public._person_label(new.created_by) || ' đếm được ' || public._vnd(new.amount_vnd) || ', hôm trước để lại ' || public._vnd(new.expected_vnd) || coalesce(' · "' || new.note || '"', ''),
      '/tien-mat', 'cash-open-' || new.id, 'managers');
  end if;
  return new;
end $$;
create trigger cash_open_notify after insert on public.cash_opens for each row execute function public.trg_cash_open_notify();

-- Chủ cho ghi lại cuối ngày: báo mọi người ở cơ sở
create or replace function public.trg_edit_grant_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._notify(new.outlet_id, 'day_end_edit', 'info',
    'Chủ cho ghi lại cuối ngày ' || to_char(new.business_date, 'DD/MM'),
    public._person_label(new.granted_by) || coalesce(': "' || new.reason || '"', '') || ' · mở Ghi cuối ngày, bấm Sửa, đi lại đủ các bước',
    '/cuoi-ngay' || case when new.business_date = public.vn_today() then '' else '?ngay=' || new.business_date::text end, 'edit-grant-' || new.id, 'all');
  return new;
end $$;
create trigger edit_grant_notify after insert on public.day_end_edit_grants for each row execute function public.trg_edit_grant_notify();

-- Nhắc theo giờ, chạy 10 phút một lần. Mỗi việc mỗi ngày chỉ báo một lần (dedupe_key).
-- Chỉ xét chi nhánh đang dùng chấm công: có người chấm công trong 14 ngày gần đây. Bếp không chấm công nên không xét.
create or replace function public.fn_job_ops_reminders(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_date date := (p_now at time zone 'Asia/Ho_Chi_Minh')::date;
  v_t time := (p_now at time zone 'Asia/Ho_Chi_Minh')::time;
  o record; s org_attendance_settings; u record; v_n int := 0; v_before int;
begin
  select count(*) into v_before from notifications;
  for o in select ot.id from outlets ot where ot.model <> 'KITCHEN'
             and exists (select 1 from attendance_events a where a.outlet_id = ot.id and a.business_date >= v_date - 14) loop
    s := public._att_settings(o.id);
    if exists (select 1 from attendance_events where outlet_id = o.id and business_date = v_date and kind = 'in') then
      -- Có người chấm công hôm nay: nhắc chấm ra, nhắc ghi cuối ngày
      if v_t > s.checkout_deadline then
        for u in select i.user_id from attendance_events i where i.outlet_id = o.id and i.business_date = v_date and i.kind = 'in'
                   and not exists (select 1 from attendance_events x where x.outlet_id = o.id and x.user_id = i.user_id and x.business_date = v_date and x.kind = 'out') loop
          perform public._notify(o.id, 'checkout_missing', 'warn', 'Chưa chấm công cuối ngày',
            'Đã quá ' || to_char(s.checkout_deadline, 'HH24:MI') || '. Quá ' || to_char(s.checkout_last, 'HH24:MI') || ' chưa chấm ra thì hôm nay không tính công.',
            '/cham-ra', 'out-missing-' || o.id || '-' || u.user_id || '-' || v_date, 'user', u.user_id);
        end loop;
      end if;
      if not exists (select 1 from day_ends where outlet_id = o.id and business_date = v_date and status = 'active') then
        if v_t > s.day_end_deadline then
          for u in select i.user_id from attendance_events i where i.outlet_id = o.id and i.business_date = v_date and i.kind = 'in' loop
            perform public._notify(o.id, 'day_end_missing', 'warn', 'Chưa ghi cuối ngày ' || to_char(v_date, 'DD/MM'),
              'Đã quá ' || to_char(s.day_end_deadline, 'HH24:MI') || '. Chưa ghi thì ngày mai chưa chấm công được.',
              '/cuoi-ngay', 'end-missing-' || o.id || '-' || u.user_id || '-' || v_date, 'user', u.user_id);
          end loop;
        end if;
        if v_t > s.owner_alert_time then
          perform public._notify(o.id, 'day_end_missing', 'danger', 'Chưa ghi cuối ngày ' || to_char(v_date, 'DD/MM'),
            'Đã quá ' || to_char(s.owner_alert_time, 'HH24:MI') || ' · app đã nhắc nhân viên lúc ' || to_char(s.day_end_deadline, 'HH24:MI'),
            '/bao-cao-ngay', 'end-missing-owner-' || o.id || '-' || v_date, 'managers');
        end if;
      end if;
    elsif v_t > s.checkin_deadline then
      -- Không ai chấm công: chỉ báo chưa chấm công (ngày nghỉ bán thì không có nhắc nào sau đó)
      perform public._notify(o.id, 'attendance_missing', 'warn', 'Chưa ai chấm công đầu ngày ' || to_char(v_date, 'DD/MM'),
        'Đã quá ' || to_char(s.checkin_deadline, 'HH24:MI') || '. Hôm nay nghỉ bán thì bỏ qua.', '/dau-ngay', 'att-missing-' || o.id || '-' || v_date, 'all');
    end if;
  end loop;
  select count(*) - v_before into v_n from notifications;
  return v_n;
end $$;
revoke all on function public.fn_job_ops_reminders(timestamptz) from public, anon, authenticated;

select cron.schedule('baba-ops-reminders', '*/10 * * * *', $$ select public.fn_job_ops_reminders() $$);
