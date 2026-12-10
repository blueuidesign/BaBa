-- 0146 (Tùng 10/12/2026 20:35, Hà nghi số đối chiếu không đúng): khi ghi lại báo cáo cuối ngày đã lưu, màn Đối chiếu
-- tính "lẽ ra còn" từ sổ kho vẫn còn các dòng của bản ghi cũ (chai hủy đã trừ, phần chỉnh khi cân, phiếu trả về bếp),
-- rồi lại trừ chai hủy của lần ghi mới, nên chai hủy bị trừ hai lần (Gò Dầu 10/12: đậu đỏ lẽ ra 220 g thành 170 g).
-- Lúc lưu thì bản cũ đã được đảo trước khi tính nên sổ kho và phần chỉnh đã ghi vẫn đúng; chỉ màn kiểm (fn_day_end_weigh_check) sai.
-- Sửa: khi kiểm (p_pending_waste = true), sổ không tính các dòng của bản ghi cuối ngày đang còn hiệu lực của ngày đó
-- và của phiếu trả về bếp do bản ghi đó tạo.

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public._weigh_calc(uuid,date,jsonb,jsonb,boolean)'::regprocedure) into v_def;
  v_new := replace(v_def,
    $a$cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = it.ingredient_id) bk$a$,
    $a$cross join lateral (select coalesce(sum(m.qty_delta), 0) as q from stock_movements m where m.outlet_id = p_outlet and m.ingredient_id = it.ingredient_id
                           and not (p_pending_waste and exists (select 1 from day_ends d where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active'
                                     and ((m.ref_table = 'day_ends' and m.ref_id = d.id)
                                          or (m.ref_table = 'stock_transfers' and m.ref_id in (select t.id from stock_transfers t where t.day_end_id = d.id)))))) bk$a$);
  if v_new = v_def then raise exception 'không vá được _weigh_calc'; end if;
  execute v_new;
end $$;
