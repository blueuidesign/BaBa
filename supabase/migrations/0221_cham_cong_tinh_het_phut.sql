-- 0221 · Ba mốc chấm công 07:00, 11:30, 15:00 tính hết phút đó (Tùng 25/12/2026 10:16), giống hạn 06:10 từ 0169.
-- Trước đây so cả giây: đồng hồ hiện 07:00 mà giây 30 đã bị tính là quá giờ. Mức trừ, giờ công, giờ trong Thiết lập giữ nguyên.
-- Vá bằng cách bọc att_minute_end() quanh mốc ở mọi chỗ so sánh. Vá không đủ chỗ thì dừng.
do $do$
declare r record; d text; n int;
begin
  for r in select * from (values
    ('fn_check_attendance', 'late_cutoff', 3), ('fn_check_attendance', 'checkout_deadline', 2), ('fn_check_attendance', 'checkout_last', 1),
    ('fn_attendance', 'late_cutoff', 5), ('fn_attendance', 'checkout_deadline', 5),
    ('trg_attendance_notify', 'late_cutoff', 1), ('trg_attendance_notify', 'checkout_deadline', 1),
    ('fn_job_ops_reminders', 'checkout_deadline', 1)) x(fn, col, want)
  loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.proname = r.fn and p.pronamespace = 'public'::regnamespace;
    -- chỉ mốc dùng để so (sau > hoặc <=) hoặc truyền vào hàm att_*, không đụng chỗ to_char để hiện giờ
    select count(*) into n from regexp_matches(d, '((?:<=|>)\s*|,\s*)s\.' || r.col || '(?!,\s*''HH24)\M', 'g');
    if n <> r.want then raise exception '% %: thấy % chỗ, cần %', r.fn, r.col, n, r.want; end if;
    execute regexp_replace(d, '((?:<=|>)\s*|,\s*)s\.' || r.col || '(?!,\s*''HH24)\M', '\1public.att_minute_end(s.' || r.col || ')', 'g');
  end loop;
end $do$;
