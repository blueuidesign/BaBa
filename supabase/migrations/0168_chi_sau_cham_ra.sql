-- 0168 (Tùng 11/12/2026 16:40, duyệt 16:44): khoản chi ghi vào app SAU lúc chấm ra của người chấm công hôm đó
-- không tính vào Chi trong ca (không trừ khỏi lẽ ra trong hộp). Ví dụ: Gò Dầu 11/12 chấm ra 11:56,
-- hai khoản cây Hà ghi 14:18 không tính. Chưa ai chấm ra thì mọi khoản vẫn tính. Ghi bù hôm sau cũng là sau chấm ra.
-- Áp dụng từ 10/12 (cùng mốc 0165); ngày trước đó giữ cách cũ. Báo cáo không chốt nên báo cáo đã lưu tính lại.
-- Khoản chi ngoài ca vẫn ở mục Chi phí, lãi lỗ; báo cáo chỉ ghi ra ở mục Chi ngoài ca.
create or replace function public._shift_expense(p_outlet uuid, p_date date) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(e.amount_vnd), 0)::int from expenses e
   where e.outlet_id = p_outlet and e.spent_on = p_date and e.status = 'active'
     and case when p_date >= date '2026-12-10' then
            e.created_at <= coalesce((select min(a.at) from attendance_events a
                                       where a.outlet_id = p_outlet and a.business_date = p_date and a.kind = 'out'), 'infinity'::timestamptz)
          else e.created_by in (select a.user_id from attendance_events a where a.outlet_id = p_outlet and a.business_date = p_date and a.kind = 'in')
         end
$$;
revoke all on function public._shift_expense(uuid, date) from public, anon, authenticated;
