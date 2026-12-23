-- 0198: ngừng nguyên liệu gốc thì mặt hàng sơ chế, đã nấu, cấp đông ngừng theo; không còn lọt vào Kiểm kho
begin;
do $$
declare f jsonb := t.fixture(); org uuid := (f->>'org')::uuid; raw uuid; other uuid; c uuid; c2 uuid; z uuid;
begin
  select id into raw from ingredients where org_id = org and grp = 'main' and unit = 'g' and status = 'active' and cooked_of is null and soaked_of is null and frozen_of is null order by code limit 1;
  select id into other from ingredients where org_id = org and grp = 'main' and unit = 'g' and status = 'active' and cooked_of is null and soaked_of is null and frozen_of is null and id <> raw order by code limit 1;
  c := _cooked_item(raw); z := _frozen_item(c); c2 := _cooked_item(other);
  update ingredients set status = 'active' where id in (c, z, c2);
  update ingredients set status = 'retired' where id = raw;
  perform t.eq((select status::text from ingredients where id = c), 'retired', 'đã nấu ngừng theo gốc');
  perform t.eq((select status::text from ingredients where id = z), 'retired', 'cấp đông ngừng theo');
  perform t.eq((select status::text from ingredients where id = c2), 'active', 'loại khác không bị ảnh hưởng');
  perform t.eq((select count(*)::int from ingredients d join ingredients r on r.id = coalesce(d.cooked_of, d.soaked_of) where d.status = 'active' and r.status = 'retired'), 0, 'không còn mặt hàng chế biến mồ côi');
end $$;
rollback;
