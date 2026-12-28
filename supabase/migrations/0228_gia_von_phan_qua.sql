-- 0228 · Giá vốn một phần quà: 5.000 đ, từ 24/12/2026
-- Vì sao: Tùng 28/12/2026 08:25: "giá mỗi phần quà tặng dịp này là 5000 đ / phần. Tôi muốn tính phần này vào việc tính lãi của ngày, tuần, tháng".
-- Cách tính đã có từ 0208: _order_bag_cost cộng túi và quà của từng đơn vào giá vốn (fn_profit_report, fn_net_report, fn_cogs_detail),
--   lấy giá hiệu lực ở ngày bán. Trước 0228 chưa có giá nên quà đang tính 0 đ; có giá thì mọi đơn có quà từ 24/12 tự tính lại.
-- Dịp sau giá khác: thêm dòng mới có valid_from là ngày bắt đầu, không sửa dòng này.
-- Kiểm thử: tests/db/t_208_tang_qua_moi_don.sql
insert into public.ingredient_std_costs (org_id, ingredient_id, cost_per_unit, valid_from, note)
select i.org_id, i.id, 5000, date '2026-12-24', 'Tùng 28/12/2026: 5.000 đ một phần quà' from public.ingredients i
 where i.code = 'phan_qua'
   and not exists (select 1 from public.ingredient_std_costs s where s.ingredient_id = i.id and s.valid_from = date '2026-12-24');
