-- 0127 · Cần xử lý: nguyên liệu lệch quá mức khi cân gom thành một tin cho mỗi cơ sở mỗi ngày
-- Nguồn: Tùng 09/12 18:01 "Việc cần xử lý thì gom những mặt hàng sắp thiếu lại thành 1 tin thôi."
-- Trước đây mỗi nguyên liệu vượt mức là một dòng (ví dụ 10 dòng "… thiếu … g" của một chi nhánh). Nay một dòng: số nguyên liệu,
-- danh sách lệch xếp theo tiền lớn trước, tổng tiền lệch; bấm mở Đối chiếu kho của ngày đó. Chỉ một nguyên liệu thì giữ tiêu đề cũ.
do $mig$
declare d text; n text;
begin
  d := pg_get_functiondef('public.fn_attention(date)'::regprocedure);
  if position('lệch quá mức khi cân' in d) = 0 then
    -- Chỉ khớp từ dòng select: ở production thân hàm không còn dòng chú thích phía trên
    n := replace(d, $r$    select 'kho', 3, m.id, m.name,
           m.name || ': ' || coalesce(raw.name, i.name) || case when w.diff_qty < 0 then ' thiếu ' else ' thừa ' end || round(abs(w.diff_qty)) || ' g',
           case when w.used_qty > 0 then round(abs(w.diff_qty) / w.used_qty * 100) || '% lượng dùng · ' else '' end
             || public._vnd(round(abs(w.diff_qty) * coalesce(public._std_unit_cost(w.ingredient_id, v_date), 0))::int) || ' đ'
             || coalesce(' · ' || public._person_label(d.created_by) || ': ' || w.reason, ''),
           '/bao-cao/doi-chieu-kho?o=' || m.id || '&d=' || v_date, d.created_at
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      join day_end_weighs w on w.day_end_id = d.id and w.over
      join ingredients i on i.id = w.ingredient_id left join ingredients raw on raw.id = i.cooked_of
$r$, $r$    -- Nguyên liệu lệch vượt mức khi cân cuối ngày: gom một dòng cho mỗi cơ sở mỗi ngày (Tùng 09/12 18:01)
    select 'kho', 3, m.id, m.name,
           m.name || ': ' || case when count(*) = 1
             then min(coalesce(raw.name, i.name) || case when w.diff_qty < 0 then ' thiếu ' else ' thừa ' end || round(abs(w.diff_qty)) || ' g')
             else count(*) || ' nguyên liệu lệch quá mức khi cân' end,
           string_agg(coalesce(raw.name, i.name) || case when w.diff_qty < 0 then ' thiếu ' else ' thừa ' end || round(abs(w.diff_qty)) || ' g', ', '
                      order by abs(w.diff_qty) * coalesce(public._std_unit_cost(w.ingredient_id, v_date), 0) desc)
             || ' · ' || public._vnd(round(sum(abs(w.diff_qty) * coalesce(public._std_unit_cost(w.ingredient_id, v_date), 0)))::int) || ' đ',
           '/bao-cao/doi-chieu-kho?o=' || m.id || '&d=' || v_date, max(d.created_at)
      from mine m join day_ends d on d.outlet_id = m.id and d.business_date = v_date and d.status = 'active'
      join day_end_weighs w on w.day_end_id = d.id and w.over
      join ingredients i on i.id = w.ingredient_id left join ingredients raw on raw.id = i.cooked_of
     group by m.id, m.name
$r$);
    if n = d then raise exception 'không vá được fn_attention'; end if;
    execute n;
  end if;
end $mig$;
