-- 0133 (Tùng 09/12/2026 21:29: "tạm xoá kế hoạch giao cũ đi để Hà tạo lại")
-- Xóa kế hoạch rồi chốt kế hoạch mới: mẻ nấu của kế hoạch đã xóa (kể cả mẻ đang nấu) gắn sang kế hoạch mới
-- nếu loại hạt đó có trong phần cần nấu của kế hoạch mới. Tránh bếp ghi nấu lại lần nữa và kho bị trừ hai lần.
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_lock_delivery_plan(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $s$  return jsonb_build_object('id', v_id);$s$,
    $s$  update cook_batches b set plan_id = v_id
   where b.outlet_id = v_kitchen and b.status = 'active'
     and b.plan_id in (select d.id from delivery_plans d where d.kitchen_id = v_kitchen and d.status = 'deleted')
     and b.raw_ingredient_id in (select c.raw_ingredient_id from delivery_plan_cook c where c.plan_id = v_id);
  return jsonb_build_object('id', v_id);$s$);
  if v_new = v_def then raise exception 'không vá được fn_lock_delivery_plan'; end if;
  execute v_new;
end $$;
