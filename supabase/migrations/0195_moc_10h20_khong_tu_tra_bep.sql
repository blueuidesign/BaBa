-- 0195 (việc 17 Hà nhắn; Tùng 22/12/2026 21:39): mốc Ghi cuối ngày 10:20; không tự trả hàng quá hạn về bếp.
-- 1. Mốc nhắc Ghi cuối ngày 10:30 → 10:20, mọi chi nhánh. Vẫn mở từ day_end_open (08:00).
-- 2. Lưu Ghi cuối ngày không còn tự lập phiếu trả hàng quá hạn: hàng ở lại chi nhánh đúng số vừa cân.
--    Để sau cờ auto_return_expired (mặc định tắt), dùng lại khi làm chức năng Trả hàng về bếp. Chi nhánh vẫn lập phiếu gửi về bếp bằng tay.
-- Phiếu trả đã lập trước đây giữ nguyên.
alter table org_attendance_settings alter column day_end_target set default '10:20';
update org_attendance_settings set day_end_target = '10:20' where day_end_target = '10:30';
alter table org_kitchen_settings add column if not exists auto_return_expired boolean not null default false;

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public._att_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, 's.day_end_target := ''10:30'';', 's.day_end_target := ''10:20'';');
  if v_new = v_def then raise exception 'không vá được _att_settings (0195)'; end if;
  execute v_new;

  select pg_get_functiondef('public._post_day_end_weighs(uuid,date,uuid,jsonb,jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, 'where lot.sell_until <= p_date',
    'where lot.sell_until <= p_date
       and coalesce((select s.auto_return_expired from org_kitchen_settings s join outlets o on o.org_id = s.org_id where o.id = p_outlet), false) -- 0195');
  if v_new = v_def then raise exception 'không vá được _post_day_end_weighs (0195)'; end if;
  execute v_new;

  -- Màn cân: chỉ báo "sẽ trả về bếp" khi app thật sự tự trả
  select pg_get_functiondef(p.oid) into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'fn_day_end_weigh_items';
  v_new := replace(v_def, '''returns'', lot.sell_until is not null and lot.sell_until <= v_date',
    '''returns'', lot.sell_until is not null and lot.sell_until <= v_date and coalesce((select s.auto_return_expired from org_kitchen_settings s join outlets o on o.org_id = s.org_id where o.id = p_outlet), false)');
  if v_new = v_def then raise exception 'không vá được fn_day_end_weigh_items (0195)'; end if;
  execute v_new;
end $$;
