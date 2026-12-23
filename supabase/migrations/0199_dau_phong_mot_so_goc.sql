-- 0199 (Tùng 23/12/2026 09:45, 09:48): đậu phộng mua về đã rang sẵn, dùng ngay, nên chỉ có một sổ gốc.
-- 0097 đánh dấu đậu phộng là hàng bếp nấu, nên chi nhánh dùng bếp bán thì trừ "Đậu phộng (đã nấu)" trong khi hàng mua vào nằm ở sổ gốc.
-- Từ nay mua, giao, bán, hủy, kiểm đều vào sổ gốc. Kế hoạch giao coi là hàng không nấu (plan_fresh), bếp giao thẳng, giá vốn không đổi (tỷ lệ 1).

update public.ingredients set cooked_at_kitchen = false, plan_fresh = true
 where code = 'dau_phong' and cooked_of is null and soaked_of is null and frozen_of is null;

-- Số còn nằm ở sổ "đã nấu" chuyển về sổ gốc bằng phiếu đặt lại (không vào Hao hụt); sổ cũ giữ nguyên.
do $$
declare r record; v_id uuid; v_raw numeric;
begin
  for r in select m.outlet_id, c.id as cooked, c.cooked_of as raw, sum(m.qty_delta) as q
             from public.stock_movements m join public.ingredients c on c.id = m.ingredient_id
             join public.ingredients g on g.id = c.cooked_of and g.code = 'dau_phong'
            group by 1, 2, 3 having sum(m.qty_delta) <> 0
  loop
    select coalesce(sum(qty_delta), 0) into v_raw from public.stock_movements where outlet_id = r.outlet_id and ingredient_id = r.raw;
    -- guided giữ đúng trạng thái "đã từng kiểm" của loại này, để lần kiểm sau không bị coi nhầm là lần đầu
    insert into public.stock_counts (outlet_id, business_date, reason, kind, guided)
    values (r.outlet_id, public.vn_today(), 'Chuyển đậu phộng từ sổ đã nấu về sổ gốc (0199)', 'reset', public._was_counted(r.outlet_id, r.raw))
    returning id into v_id;
    insert into public.stock_count_lines (stock_count_id, ingredient_id, qty_book, qty_actual)
    values (v_id, r.cooked, r.q, 0), (v_id, r.raw, v_raw, v_raw + r.q);
    insert into public.stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    values (r.outlet_id, r.cooked, -r.q, 'count_adjust', 'stock_counts', v_id, public.vn_today()),
           (r.outlet_id, r.raw, r.q, 'count_adjust', 'stock_counts', v_id, public.vn_today());
  end loop;
end $$;

-- Ngừng mặt hàng "đã nấu" (và cấp đông nếu có) để không ai chọn nhầm
update public.ingredients d set status = 'retired'
 where d.status = 'active'
   and (d.cooked_of in (select id from public.ingredients where code = 'dau_phong')
     or d.frozen_of in (select c.id from public.ingredients c join public.ingredients g on g.id = c.cooked_of where g.code = 'dau_phong'));

-- Nhập thẳng vào kho sẵn dùng, cấp đông của loại đã ngừng mặt hàng đó thì báo rõ thay vì ghi vào sổ không ai dùng
create or replace function public.fn_state_item(p_raw uuid, p_state text)
returns uuid language plpgsql security definer set search_path = public as $$
declare r ingredients;
begin
  select * into r from ingredients where id = p_raw;
  if r.id is null or auth.uid() is null or not exists (select 1 from outlets o where o.org_id = r.org_id and public.can_access_outlet(o.id)) then
    raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501';
  end if;
  if r.cooked_of is not null or r.soaked_of is not null or r.frozen_of is not null then raise exception 'Chọn loại hạt khô, không chọn mặt hàng đã ngâm, đã nấu'; end if;
  if p_state = 'dry' then return r.id; end if;
  if r.grp <> 'main' then raise exception '% không có loại đã ngâm, đã nấu, cấp đông. Chỉ các loại hạt, đậu mới có.', r.name; end if;
  if exists (select 1 from ingredients where cooked_of = r.id and status <> 'active') then
    raise exception '% mua về dùng ngay nên chỉ có hàng gốc. Chọn kho Gốc rồi nhập lại.', r.name using errcode = 'P0001';
  end if;
  if p_state = 'soaked' then return public._soaked_item(r.id); end if;
  if p_state = 'cooked' then return public._cooked_item(r.id); end if;
  if p_state = 'frozen' then return public._frozen_item(public._cooked_item(r.id)); end if;
  raise exception 'Loại kho không hợp lệ';
end $$;
