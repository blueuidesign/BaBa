-- 0210 · Kiểm tiền là bước đầu của Ghi cuối ngày (việc 26, Tùng 24/12/2026 09:43, 09:58, 10:07)
-- Vì sao: đếm tiền trước rồi mới ghi chai, cân nguyên liệu, nên từ lúc đếm tới lúc lưu có thể có người ghi thêm vào két
--   ở máy khác (đơn tiền mặt, khoản chi, giao tiền). Lưu số đếm cũ với số lẽ ra mới thì báo cáo thiếu, thừa sai.
-- Cách làm: app gửi số lẽ ra trong hộp đã thấy lúc đếm (cash_expected_seen). Khác số hiện tại thì không lưu, hint = RECOUNT
--   để app bắt đếm lại tiền. App cũ không gửi thì chạy như trước. Không đổi cột, không đổi dữ liệu.
-- Kiểm thử: tests/db/t_100_kiem_tien_len_dau.sql

-- Lẽ ra trong hộp ngay lúc này: két đầu ca + chủ giao trong ca − giao chủ trong ca − chi từ két + bán tiền mặt
create or replace function public._cash_expected(p_outlet uuid, p_date date) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select amount_vnd from cash_opens where outlet_id = p_outlet and business_date = p_date order by created_at desc limit 1), 0)
       + public._cash_given(p_outlet, p_date, true) - public._cash_taken(p_outlet, p_date) - public._shift_expense(p_outlet, p_date)
       + coalesce((select sum(total_vnd) from orders where outlet_id = p_outlet and business_date = p_date and status = 'active' and not is_gift and payment_method = 'cash'), 0)::int
$$;
revoke all on function public._cash_expected(uuid, date) from public, anon, authenticated;

create or replace function public.fn_cash_expected(p_outlet uuid, p_date date) returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền xem cơ sở này.' using errcode = '42501'; end if;
  return public._cash_expected(p_outlet, p_date);
end $$;
revoke all on function public.fn_cash_expected(uuid, date) from public, anon;
grant execute on function public.fn_cash_expected(uuid, date) to authenticated;

-- fn_post_day_end: thêm một lần kiểm trước khi tính tiền bù (fn_edit_day_end gọi lại hàm này nên cũng được kiểm)
do $mig$
declare s text := pg_get_functiondef('public.fn_post_day_end(jsonb)'::regprocedure); a text := '  v_bg := least(public._handover_topup(v_outlet, v_date, false),'; r text;
begin
  if (length(s) - length(replace(s, a, ''))) <> length(a) then raise exception '0210: fn_post_day_end khác bản đã biết, không vá'; end if;
  r := $x$  if v_cash is not null and nullif(p->>'cash_expected_seen', '') is not null and (p->>'cash_expected_seen')::int <> public._cash_expected(v_outlet, v_date) then -- 0210
    raise exception 'Chưa lưu được: sau khi bạn đếm tiền, két vừa có khoản ghi thêm hoặc sửa. Đếm lại tiền rồi lưu.' using errcode = 'P0001', hint = 'RECOUNT';
  end if;
$x$;
  execute replace(s, a, r || a);
end $mig$;
