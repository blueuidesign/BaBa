-- 0144 · Ký hiệu hộp theo chi nhánh (Tùng 10/12/2026 19:37)
-- Phan Văn Hớn bắt đầu bằng P, Gò Dầu bằng G; số 1–5 từ hộp nhỏ (nhẹ) tới hộp lớn.
-- Hộp nhỏ P1, hộp trung P2, inox P3. Gò Dầu G1–G5 theo khối lượng hộp tăng dần.
-- Giữ nguyên id và số gam (máy nhân viên nhớ hộp theo số gam); chỉ đổi tên và thứ tự hiện.
with x as (
  select b.id, o.name as outlet,
         row_number() over (partition by b.outlet_id order by b.tare_g) as n
  from public.org_boxes b join public.outlets o on o.id = b.outlet_id
  where b.status = 'active' and o.name in ('Phan Văn Hớn', 'Gò Dầu')
)
update public.org_boxes b
set name = case x.outlet when 'Phan Văn Hớn' then 'P' else 'G' end || x.n
           || ' · ' || regexp_replace(b.name, '^[PG][0-9]+ · ', ''),
    sort_order = x.n
from x where x.id = b.id;
