-- 0172 · Ẩn bước cân nguyên liệu ở Ghi cuối ngày theo từng cơ sở (Tùng 12/12/2026 13:51: "vậy bạn ẩn đi cho Phan văn hớn và gò dầu nhé", 13:52 "ok")
-- Cột mới outlets.weigh_enabled (mặc định bật). Tắt thì _weigh_items trả rỗng cho cơ sở đó: màn Ghi cuối ngày không có bước cân
-- (cả ghi mới lẫn Sửa), máy chủ không bắt cân, không chỉnh sổ theo số cân, không tự lập phiếu trả bếp hàng hết hạn.
-- Công tắc chung org_kitchen_settings.weigh_enabled (0149) giữ nguyên, vẫn bật: Quầy Hồng Gai, Test - Hạ Long vẫn cân.
-- Bật lại một cơ sở: update outlets set weigh_enabled = true where id = '<id>';
alter table public.outlets add column if not exists weigh_enabled boolean not null default true;

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public._weigh_items(uuid,date)'::regprocedure) into v_def;
  v_new := replace(v_def, 'where o.id = p_outlet and o.sells_cooked and ',
    'where o.id = p_outlet and o.sells_cooked and o.weigh_enabled and ');
  if v_new = v_def then raise exception 'không vá được _weigh_items (0172)'; end if;
  execute v_new;
end $$;

-- Phan Văn Hớn, Gò Dầu (id trên production; database kiểm thử không có hai cơ sở này nên câu này không đổi gì)
update public.outlets set weigh_enabled = false
 where id in ('3e1f4df8-6dcb-4593-85a4-2bef47468f42', '8ce4e78d-9694-4a92-b415-72514e1da9e0');
