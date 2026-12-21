-- 0180: tỷ lệ đậu đỏ 1,6; óc chó 1,2; hạnh nhân 1,5; giữ giá vốn cũ ở unit_cost_before_0180
begin;
do $$
declare org uuid := (t.fixture()->>'org')::uuid; md uuid := t.product('md'); dd uuid;
begin
  select id into dd from ingredients where code = 'dau_do' and org_id = org and cooked_of is null and soaked_of is null and frozen_of is null;
  perform t.ok(exists (select 1 from information_schema.columns where table_name = 'order_lines' and column_name = 'unit_cost_before_0180'), 'có cột giữ giá vốn trước 0180');
  update ingredients set cook_ratio = 1.6 where id = dd;
  perform t.eq((fn_unit_cost_detail(md, 'chai', vn_today())->>'ingredients')::int, round(60 * 62 / 1.6)::int, 'Mầm Đỏ: 60 g sẵn dùng × 62 đ ÷ 1,6');
end $$;
rollback;
