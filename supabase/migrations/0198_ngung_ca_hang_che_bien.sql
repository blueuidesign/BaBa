-- 0198 · Ngừng dùng một nguyên liệu gốc thì ngừng luôn mặt hàng sơ chế, đã nấu, cấp đông của nó.
-- Lỗi Tùng báo 23/12 09:22: Kiểm kho không xem lại được ("Nguyên liệu cân không đúng"). Khoai lang mật đã ngừng dùng ở 0184
-- nhưng "Khoai lang mật (đã nấu)" còn dùng, nên lọt vào nhóm Bột, đường, syrup của Kiểm kho và máy chủ từ chối cả phiếu.
create or replace function public._retire_derived() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update ingredients d set status = 'retired'
   where d.status = 'active' and (d.cooked_of = new.id or d.soaked_of = new.id or d.frozen_of = new.id);
  return null;
end $$;
revoke all on function public._retire_derived() from public, anon, authenticated;
drop trigger if exists trg_retire_derived on public.ingredients;
create trigger trg_retire_derived after update of status on public.ingredients
  for each row when (new.status = 'retired' and old.status is distinct from 'retired') execute function public._retire_derived();
update public.ingredients d set status = 'retired'
  from public.ingredients r
 where r.id = coalesce(d.cooked_of, d.soaked_of, d.frozen_of) and r.status = 'retired' and d.status = 'active';
