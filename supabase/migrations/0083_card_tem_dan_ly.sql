-- 0083 · Đổi tên và giá vật tư (Tùng 08/12/2026 09:03)
--   Card "Bạn có biết" → "Card thẻ Bạn có biết": 2.600 chiếc giá 630.000 đ → 242,31 đ/chiếc
--   Nhãn dán (chai và cốc), tức tem → "Tem dán ly": 2.000 chiếc giá 650.000 đ → 325 đ/chiếc
-- Giá chuẩn áp dụng từ 08/12 (ngày Tùng gửi). Giá bao bì theo chai, cốc (container_std_costs) đang dùng card 242 đ,
-- tem 325 đ/chiếc nên khớp, không đổi.

update public.ingredients set name = 'Card thẻ Bạn có biết' where code = 'card' and name <> 'Card thẻ Bạn có biết';
update public.ingredients set name = 'Tem dán ly' where code = 'nhan' and name <> 'Tem dán ly';

insert into public.ingredient_std_costs (org_id, ingredient_id, cost_per_unit, valid_from, note)
select i.org_id, i.id, v.cpu, date '2026-12-08', v.note
  from (values ('card', round(630000::numeric / 2600, 2), 'Tùng 08/12: 2.600 chiếc giá 630.000 đ'),
               ('nhan', round(650000::numeric / 2000, 2), 'Tùng 08/12: 2.000 chiếc giá 650.000 đ')) v(code, cpu, note)
  join public.ingredients i on i.code = v.code
 where not exists (select 1 from public.ingredient_std_costs s where s.ingredient_id = i.id and s.valid_from = date '2026-12-08');
