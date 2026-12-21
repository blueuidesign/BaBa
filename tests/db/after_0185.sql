-- 0185 đóng giá, công thức của món đã ngừng bán ở ngày sau lần cuối món còn có đơn, mẻ nấu, ghi cuối ngày, đối chiếu.
-- Các kiểm thử cũ vẫn dùng món cũ (md, sh…) làm món bán thử ở ngày hôm nay, nên database kiểm thử mở lại đúng những dòng 0185 đã đóng.
-- t_86 tự kiểm phần đóng.
create temp table _last_use as
select p.id,
       greatest(coalesce(greatest(
         (select max(o.business_date) from order_lines l join orders o on o.id = l.order_id where l.product_id = p.id),
         (select max(c.business_date) from cook_run_lines l join cook_runs c on c.id = l.cook_run_id where l.product_id = p.id),
         (select max(d.business_date) from day_end_lines l join day_ends d on d.id = l.day_end_id where l.product_id = p.id),
         (select max(d.business_date) from day_close_lines l join day_closes d on d.id = l.day_close_id where l.product_id = p.id)
       ), '1900-01-01'::date)) as d
  from products p where p.status = 'retired';
update product_prices pp set valid_to = null from _last_use u
 where pp.product_id = u.id and pp.valid_to = greatest(u.d, pp.valid_from) + 1;
update recipes r set valid_to = null from _last_use u
 where r.product_id = u.id and r.valid_to = greatest(u.d, r.valid_from) + 1;
