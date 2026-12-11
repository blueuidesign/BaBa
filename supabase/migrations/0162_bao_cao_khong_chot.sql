-- 0162 · Báo cáo không chốt: két lẽ ra luôn tính từ dữ liệu mới nhất (Tùng 11/12/2026 14:28, 14:30, 14:39; thiết kế BL01–BL04)
-- Trước đây day_ends chụp các số lúc ghi cuối ngày (két đầu ca, bán tiền mặt, chi trong ca, giao chủ, chủ giao) và mọi chỗ
-- tính lệch két dùng số chụp. Đơn đánh dấu tiền mặt sau lúc ghi (Gò Dầu 11/12, đơn #9 lúc 11:05) không vào lệch.
-- Từ bản này:
--   · Số người dùng gõ giữ nguyên: day_ends.cash_counted_vnd, lý do lệch. Các cột chụp vẫn giữ (sổ chỉ thêm), dùng để biết "lúc đếm".
--   · Lẽ ra trong hộp tính lại bằng _cash_live (cùng công thức fn_post_day_end dùng lúc lưu).
--   · Cần xử lý, Tổng quan chuỗi, Hao hụt, báo cáo nhân viên trong tháng dùng lệch tính lại.
--   · Cần xử lý có thêm việc "két lệch đổi sau lúc đếm" khi lệch bây giờ khác lệch lúc đếm quá mức bỏ qua.
--   · Thông báo két lệch đã gửi lúc lưu không gửi lại (Tùng 14:39, giả định 3).

create or replace function public._cash_live(p_outlet uuid, p_date date) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (
    select (select amount_vnd from cash_opens where outlet_id = p_outlet and business_date = p_date order by created_at desc limit 1) as open,
           public._cash_given(p_outlet, p_date, false) as given_open,
           public._cash_given(p_outlet, p_date, true) as given_shift,
           public._shift_expense(p_outlet, p_date) as spent,
           public._cash_taken(p_outlet, p_date) as taken,
           (select coalesce(sum(total_vnd) filter (where payment_method = 'cash'), 0) from orders
             where outlet_id = p_outlet and business_date = p_date and status = 'active' and not is_gift)::int as cash,
           (select coalesce(sum(total_vnd) filter (where payment_method = 'transfer'), 0) from orders
             where outlet_id = p_outlet and business_date = p_date and status = 'active' and not is_gift)::int as transfer)
  select jsonb_build_object('cash_open_vnd', s.open, 'cash_given_open_vnd', s.given_open, 'cash_given_vnd', s.given_shift,
           'shift_expense_vnd', s.spent, 'cash_taken_vnd', s.taken, 'expected_cash_vnd', s.cash, 'expected_transfer_vnd', s.transfer,
           'box_vnd', coalesce(s.open, 0) + s.given_shift + s.cash - s.spent - s.taken)
    from s
$$;
revoke all on function public._cash_live(uuid, date) from public, anon, authenticated;

-- Lệch tiền mặt tính lại: đếm được − lẽ ra trong hộp bây giờ. null khi chưa đếm.
create or replace function public._cash_diff_live(p_outlet uuid, p_date date, p_counted int) returns int
language sql stable security definer set search_path = public as $$
  select case when p_counted is null then null else p_counted - (public._cash_live(p_outlet, p_date)->>'box_vnd')::int end
$$;
revoke all on function public._cash_diff_live(uuid, date, int) from public, anon, authenticated;

-- Cho app: số tính lại của từng bản ghi cuối ngày còn hiệu lực trong khoảng ngày, ở các cơ sở người xem được vào.
create or replace function public.fn_cash_live_days(p_outlets uuid[], p_from date, p_to date) returns table (outlet_id uuid, business_date date, live jsonb)
language sql stable security definer set search_path = public as $$
  select d.outlet_id, d.business_date, public._cash_live(d.outlet_id, d.business_date)
    from day_ends d
   where d.outlet_id = any(p_outlets) and d.status = 'active' and d.business_date between p_from and p_to
     and public.can_access_outlet(d.outlet_id)
$$;
revoke all on function public.fn_cash_live_days(uuid[], date, date) from public, anon;
grant execute on function public.fn_cash_live_days(uuid[], date, date) to authenticated;

do $$
declare v_def text; v_new text; f text;
  -- Biểu thức lệch theo số chụp, dạng chung ở các hàm (alias d hoặc de)
  v_re text := 'coalesce\((\w+)\.cash_counted_vnd, 0\)\s*- case when \1\.cash_counted_vnd is not null then coalesce\(\1\.cash_open_vnd, 0\) \+ coalesce\(\1\.cash_given_vnd, 0\) - coalesce\(\1\.cash_taken_vnd, 0\) - coalesce\(\1\.shift_expense_vnd, 0\) else 0 end\s*- coalesce\(\1\.expected_cash_vnd, 0\)';
begin
  -- 1. Cần xử lý: lệch tính lại; lệch đổi sau lúc đếm thì ghi cả hai
  select pg_get_functiondef('public.fn_attention(date)'::regprocedure) into v_def;
  v_new := regexp_replace(v_def, '\(select ' || v_re || ' as diff\) x',
    '(select coalesce(\1.cash_counted_vnd, 0) - coalesce(\1.cash_open_vnd, 0) - coalesce(\1.cash_given_vnd, 0) + coalesce(\1.cash_taken_vnd, 0) + coalesce(\1.shift_expense_vnd, 0) - coalesce(\1.expected_cash_vnd, 0) as d0, public._cash_diff_live(\1.outlet_id, \1.business_date, \1.cash_counted_vnd) as diff) x');
  if v_new = v_def then raise exception 'không vá được fn_attention (lệch tính lại)'; end if;
  v_def := v_new;
  v_new := replace(v_def,
    $o$m.name || ': két ' || case when x.diff < 0 then 'thiếu ' else 'thừa ' end || public._vnd(abs(x.diff)::int) as title,$o$,
    $n$m.name || ': két ' || case when x.diff <> x.d0 then 'lệch đổi sau lúc đếm · ' else '' end
             || case when x.diff < 0 then 'thiếu ' || public._vnd(abs(x.diff)::int) when x.diff > 0 then 'thừa ' || public._vnd(x.diff::int) else 'khớp' end as title,$n$);
  if v_new = v_def then raise exception 'không vá được fn_attention (tiêu đề)'; end if;
  v_def := v_new;
  v_new := replace(v_def,
    $o$coalesce('Lý do: ' || d.cash_diff_reason$o$,
    $n$case when x.diff <> x.d0 then 'Lúc đếm ' || case when x.d0 < 0 then 'thiếu ' || public._vnd(abs(x.d0)::int) when x.d0 > 0 then 'thừa ' || public._vnd(x.d0::int) else 'khớp' end || ' · ' else '' end || coalesce('Lý do lúc đếm: ' || d.cash_diff_reason$n$);
  if v_new = v_def then raise exception 'không vá được fn_attention (dòng phụ)'; end if;
  v_def := v_new;
  v_new := replace(v_def,
    'where d.cash_counted_vnd is not null and abs(x.diff) > public._cash_ignore(m.id)',
    'where d.cash_counted_vnd is not null and (abs(x.diff) > public._cash_ignore(m.id) or abs(x.diff - x.d0) > public._cash_ignore(m.id))');
  if v_new = v_def then raise exception 'không vá được fn_attention (điều kiện)'; end if;
  execute v_new;

  -- 2. Tổng quan chuỗi, Hao hụt, báo cáo nhân viên trong tháng: lệch tính lại
  foreach f in array array['fn_chain_overview', 'fn_shrinkage', 'fn_staff_month'] loop
    if (select count(*) from pg_proc where proname = f and pronamespace = 'public'::regnamespace) <> 1 then raise exception 'có nhiều hơn một hàm %', f; end if;
    select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.proname = f and p.pronamespace = 'public'::regnamespace;
    v_new := regexp_replace(v_def, v_re, 'coalesce(public._cash_diff_live(\1.outlet_id, \1.business_date, \1.cash_counted_vnd), 0)', 'g');
    if v_new = v_def then raise exception 'không vá được %', f; end if;
    execute v_new;
  end loop;
end $$;
