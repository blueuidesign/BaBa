-- 0089 · Tắt hai nhắc việc cũ (Tùng 08/12/2026 15:56: "tắt luôn 2 nhắc việc cũ")
-- 06:00 nhắc đặt hàng (baba-morning-alerts) và 21:00 nhắc đối chiếu (baba-close-reminder).
-- Thông báo được thiết kế lại quanh việc giữa chủ và nhân viên (BK18); nhắc nhập hàng đưa vào sau.
-- Chỉ gỡ lịch chạy. Hàm fn_job_morning_alerts, fn_job_day_close_reminder và bảng notification_settings giữ nguyên để bật lại được.
select cron.unschedule(jobname) from cron.job where jobname in ('baba-morning-alerts', 'baba-close-reminder');
