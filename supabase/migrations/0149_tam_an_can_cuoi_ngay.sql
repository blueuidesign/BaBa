-- 0149 (chạy lên production với tên 0147_tam_an_can_cuoi_ngay) · Tạm ẩn bước cân, kiểm tồn kho trong Ghi cuối ngày (Tùng 10/12/2026 20:53: "Có lỗi nên tôi sẽ check lại sau")
-- Công tắc org_kitchen_settings.weigh_enabled; tắt thì _weigh_items trả rỗng: màn Ghi cuối ngày không có bước cân, máy chủ không bắt cân.
-- Bật lại: update org_kitchen_settings set weigh_enabled = true.
alter table public.org_kitchen_settings add column if not exists weigh_enabled boolean not null default true;
update public.org_kitchen_settings set weigh_enabled = false;

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public._weigh_items(uuid,date)'::regprocedure) into v_def;
  v_new := replace(v_def, 'where o.id = p_outlet and o.sells_cooked',
    'where o.id = p_outlet and o.sells_cooked and coalesce((select k.weigh_enabled from org_kitchen_settings k where k.org_id = o.org_id), true)');
  if v_new = v_def then raise exception 'không vá được _weigh_items'; end if;
  execute v_new;
end $$;
