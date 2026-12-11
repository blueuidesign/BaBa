-- 0167 · Quy trình ca 6–11h (Tùng 11/12/2026 15:14, 15:47; thiết kế HN01–HN02, QT01)
-- 1. Mốc ghi cuối ngày day_end_target (10:30): app vẫn cho ghi từ day_end_open (08:00); ghi trước mốc thì hiện ở Cần xử lý.
--    "Ghi cuối ngày thì từ 10:30 nhưng trên app vẫn cho làm từ 8:00, nếu sớm hơn 10:30 thì cảnh báo trong cần xử lý"
-- 2. Chấm ra trước giờ kết thúc ca (work_end 11:00): tính công tới giờ chấm ra, ngày đó chờ chủ duyệt (lý do out_early),
--    chủ chọn trừ late_penalty_vnd (30.000) hay không. "chấm công trước 11:00 thì trừ công, note vào bảng lương để chủ duyệt" (giả định 5, Tùng 15:47).
--    Vá trên định nghĩa đang chạy (sau 0166), không viết đè.

alter table org_attendance_settings add column if not exists day_end_target time not null default '10:30';

-- Tùng 15:14: chấm ra mở từ 08:00 (đã đặt ở Thiết lập 11/12 08:37), ghi cuối ngày cho làm từ 08:00
-- (đang là 08:35 do đặt ở Thiết lập 11/12 08:37; chỉ đổi đúng giá trị đó, nơi khác giữ nguyên)
update org_attendance_settings set day_end_open = '08:00' where day_end_open = '08:35';

do $$
declare v_def text; v_new text;
begin
  -- _att_settings: giá trị mặc định khi tổ chức chưa có dòng thiết lập
  select pg_get_functiondef('public._att_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, 's.day_end_open := ''10:40'';', 's.day_end_open := ''08:00''; s.day_end_target := ''10:30'';');
  if v_new = v_def then raise exception 'không vá được _att_settings (0167)'; end if;
  execute v_new;

  -- fn_attendance_settings: trả thêm day_end_target
  select pg_get_functiondef('public.fn_attendance_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, '''day_end_open'', to_char(s.day_end_open, ''HH24:MI''),', '''day_end_open'', to_char(s.day_end_open, ''HH24:MI''), ''day_end_target'', to_char(s.day_end_target, ''HH24:MI''),');
  if v_new = v_def then raise exception 'không vá được fn_attendance_settings (0167)'; end if;
  execute v_new;

  -- fn_org_settings, fn_set_org_setting: hiện và sửa ở Thiết lập
  select pg_get_functiondef(p.oid) into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_org_settings';
  v_new := replace(v_def, '''day_end_open'', to_char(a.day_end_open, ''HH24:MI''))', '''day_end_open'', to_char(a.day_end_open, ''HH24:MI''), ''day_end_target'', to_char(a.day_end_target, ''HH24:MI''))');
  if v_new = v_def then raise exception 'không vá được fn_org_settings (0167)'; end if;
  execute v_new;

  select pg_get_functiondef(p.oid) into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_set_org_setting';
  v_new := replace(v_def, '(''attendance.day_end_open'', ''org_attendance_settings'', ''day_end_open'', ''time'', null, null)',
                          '(''attendance.day_end_open'', ''org_attendance_settings'', ''day_end_open'', ''time'', null, null),
    (''attendance.day_end_target'', ''org_attendance_settings'', ''day_end_target'', ''time'', null, null)');
  if v_new = v_def then raise exception 'không vá được fn_set_org_setting (0167)'; end if;
  execute v_new;

  -- fn_attendance: chấm ra trước work_end thì chờ duyệt (out_early), công vẫn tính tới giờ chấm ra như 0166 với out_late, in_early
  select pg_get_functiondef('public.fn_attendance(uuid, date, date)'::regprocedure) into v_def;
  v_new := replace(v_def,
    'public.att_pending(ti.t, (o.at at time zone ''Asia/Ho_Chi_Minh'')::time, cl.closed, s.checkin_earliest, s.late_cutoff, s.checkout_deadline) as reason',
    'coalesce(public.att_pending(ti.t, (o.at at time zone ''Asia/Ho_Chi_Minh'')::time, cl.closed, s.checkin_earliest, s.late_cutoff, s.checkout_deadline),
                                    case when i.id is not null and o.id is not null and (o.at at time zone ''Asia/Ho_Chi_Minh'')::time < s.work_end then ''out_early'' end) as reason');
  v_new := replace(v_new, 'pd.reason not in (''out_late'', ''in_early'')', 'pd.reason not in (''out_late'', ''in_early'', ''out_early'')');
  if v_new = v_def or position('out_early'' end) as reason' in v_new) = 0 or position('''in_early'', ''out_early'')' in v_new) = 0 then
    raise exception 'không vá được fn_attendance (0167)';
  end if;
  execute v_new;

  -- fn_attention: ghi cuối ngày trước day_end_target (từ 12/12, ngày đầu áp dụng)
  select pg_get_functiondef('public.fn_attention(date)'::regprocedure) into v_def;
  v_new := replace(v_def, E'    select ''cong'', 1, m.id, m.name,',
E'    -- 0167: ghi cuối ngày sớm hơn mốc day_end_target (Tùng 11/12 15:14)
    select ''cong'', 2, m.id, m.name,
           m.name || '': ghi cuối ngày sớm '' || to_char(d.created_at at time zone ''Asia/Ho_Chi_Minh'', ''HH24:MI''),
           ''Nên ghi lúc '' || to_char(s.day_end_target, ''HH24:MI'') || '' · '' || public._person_label(d.created_by),
           ''/bao-cao-ngay?o='' || m.id || ''&d='' || d.business_date, d.created_at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = ''active''
      join org_attendance_settings s on s.org_id = m.org_id
     where v_date >= date ''2026-12-12''
       and (d.created_at at time zone ''Asia/Ho_Chi_Minh'')::date = d.business_date
       and (d.created_at at time zone ''Asia/Ho_Chi_Minh'')::time < s.day_end_target
    union all
    select ''cong'', 1, m.id, m.name,');
  if v_new = v_def then raise exception 'không vá được fn_attention (0167)'; end if;
  execute v_new;
end $$;
