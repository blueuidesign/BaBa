-- 0165 (Tùng 11/12/2026 15:20: "tính từ 10/12 là ok"): quy tắc Chi trong ca = mọi khoản chi trong ngày (0163)
-- chỉ áp dụng từ ngày 10/12/2026 (ngày bắt đầu có Chi trong ca, 0141). Ngày trước đó giữ cách cũ:
-- chỉ khoản chi do người chấm công hôm đó ghi, để số liệu cũ (vd Phan Văn Hớn 18/11) không đổi.
create or replace function public._shift_expense(p_outlet uuid, p_date date) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(e.amount_vnd), 0)::int from expenses e
   where e.outlet_id = p_outlet and e.spent_on = p_date and e.status = 'active'
     and (p_date >= date '2026-12-10'
          or e.created_by in (select a.user_id from attendance_events a where a.outlet_id = p_outlet and a.business_date = p_date and a.kind = 'in'))
$$;
revoke all on function public._shift_expense(uuid, date) from public, anon, authenticated;
