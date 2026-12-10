-- Kiểm thử chạy ở mọi giờ: mở chấm ra và ghi cuối ngày từ 00:00 để các kiểm thử cũ không phụ thuộc giờ chạy CI (0137).
insert into org_attendance_settings (org_id, checkout_open, day_end_open)
select id, '00:00', '00:00' from orgs
on conflict (org_id) do update set checkout_open = '00:00', day_end_open = '00:00';
