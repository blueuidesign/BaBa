-- 0163 (Tùng 11/12/2026 14:54, 15:05): Chi trong ca = MỌI khoản chi còn hiệu lực của chi nhánh trong ngày đó
-- (theo ngày của khoản chi, kể cả khoản ghi bù, kể cả khoản ghi sau lúc chấm ra), không còn lọc theo người chấm công (0141).
-- Không có dấu "lấy từ két" (Tùng 15:05: "không cần đánh dấu lấy từ két nữa").
-- Số chụp ở day_ends.shift_expense_vnd giữ nguyên (chỉ để biết lệch lúc đếm); mọi chỗ hiện lẽ ra trong hộp dùng số tính lại (0162).
create or replace function public._shift_expense(p_outlet uuid, p_date date) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(e.amount_vnd), 0)::int from expenses e
   where e.outlet_id = p_outlet and e.spent_on = p_date and e.status = 'active'
$$;
revoke all on function public._shift_expense(uuid, date) from public, anon, authenticated;

-- Lệch két tính lại từ dữ liệu mới nhất (như 0162; production đã tạm dùng số chụp trong lúc chờ quy tắc chi trong ca)
create or replace function public._cash_diff_live(p_outlet uuid, p_date date, p_counted int) returns int
language sql stable security definer set search_path = public as $$
  select case when p_counted is null then null else p_counted - (public._cash_live(p_outlet, p_date)->>'box_vnd')::int end
$$;
revoke all on function public._cash_diff_live(uuid, date, int) from public, anon, authenticated;
