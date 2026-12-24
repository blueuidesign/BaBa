-- 0214 (Tùng 24/12 13:57 "vậy hãy sửa đi nhé"): sửa các lỗi tìm được khi test số liệu. Không đổi bản ghi cũ.
-- 1. Hủy hàng ở dạng sẵn dùng: trừ đúng kho sẵn dùng, hoặc quy về gốc theo tỷ lệ, không trừ 1:1 vào hàng gốc.
-- 2. Bước Đối chiếu nguyên liệu tính cả hàng hỏng vừa ghi, giống lúc lưu.
-- 3. Đơn bán trước giờ đong mà sửa, hủy sau khi đếm, lúc món đã hết ly: sổ ly không cộng ly không có thật.
-- 4. Cơ sở test và cơ sở thật không lập phiếu giao cho nhau.

create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0214), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

-- ===== 1. Hủy hàng sẵn dùng =====
-- Dòng "sẵn dùng" gọi theo hàng gốc thì đổi sang mặt hàng chi nhánh thật sự giữ (vd Đậu đỏ khô → Đậu đỏ khô (đã nấu)), cùng quy tắc với lúc bán
create or replace function public._waste_lines_item(p_outlet uuid, p_lines jsonb) returns jsonb language sql security definer set search_path to 'public' as $f$
  select coalesce(jsonb_agg(case when coalesce((e->>'cooked')::boolean, false)
           then jsonb_set(e, '{ingredient_id}', to_jsonb(public._stock_item(p_outlet, (e->>'ingredient_id')::uuid))) else e end order by k), '[]'::jsonb)
    from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality x(e, k)
$f$;
revoke all on function public._waste_lines_item(uuid, jsonb) from public, anon, authenticated;

select pg_temp.patch('_insert_waste_lines',
  E'begin\n  -- Lần cân sai', E'begin\n  p_lines := public._waste_lines_item(p_outlet, p_lines); -- 0214\n  -- Lần cân sai',
  -- hàng không qua bếp nhưng có hao khi sơ chế (thanh long đã gọt): giá một gam sẵn dùng = giá gốc ÷ tỷ lệ
  'lateral (select public._waste_unit_cost(p_org, x.ing, p_date) u) c', 'lateral (select public._waste_unit_cost(p_org, x.ing, p_date) / case when x.ck then public._yield(x.ing) else 1 end u) c',
  'select p_outlet, ingredient_id, -sum(qty), ''waste''', 'select p_outlet, ingredient_id, -sum(case when cooked then public._stock_qty(p_outlet, ingredient_id, qty) else qty end), ''waste''');

-- ===== 2. Đối chiếu tính cả hàng hỏng vừa ghi =====
-- Phần hàng hỏng chưa nằm trên sổ, quy về gốc: dòng đang nhập, trừ phần của bản cuối ngày đang sửa (bản đó đã trừ sổ, lưu lại thì được đảo)
create or replace function public._weigh_pending_damage(p_outlet uuid, p_date date, p_damage jsonb) returns table(raw_id uuid, qty numeric)
language sql security definer set search_path to 'public' as $f$
  with l as (
    select (e->>'ingredient_id')::uuid ing, case when coalesce((e->>'cooked')::boolean, false) then public._stock_qty(p_outlet, (e->>'ingredient_id')::uuid, (e->>'qty')::numeric) else (e->>'qty')::numeric end q
      from jsonb_array_elements(public._waste_lines_item(p_outlet, p_damage)) e
    union all
    select sm.ingredient_id, sm.qty_delta from day_ends d join waste_records w on w.day_end_id = d.id
      join stock_movements sm on sm.ref_table = 'waste_records' and sm.ref_id = w.id
     where d.outlet_id = p_outlet and d.business_date = p_date and d.status = 'active')
  select m.raw_id, sum(l.q * m.factor) from l join outlets o on o.id = p_outlet cross join lateral public._weigh_map(o.org_id) m
   where m.item_id = l.ing group by m.raw_id
$f$;
revoke all on function public._weigh_pending_damage(uuid, date, jsonb) from public, anon, authenticated;

create or replace function public.fn_day_end_weigh_check(p jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today()); v_miss text;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select string_agg(c.name, ', ') into v_miss
    from public._weigh_calc(v_outlet, v_date, coalesce(p->'lines', '[]'::jsonb), coalesce(p->'weighs', '[]'::jsonb), true, public._weigh_at(v_date, p->>'weighed_at')) c where not c.counted;
  if v_miss is not null then
    raise exception 'Còn nguyên liệu chưa cân: %. Cân, bấm Bỏ qua, bấm Hết, hoặc bấm Còn lại coi như hết rồi mới xem được đối chiếu.', v_miss using errcode = 'P0001';
  end if;
  -- damage (0214): hàng hỏng ghi ở bước trước, app bản cũ không gửi thì tính như trước
  -- money: lệch × giá chuẩn gốc; default_reason: lý do app chọn sẵn cho dòng vượt mức (null = bắt chọn)
  return coalesce((select jsonb_agg(to_jsonb(c) - 'items' - 'counted' - 'required'
                     || jsonb_build_object('expected_qty', n.e, 'diff_qty', c.net_qty - n.e, 'over', abs(c.net_qty - n.e) > c.limit_qty, 'other_qty', c.other_qty + n.e - c.expected_qty,
                                           'money', round((c.net_qty - n.e) * coalesce(public._std_unit_cost(c.ingredient_id, v_date), 0)),
                                           'default_reason', (select s.weigh_default_reason from org_kitchen_settings s join outlets o on o.org_id = s.org_id where o.id = v_outlet)))
                     from public._weigh_calc(v_outlet, v_date, coalesce(p->'lines', '[]'::jsonb), coalesce(p->'weighs', '[]'::jsonb), true, public._weigh_at(v_date, p->>'weighed_at')) c
                     left join (select * from public._weigh_pending_damage(v_outlet, v_date, p->'damage') where p ? 'damage') g on g.raw_id = c.ingredient_id
                     cross join lateral (select round(c.expected_qty - coalesce(g.qty, 0), 1) e) n), '[]'::jsonb);
end $function$;

-- ===== 3. Sửa, hủy đơn sau khi đếm, lúc món đã hết ly =====
-- Lúc đếm sổ ly đang 0 nên không có dòng đếm. Ly trả về từ đơn là ly lẽ ra còn mà không thấy: sổ giữ 0, ghi thiếu.
select pg_temp.patch('trg_sale_before_weigh',
  'if c.id is null then return null; end if;',
  'if c.id is null then -- 0214
      if new.qty_delta <= 0 then return null; end if;
      insert into day_end_cups (day_end_id, product_id, fresh, frozen, left_qty, expected_qty) values (v_de, v_p, 0, 0, 0, 0) returning * into c;
    end if;');

-- ===== 4. Tách cơ sở test =====
alter table public.outlets add column if not exists is_test boolean not null default false;
comment on column public.outlets.is_test is '0214: cơ sở để test; chỉ chuyển kho với cơ sở test khác';
update public.outlets set is_test = true where name in ('Bếp test', 'Test - Hạ Long', 'Quầy Hồng Gai');

select pg_temp.patch('fn_transfer_targets', 'and o.id <> p_outlet', 'and o.id <> p_outlet and o.is_test = (select is_test from outlets where id = p_outlet)');
select pg_temp.patch('fn_send_transfer', '  if jsonb_typeof(v_lines) <> ''array''',
  '  if (select is_test from outlets where id = v_from) <> (select is_test from outlets where id = v_to) then
    raise exception ''Cơ sở test và cơ sở thật không chuyển hàng cho nhau, để kho thật không bị sai. Chọn nơi nhận khác.'' using errcode = ''P0001'';
  end if;
  if jsonb_typeof(v_lines) <> ''array''');
