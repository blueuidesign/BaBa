-- 0075 · Gộp nguyên liệu trùng (Tùng 07/12/2026, ghi ở docs/Thong_tin_cung_cap.md)
--   1) "Matcha" (matcha) và "Bột Macha" (u_2f9ad74a) là một: giữ mã matcha (công thức đang dùng), đổi tên thành "Bột Matcha".
--      Tồn của "Bột Macha" ở từng cơ sở chuyển sang "Bột Matcha" bằng hai dòng count_adjust (trừ bên cũ, cộng bên mới), ref_table 'ingredient_merge'.
--      "Bột Macha" chuyển trạng thái retired (không xóa: phiếu mua cũ còn trỏ tới).
--   2) "Tem" (u_1fa70969) và "Nhãn dán (chai và cốc)" (nhan) là một: giữ "Nhãn dán". "Tem" chưa có tồn; chuyển nếu có, rồi retired.
-- Không đổi giá chuẩn, công thức hay giá vốn đơn cũ.

update public.ingredients set name = 'Bột Matcha' where code = 'matcha' and name <> 'Bột Matcha';

do $$
declare r record; v_old uuid; v_new uuid; v_org uuid;
begin
  for v_org, v_old, v_new in
    select o.org_id, o.id, n.id from public.ingredients o join public.ingredients n on n.org_id = o.org_id
     where (o.code, n.code) in (('u_2f9ad74a', 'matcha'), ('u_1fa70969', 'nhan')) and o.status <> 'retired'
  loop
    for r in select m.outlet_id, sum(m.qty_delta) q from public.stock_movements m where m.ingredient_id = v_old group by m.outlet_id having sum(m.qty_delta) <> 0 loop
      insert into public.stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
      values (r.outlet_id, v_old, -r.q, 'count_adjust', 'ingredient_merge', v_new, public.vn_today()),
             (r.outlet_id, v_new, r.q, 'count_adjust', 'ingredient_merge', v_old, public.vn_today());
    end loop;
    update public.ingredients set status = 'retired' where id = v_old;
    insert into public.audit_log (actor_id, table_name, row_id, action, old_row, new_row)
    values (null, 'ingredients', v_old, 'merge', jsonb_build_object('ingredient_id', v_old), jsonb_build_object('merged_into', v_new, 'reason', '0075: Tùng 07/12'));
  end loop;
end $$;
