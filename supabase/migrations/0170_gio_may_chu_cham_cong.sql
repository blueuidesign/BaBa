-- 0170 · Màn chấm công dùng giờ máy chủ (Tùng 12/12/2026 14:21 chọn "Sửa cả hai" sau sự cố 06:10)
-- fn_attendance_settings trả thêm server_ms (mốc giờ máy chủ, mili giây từ 1970) để app tính độ lệch với đồng hồ điện thoại
-- và hiện giờ, hạn, ô lý do theo giờ máy chủ. server_now (HH:MM) giữ nguyên nghĩa cũ.
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_attendance_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, '''server_now'', to_char(now() at time zone ''Asia/Ho_Chi_Minh'', ''HH24:MI'')',
    '''server_now'', to_char(now() at time zone ''Asia/Ho_Chi_Minh'', ''HH24:MI''), ''server_ms'', floor(extract(epoch from clock_timestamp()) * 1000)::bigint');
  if v_new = v_def then raise exception 'không vá được fn_attendance_settings (0170)'; end if;
  execute v_new;
end $$;
