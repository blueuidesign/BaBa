-- 0187: Chấm công cuối ngày không chụp ảnh nữa (Tùng 21/12/2026 11:13, 11:18).
-- "Ảnh mỗi lần chấm" (org_attendance_settings.photos_per_check) là công tắc: 0 thì chấm ra là xong, không chụp ảnh.
-- Chỉ admin đổi được số này (Tùng 11:18 "chỉ admin mới bật được cờ này"); chủ cơ sở chỉ xem.
-- Ảnh chấm ra cũ giữ nguyên trong attendance_photos, vẫn xem được ở Bảng công và Lịch sử bản ghi.

-- Chặn ở bảng để mọi đường ghi (fn_set_org_setting hay hàm sau này) đều theo cùng một quyền.
-- auth.uid() rỗng là migration hoặc việc nền chạy quyền máy chủ: cho qua.
create or replace function public._guard_photos_per_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.photos_per_check is distinct from old.photos_per_check and auth.uid() is not null and not public.is_org_admin() then
    raise exception 'Chỉ admin đổi được "Ảnh mỗi lần chấm", vì số này bật, tắt việc chụp ảnh khi chấm công cuối ngày' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_photos_per_check on public.org_attendance_settings;
create trigger trg_guard_photos_per_check before update on public.org_attendance_settings
  for each row execute function public._guard_photos_per_check();

-- Tắt chụp ảnh từ bây giờ, mọi chuỗi (hiện chỉ một chuỗi BaBa)
update public.org_attendance_settings set photos_per_check = 0 where photos_per_check <> 0;
