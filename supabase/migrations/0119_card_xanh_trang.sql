-- 0119 · Card xanh (chai) theo từng vị và card trắng (ly) (Tùng 09/12/2026 15:25, 15:26)
-- "Với chai thì card là card màu xanh và ly là card màu trắng. Với card màu xanh cho chai có 2 mặt… mỗi chai thì có card có ghi giá trị dinh
--  dưỡng riêng cho chai vị được bán. Nên cần quản lý 2 loại vật tư này riêng, và trừ vật tư khi bán chai hay ly. Và với card chai thì cần
--  quản lý riêng mỗi vị có bao nhiêu card và trừ tương ứng, và quản lý tồn kho cho từng card của vị đó."
-- Hỏi lại: "Đổi tên card đó thành Card xanh (chai). Và tạo thêm Card trắng (ly). Đều để tồn kho là 0"; "Chai Buffet trừ card trắng".
-- Cách làm: card cũ (code card) đổi tên "Card xanh (chai)" và ngừng dùng (Tùng chưa trả lời card cũ dùng vào việc gì; Claude chọn ngừng dùng).
-- Mỗi món đang bán có một mặt hàng "Card xanh – <món>" (ingredients.card_for_product). Card trắng (ly) code card_trang.
-- Bán, hủy chai: chai trừ 1 card xanh đúng vị; món không có card xanh riêng (Buffet) trừ card trắng; ly trừ card trắng.
-- Tồn kho mới là 0 (không có dòng sổ nào). Giá vốn bao bì (container_std_costs) chưa đổi, chờ giá card mới.

alter table public.ingredients add column if not exists card_for_product uuid references public.products(id);

update public.ingredients set name = 'Card xanh (chai)', status = 'retired' where code = 'card';

insert into public.ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, shelf_days, default_min_qty, default_lead_days, storage_note, sort_order)
select o.id, 'card_trang', 'Card trắng (ly)', 'packaging', 'cai', 'cai', 1, 'purchased', null, 0, null, 'Card cho ly.', 52
  from public.orgs o
 where not exists (select 1 from public.ingredients i where i.org_id = o.id and i.code = 'card_trang');

insert into public.ingredients (org_id, code, name, grp, unit, purchase_unit, purchase_factor, kind, shelf_days, default_min_qty, default_lead_days, storage_note, sort_order, card_for_product)
select p.org_id, 'card_xanh_' || p.code, 'Card xanh – ' || p.name, 'packaging', 'cai', 'cai', 1, 'purchased', null, 0, null,
       'Card cho chai, mặt sau ghi giá trị dinh dưỡng của món.', 52 + p.sort_order, p.id
  from public.products p
 where p.status = 'active' and not p.is_custom and p.kind = 'milk_bottle'
   and not exists (select 1 from public.ingredients i where i.card_for_product = p.id);

create or replace function public._parts_stock_need(p_product uuid, p_recipe uuid, p_container text, p_sugar text, p_qty numeric)
returns table(ingredient_id uuid, qty numeric)
language sql stable security definer set search_path to 'public' as $function$
  select ri.ingredient_id, ri.qty * p_qty from recipe_items ri where ri.recipe_id = p_recipe
  union all
  select i.id, (case when p_sugar = 'less' then least(pd.cost_syrup_ml, 20) else pd.cost_syrup_ml end) * p_qty
    from products pd join ingredients i on i.org_id = pd.org_id and i.code = 'syrup'
   where pd.id = p_product and pd.cost_syrup_ml > 0
  union all
  select i.id, p_qty from products pd join ingredients i on i.org_id = pd.org_id
   where pd.id = p_product and i.code = any (case when coalesce(p_container, 'chai') = 'coc'
         then array['ly_giay', 'ong_hut', 'nhan', 'giay_chong_tran', 'card_trang'] else array['chai_330', 'nhan', 'day_gai'] end)
  union all
  -- Chai: card xanh đúng vị; món không có card xanh riêng thì card trắng (0119)
  select coalesce((select c.id from ingredients c where c.card_for_product = pd.id and c.status = 'active' limit 1),
                  (select c.id from ingredients c where c.org_id = pd.org_id and c.code = 'card_trang')), p_qty
    from products pd
   where pd.id = p_product and coalesce(p_container, 'chai') <> 'coc'
$function$;
