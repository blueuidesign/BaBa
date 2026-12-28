-- 0231 · Tùng 28/12 11:17: luộc bắp là sơ chế, ghi ở bước Ngâm/Sơ chế; màn tổng hợp cần đủ mọi lần ghi của kế hoạch đang chạy.
-- Luộc ghi ở soak_batches method 'luoc' như 0143. Kho bắp vẫn giữ theo gam hạt, màn đổi ra trái (1 trái = ingredients.piece_g).
do $do$ declare d text;
begin
  d := pg_get_functiondef('public.fn_flow_soak(jsonb)'::regprocedure);
  if position('luoc' in d) = 0 then
    d := public._patch_once(d, $a$if not r.needs_soak then raise exception '% không cần ngâm. Ghi ở bước Nấu.'$a$, $b$if not (r.needs_soak or r.needs_boil) then raise exception '% không cần ngâm hay luộc. Ghi ở bước Chế biến.'$b$);
    d := public._patch_once(d, $a$now(), 'ngam',$a$, $b$now(), case when r.needs_soak then 'ngam' else 'luoc' end,$b$);
    execute d;
  end if;
  d := pg_get_functiondef('public.fn_flow_cook(jsonb)'::regprocedure);
  if position('ghi ở bước Ngâm trước' in d) > 0 then
    execute public._patch_once(d, $a$% đang ngâm chỉ còn % g, không mang đi % g được. Quên ghi ngâm thì ghi ở bước Ngâm trước.$a$, $b$% đã sơ chế chỉ còn % g, không mang đi % g được. Quên ghi thì ghi ở bước Ngâm/Sơ chế trước.$b$);
  end if;
  d := pg_get_functiondef('public.fn_flow_weigh(jsonb)'::regprocedure);
  if position('ghi ở bước Ngâm trước' in d) > 0 then execute public._patch_once(d, 'ghi ở bước Ngâm trước', 'ghi ở bước Ngâm/Sơ chế trước'); end if;

  -- Kế hoạch có thể kéo dài nhiều ngày: ngoài các lần ghi gần đây thì trả đủ mọi lần của kế hoạch đang chạy
  d := pg_get_functiondef('public.fn_flow(uuid)'::regprocedure);
  if position('b.plan_id in (select' in d) = 0 then
    d := public._patch_once(d, $a$b.created_at >= greatest(f, now() - interval '40 hours')$a$, $b$(b.created_at >= greatest(f, now() - interval '40 hours') or b.plan_id in (select op.id from delivery_plans op where op.kitchen_id = p_outlet and op.status = 'open'))$b$);
    d := public._patch_once(d, $a$b.finished_at >= now() - interval '24 hours'$a$, $b$(b.finished_at >= now() - interval '24 hours' or b.plan_id in (select op.id from delivery_plans op where op.kitchen_id = p_outlet and op.status = 'open'))$b$);
    d := public._patch_once(d, $a$b.created_at >= now() - interval '24 hours'$a$, $b$(b.created_at >= now() - interval '24 hours' or b.plan_id in (select op.id from delivery_plans op where op.kitchen_id = p_outlet and op.status = 'open'))$b$);
    -- Tùng 28/12 11:49: bột, hàng dùng ngay giao kèm phiếu theo kế hoạch cũng là đã giao, nếu không màn phiếu sẽ đòi giao lần nữa
    d := public._patch_once(d, $a$ and (i.cup_of is not null or i.cooked_of is not null or i.grp = 'packaging')$a$, '');
    execute d;
  end if;
end $do$;
