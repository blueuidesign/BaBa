-- 0175 · Chi tiết giá vốn theo nguyên liệu dùng giá sẵn dùng (giá gốc ÷ tỷ lệ)
-- Vì sao: Tùng 14/12/2026 11:02 "tôi mở app ra thì vẫn thấy giá vốn hạt điều là 140đ/g". 0174 đã đổi giá vốn món và
--   đơn bán, nhưng fn_cogs_detail (trang Chi tiết giá vốn, tab Theo nguyên liệu) vẫn nhân gam sẵn dùng với giá gốc,
--   nên hạt điều hiện 140 đ/g và tổng theo nguyên liệu cao hơn tổng theo món.
-- Thay đổi: fn_cogs_detail tính đơn giá nguyên liệu = giá gốc ÷ tỷ lệ (_yield), trả thêm 'ratio' và 'raw_price'
--   (giá gốc) cho từng dòng để màn hiện "107,7 đ/g (140 ÷ 1,3)".
-- Tương thích ngược: chỉ đổi số hiện ở trang chi tiết; không đổi dữ liệu.
-- Kiểm thử: tests/db/t_79_ty_le_gia_von.sql
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_cogs_detail(uuid, date, date)'::regprocedure) into v_def;
  v_new := v_def;
  -- công thức món: lấy giá gốc và tỷ lệ từ fn_unit_cost_detail (0174 đã trả 'ratio')
  v_new := replace(v_new, $a$select 'nl' kind, (it->>'ingredient_id')::uuid ing, null::text pname, ok.c, (it->>'qty')::numeric * ok.qty q,
           (it->>'cost_per_unit')::numeric p, ok.d$a$,
    $a$select 'nl' kind, (it->>'ingredient_id')::uuid ing, null::text pname, ok.c, (it->>'qty')::numeric * ok.qty q,
           (it->>'cost_per_unit')::numeric / coalesce(nullif((it->>'ratio')::numeric, 0), 1) p, ok.d,
           (it->>'cost_per_unit')::numeric rp, coalesce(nullif((it->>'ratio')::numeric, 0), 1) yr$a$);
  -- Buffet: gam khách chọn × giá gốc ÷ tỷ lệ
  v_new := replace(v_new, $a$(select s.cost_per_unit from ingredient_std_costs s where s.org_id = v_org and s.ingredient_id = li.ingredient_id and s.valid_from <= ok.d order by s.valid_from desc limit 1), ok.d
      from ok join order_line_items li$a$,
    $a$(select s.cost_per_unit from ingredient_std_costs s where s.org_id = v_org and s.ingredient_id = li.ingredient_id and s.valid_from <= ok.d order by s.valid_from desc limit 1) / public._yield(li.ingredient_id), ok.d,
           (select s.cost_per_unit from ingredient_std_costs s where s.org_id = v_org and s.ingredient_id = li.ingredient_id and s.valid_from <= ok.d order by s.valid_from desc limit 1), public._yield(li.ingredient_id)
      from ok join order_line_items li$a$);
  v_new := replace(v_new, $a$order by s.valid_from desc limit 1), ok.d
      from ok join ingredients g on g.org_id = v_org and g.code = 'syrup'$a$,
    $a$order by s.valid_from desc limit 1), ok.d, null::numeric, 1::numeric
      from ok join ingredients g on g.org_id = v_org and g.code = 'syrup'$a$);
  v_new := replace(v_new, $a$select 'pack', null, b->>'name', ok.c, ok.qty::numeric, (b->>'cost')::numeric, ok.d$a$,
                          $a$select 'pack', null, b->>'name', ok.c, ok.qty::numeric, (b->>'cost')::numeric, ok.d, null::numeric, 1::numeric$a$);
  v_new := replace(v_new, $a$'unit', un, 'price', p,$a$, $a$'unit', un, 'price', p, 'raw_price', rp, 'ratio', yr,$a$);
  v_new := replace(v_new, $a$coalesce(i.unit, 'cái') un, comp.p, sum(comp.q) q$a$, $a$coalesce(i.unit, 'cái') un, comp.p, comp.rp, comp.yr, sum(comp.q) q$a$);
  v_new := replace(v_new, $a$coalesce(i.unit, 'cái'), comp.p) t)$a$, $a$coalesce(i.unit, 'cái'), comp.p, comp.rp, comp.yr) t)$a$);
  if (length(v_new) - length(v_def)) < 400 or position('comp.rp, comp.yr) t)' in v_new) = 0 or position('/ public._yield(li.ingredient_id), ok.d' in v_new) = 0
     or position('null::numeric, 1::numeric
      from ok join ingredients g' in v_new) = 0 or position('''raw_price'', rp' in v_new) = 0 then
    raise exception '0175: không vá được fn_cogs_detail';
  end if;
  execute v_new;
end $$;
