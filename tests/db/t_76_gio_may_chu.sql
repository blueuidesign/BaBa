-- 0170 (Tùng 12/12/2026): mốc giờ chấm công trả thêm giờ máy chủ (mili giây) để app hiện đồng hồ theo máy chủ
begin;
do $$
declare f jsonb := t.fixture(); r jsonb;
begin
  perform t.login((f->>'staff')::uuid);
  r := fn_attendance_settings((f->>'a')::uuid);
  perform t.ok(abs((r->>'server_ms')::bigint - floor(extract(epoch from clock_timestamp()) * 1000)::bigint) < 5000, 'server_ms là giờ máy chủ hiện tại');
  perform t.ok(r ? 'server_now', 'server_now vẫn còn');
end $$;
rollback;
