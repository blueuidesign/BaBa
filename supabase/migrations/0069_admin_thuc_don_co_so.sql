-- 0069 · Admin bật, tắt món cho từng cơ sở (Tùng 06/12/2026)
-- Vì sao: tạo cơ sở mới (Tân Phú) chỉ bật thực đơn mặc định theo mô hình; muốn đổi phải sửa trong DB.
--   Tùng: chọn món cho từng cơ sở là việc quản lý chung của admin, từ một danh sách tổng hợp đủ nhất.
-- Thay đổi: fn_admin_set_menu (bật, tắt một món ở một cơ sở), fn_admin_copy_menu (chép thực đơn cơ sở này sang cơ sở kia).
--   Chỉ admin gọi được; mỗi lần đổi ghi audit_log. Món đã ngừng bán (products.status = 'retired') không bật được.
--   Không đổi policy outlet_menu cũ.
-- Kiểm thử: tests/db/t_14_thuc_don_co_so.sql

create or replace function public.fn_admin_set_menu(p_outlet uuid, p_product uuid, p_enabled boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare v_org uuid; v_p products; v_old boolean;
begin
  if auth.uid() is null or not public.is_org_admin() then raise exception 'Chỉ admin được chọn món cho cơ sở' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = p_outlet;
  select * into v_p from products where id = p_product and org_id = v_org;
  if v_org is null or v_p.id is null then raise exception 'Không tìm thấy cơ sở hoặc món' using errcode = 'P0001'; end if;
  if p_enabled and v_p.status = 'retired' then
    raise exception 'Món % đã ngừng bán. Bán lại ở Quản lý món trước rồi mới bật cho cơ sở.', v_p.name using errcode = 'P0001';
  end if;
  if p_enabled and public.current_price(p_outlet, p_product, public.vn_today()) is null then
    raise exception 'Món % chưa có giá ở cơ sở này. Đặt giá ở Quản lý món trước.', v_p.name using errcode = 'P0001';
  end if;
  select enabled into v_old from outlet_menu where outlet_id = p_outlet and product_id = p_product;
  insert into outlet_menu (outlet_id, product_id, enabled, sort_order)
  values (p_outlet, p_product, p_enabled, v_p.sort_order)
  on conflict (outlet_id, product_id) do update set enabled = excluded.enabled;
  if v_old is distinct from p_enabled then
    insert into audit_log (actor_id, table_name, row_id, action, old_row, new_row)
    values (auth.uid(), 'outlet_menu', p_outlet, case when p_enabled then 'menu_on' else 'menu_off' end,
            jsonb_build_object('product_id', p_product, 'enabled', v_old),
            jsonb_build_object('product_id', p_product, 'enabled', p_enabled, 'name', v_p.name));
  end if;
  return jsonb_build_object('outlet_id', p_outlet, 'product_id', p_product, 'enabled', p_enabled);
end $fn$;

create or replace function public.fn_admin_copy_menu(p_to uuid, p_from uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare v_org uuid; n int := 0; r record;
begin
  if auth.uid() is null or not public.is_org_admin() then raise exception 'Chỉ admin được chọn món cho cơ sở' using errcode = '42501'; end if;
  select org_id into v_org from outlets where id = p_to;
  if v_org is null or v_org is distinct from (select org_id from outlets where id = p_from) or p_to = p_from then
    raise exception 'Chọn hai cơ sở khác nhau' using errcode = 'P0001';
  end if;
  for r in select p.id, coalesce(s.enabled, false) and p.status = 'active' as en
             from products p left join outlet_menu s on s.product_id = p.id and s.outlet_id = p_from
            where p.org_id = v_org loop
    if r.en is distinct from coalesce((select enabled from outlet_menu where outlet_id = p_to and product_id = r.id), false) then
      perform public.fn_admin_set_menu(p_to, r.id, r.en);
      n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('changed', n);
end $fn$;

revoke all on function public.fn_admin_set_menu(uuid, uuid, boolean) from public, anon;
revoke all on function public.fn_admin_copy_menu(uuid, uuid) from public, anon;
grant execute on function public.fn_admin_set_menu(uuid, uuid, boolean) to authenticated;
grant execute on function public.fn_admin_copy_menu(uuid, uuid) to authenticated;
