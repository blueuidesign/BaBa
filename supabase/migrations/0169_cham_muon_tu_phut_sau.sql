-- 0169 · Chấm vào muộn tính theo giờ:phút (Tùng 12/12/2026 08:44: "Vậy đồng nhất lại nhé, 6h11 mới coi là muộn")
-- Sự cố 12/12 06:10: màn chấm công so giờ:phút (06:10 chưa quá 06:10, không hiện ô lý do) còn máy chủ so tới giây
-- (06:10:30 > 06:10:00, đòi lý do). Loan (Phan Văn Hớn) và Hà (Gò Dầu) bị từ chối 11 lần trong phút 06:10.
-- Từ nay: hạn chấm vào 06:10 nghĩa là chấm trong phút 06:10 (tới 06:10:59) vẫn đúng giờ, từ 06:11:00 mới là muộn.
-- Chỉ đổi phép so với checkin_deadline; các mốc khác (late_cutoff 07:00, checkout…) giữ nguyên.
-- Vá trên định nghĩa đang chạy, không viết đè.

-- Hết phút của một mốc giờ: 06:10 → 06:10:59.999999. "x > hết phút của hạn" nghĩa là x từ 06:11:00.
create or replace function public.att_minute_end(p_mark time) returns time
language sql immutable as $$
  select case when p_mark >= time '23:59' then time '23:59:59.999999'
              else date_trunc('minute', p_mark::interval)::time + interval '59.999999 seconds' end
$$;

do $$
declare v_def text; v_new text; r record; v_left int; v_done int := 0;
begin
  for r in select p.oid, p.oid::regprocedure::text sig, x.need
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             join (values ('fn_check_attendance', 3), ('fn_attendance', 3), ('trg_attendance_notify', 1),
                          ('fn_job_ops_reminders', 1), ('fn_attention', 1), ('fn_chain_overview', 1)) x(name, need)
               on x.name = p.proname
            where n.nspname = 'public'
  loop
    select pg_get_functiondef(r.oid) into v_def;
    v_new := regexp_replace(v_def, '>\s*(s|st)\.checkin_deadline\M', '> public.att_minute_end(\1.checkin_deadline)', 'g');
    -- đúng số chỗ đã đếm trên production 12/12, để biết chắc không sót hay vá nhầm
    v_left := (length(v_new) - length(replace(v_new, 'att_minute_end(', ''))) / length('att_minute_end(');
    if v_left <> r.need then
      raise exception 'không vá được % (0169): vá % chỗ, cần %', r.sig, v_left, r.need;
    end if;
    execute v_new;
    v_done := v_done + 1;
  end loop;
  if v_done <> 6 then raise exception 'không vá được (0169): chỉ thấy % trên 6 hàm', v_done; end if;
end $$;
