-- 0232 · Tùng 28/12 14:16: cacao, matcha chọn giao kèm ngay trong kế hoạch nấu-giao, không lập phiếu giao riêng. Lưu chung chỗ với vật tư ở delivery_plan_lines.
do $do$ declare d text := pg_get_functiondef('public.fn_flow_lock_plan(jsonb)'::regprocedure);
begin
  if position($a$a.code in ('cacao', 'matcha')$a$ in d) = 0 then
    execute public._patch_once(d, $a$and a.grp = 'packaging'$a$, $b$and (a.grp = 'packaging' or a.code in ('cacao', 'matcha'))$b$);
  end if;
end $do$;

-- Tùng 28/12 14:31: chia ly chỉ chặn khi thiếu loại phải chế biến. Thanh long, đậu phộng, cacao, matcha thiếu trên sổ thì vẫn chia, kho vẫn trừ đủ theo công thức (được phép âm).
do $do$ declare d text := pg_get_functiondef('public.fn_flow_split(jsonb)'::regprocedure);
begin
  if position('where i.cooked_at_kitchen group by f.raw_id' in d) = 0 then
    execute public._patch_once(d, $a$join ingredients i on i.id = f.raw_id group by f.raw_id$a$, $b$join ingredients i on i.id = f.raw_id where i.cooked_at_kitchen group by f.raw_id$b$);
  end if;
end $do$;
