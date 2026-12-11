-- 0166 (Tùng 11/12/2026 15:45: "vẫn tính là 5 giờ nhé, còn khi xác nhận giờ công thì chủ xem lại thôi")
-- Tùng 15:45 (2): "nếu chấm vào trước giờ quy định hoặc chấm ra sau giờ quy định thì vẫn tính công, chỉ là báo cho chủ lúc duyệt bảng công"
-- Chấm vào trước checkin_earliest (05:45) hoặc chấm ra sau checkout_deadline (11:30): vẫn tính công như ngày đúng giờ (tới work_end, tức 5 giờ 06:00–11:00),
-- ngày đó vẫn ghi "chờ duyệt" để chủ xem lại khi xác nhận giờ công. Các trường hợp chờ duyệt khác (vào sau 07:00,
-- quên chấm ra) giữ như 0115: chưa duyệt thì 0 phút.
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_attendance(uuid, date, date)'::regprocedure) into v_def;
  v_new := replace(v_def, 'when i.id is null or pd.reason is not null then 0',
                          'when i.id is null or (pd.reason is not null and pd.reason not in (''out_late'', ''in_early'')) then 0');
  if v_new = v_def then raise exception 'không vá được fn_attendance (0166)'; end if;
  execute v_new;
end $$;
