-- Thẻ kho một mặt hàng trong một ngày (0113, BK06)
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; ing uuid; r jsonb;
begin
  select i.id into ing from ingredients i where i.org_id = (f->>'org')::uuid and i.cooked_of is null and i.frozen_of is null order by i.code limit 1;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    values (a, ing, 500, 'purchase', 'purchases', gen_random_uuid(), vn_today() - 1),
           (a, ing, 200, 'purchase', 'purchases', gen_random_uuid(), vn_today()),
           (a, ing, -30, 'waste', 'waste_records', gen_random_uuid(), vn_today());

  perform t.login((f->>'staff')::uuid);
  r := fn_stock_card(a, ing, vn_today());
  perform t.eq((r->>'start')::numeric, (select coalesce(sum(qty_delta), 0) from stock_movements where outlet_id = a and ingredient_id = ing and business_date < vn_today()), 'đầu ngày bằng sổ tới hết hôm qua');
  perform t.eq((select (e->>'qty')::numeric from jsonb_array_elements(r->'day') e where e->>'reason' = 'waste'), -30::numeric, 'phát sinh hủy trong ngày');
  perform t.eq((r->>'end')::numeric - (r->>'start')::numeric, 170::numeric, 'cuối ngày = đầu ngày + phát sinh');
  perform t.ok(r->'unit_cost' = 'null'::jsonb, 'nhân viên không thấy giá');
  perform t.logout();

  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_stock_card('%s', '%s', vn_today())$q$, a, ing), 'người lạ bị chặn', 'không có quyền');
  perform t.logout();
end $$;
rollback;
