-- 0180 · Tỷ lệ sẵn dùng/gốc mới: đậu đỏ 1,6; óc chó 1,2; hạnh nhân 1,5. Tính lại giá vốn đơn từ 01/11/2026.
-- Vì sao: Tùng 17/12/2026 10:03 "Hạt điều 200 ngâm ra 260. óc chó 100g ra 120g. Hạnh nhân 50g ra 75g. Đậu đỏ khô sau khi hấp
--   ra 80g ... Cập nhật lại trong setting của hạt nhé. TÍnh lại cả phần liên quan giá vốn"; 10:15 "T1: 50 ra 80. T2: ok, tính lại từ 1/11".
--   Hạt điều 260/200 = 1,3 (không đổi). Đậu đen giữ 2,2 (Tùng chưa đưa số).
-- Cách làm giống 0174: giữ giá vốn cũ ở cột riêng, đơn từ 01/11 cộng phần chênh do tỷ lệ (chỉ phần nguyên liệu).
--   Chênh mỗi dòng = Σ gam công thức × giá gốc × (1/tỷ lệ mới − 1/tỷ lệ cũ).
-- Không sửa sổ kho cũ và phiếu hủy cũ (như 0174).
-- Tương thích ngược: thêm cột, không đổi nghĩa cột cũ.
-- Kiểm thử: tests/db/t_84_ty_le_1712.sql

create temp table _r0180 (code text primary key, new_ratio numeric, old_ratio numeric) on commit drop;
insert into _r0180 (code, new_ratio) values ('dau_do', 1.6), ('oc_cho', 1.2), ('hanh_nhan', 1.5);
update _r0180 r set old_ratio = coalesce(nullif(i.cook_ratio, 0), 1)
  from ingredients i where i.code = r.code and i.cooked_of is null and i.soaked_of is null and i.frozen_of is null;
delete from _r0180 where old_ratio is null or old_ratio = new_ratio;

-- Giá vốn cũ trước 0180
alter table public.order_lines add column if not exists unit_cost_before_0180 integer;
comment on column public.order_lines.unit_cost_before_0180 is
  '0180: giá vốn trước khi đổi tỷ lệ đậu đỏ, óc chó, hạnh nhân (Tùng 17/12/2026). Null = dòng không tính lại.';

with r as (
  select i.id ingredient_id, r.new_ratio, r.old_ratio from _r0180 r join ingredients i on i.code = r.code
   where i.cooked_of is null and i.soaked_of is null and i.frozen_of is null
), l as (
  select l.id, o.business_date d, pd.org_id,
         case when exists (select 1 from order_line_items x where x.order_line_id = l.id) then null
              else coalesce(l.recipe_id, (public.fn_unit_cost_detail(l.product_id, coalesce(l.container, 'chai'), o.business_date)->>'recipe_id')::uuid) end as recipe_id
    from order_lines l join orders o on o.id = l.order_id join products pd on pd.id = l.product_id
   where o.business_date >= date '2026-11-01' and l.unit_cost_vnd is not null and l.unit_cost_before_0180 is null
), parts as (
  select l.id, x.ingredient_id, x.qty from l join order_line_items x on x.order_line_id = l.id where l.recipe_id is null
  union all
  select l.id, ri.ingredient_id, ri.qty from l join recipe_items ri on ri.recipe_id = l.recipe_id
), delta as (
  select p.id, sum(p.qty * c.cost_per_unit * (1 / r.new_ratio - 1 / r.old_ratio)) dv
    from parts p join l on l.id = p.id join r on r.ingredient_id = p.ingredient_id
    cross join lateral (select s.cost_per_unit from ingredient_std_costs s
                         where s.org_id = l.org_id and s.ingredient_id = p.ingredient_id and s.valid_from <= l.d
                         order by s.valid_from desc limit 1) c
   group by p.id
)
update public.order_lines t
   set unit_cost_before_0180 = t.unit_cost_vnd,
       unit_cost_vnd = round(t.unit_cost_vnd + d.dv)::int
  from delta d
 where t.id = d.id and round(d.dv) <> 0;

-- Đổi tỷ lệ, ghi nhật ký Thiết lập
do $$
declare x record;
begin
  for x in select i.id, i.org_id, r.old_ratio, r.new_ratio from _r0180 r join ingredients i on i.code = r.code
            where i.cooked_of is null and i.soaked_of is null and i.frozen_of is null loop
    update ingredients set cook_ratio = x.new_ratio where id = x.id;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by)
    select x.org_id, 'cook_ratio:' || x.id, x.old_ratio::text, x.new_ratio::text, u.id
      from auth.users u where u.email = 'mr.tungvx@gmail.com';
  end loop;
end $$;
