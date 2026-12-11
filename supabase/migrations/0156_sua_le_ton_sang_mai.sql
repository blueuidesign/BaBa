-- 0156 · Sữa lẻ tồn sang ngày mai (Tùng 11/12 10:56, 11:00; thiết kế SL01, SL02)
-- "Phần chai dở mà hủy: thêm tùy chọn: tồn sang ngày mai. Vì hôm nay có thể không có khách mua mặt hàng đó"
-- "Sữa lẻ tồn tối đa 2 ngày, nếu xay hôm nay thì có thể để bán vào sáng ngày kia"
-- Xay ngày D (ghi ở Chai tồn ngày D) → bước Chai hủy ngày D+1 được chọn Tồn sang ngày mai → ngày D+2 chỉ còn Đổ thêm để bán hoặc Hủy.
-- Tồn sang ngày mai không trừ kho; phần đó phải ghi lại ở Sữa lẻ hôm nay (bước Chai tồn), giữ ngày xay gốc (made_date).

alter table public.day_end_leftover_uses drop constraint if exists day_end_leftover_uses_action_check;
alter table public.day_end_leftover_uses add constraint day_end_leftover_uses_action_check check (action in ('topup', 'discard', 'carry'));
alter table public.day_end_leftovers add column if not exists made_date date;
comment on column public.day_end_leftovers.made_date is 'Ngày xay của phần sữa lẻ (0156). null = ngày của bản cuối ngày. Phần tồn sang giữ ngày xay gốc.';

create or replace function public.fn_leftover_prev(p_outlet uuid, p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_date date := coalesce(p_date, public.vn_today());
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('from_day_end_id', x.day_end_id, 'date', x.business_date, 'product_id', x.product_id, 'ml', x.ml,
                     'made_date', coalesce(l.made_date, x.business_date),
                     'can_carry', coalesce(l.made_date, x.business_date) >= v_date - 1))
                     from public._leftover_prev(p_outlet, v_date) x
                     left join day_end_leftovers l on l.day_end_id = x.day_end_id and l.product_id = x.product_id), '[]'::jsonb);
end $$;

create or replace function public._post_day_end_leftovers(p_outlet uuid, p_date date, p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_miss text;
begin
  if exists (select 1 from jsonb_array_elements(coalesce(p->'leftovers', '[]'::jsonb)) x
              where coalesce((x->>'ml')::numeric, 0) < 0 or (x->>'ml')::numeric <> round((x->>'ml')::numeric) or coalesce((x->>'ml')::numeric, 0) > 5000) then
    raise exception 'Sữa lẻ ghi bằng số ml nguyên, từ 0 đến 5.000 ml' using errcode = 'P0001';
  end if;
  insert into day_end_leftovers (day_end_id, product_id, ml)
  select p_id, (x->>'product_id')::uuid, sum((x->>'ml')::int)
    from jsonb_array_elements(coalesce(p->'leftovers', '[]'::jsonb)) x
    join outlet_menu om on om.outlet_id = p_outlet and om.product_id = (x->>'product_id')::uuid
   where coalesce((x->>'ml')::int, 0) > 0
   group by (x->>'product_id')::uuid;

  -- Mỗi phần sữa lẻ hôm trước phải ghi là đổ thêm để bán, tồn sang ngày mai hoặc hủy
  select string_agg(coalesce(pr.short_name, pr.name) || ' ' || lp.ml || ' ml', ', ') into v_miss
    from public._leftover_prev(p_outlet, p_date) lp join products pr on pr.id = lp.product_id
   where not exists (select 1 from jsonb_array_elements(coalesce(p->'leftover_uses', '[]'::jsonb)) u
                      where (u->>'product_id')::uuid = lp.product_id and u->>'action' in ('topup', 'discard', 'carry'));
  if v_miss is not null then
    raise exception 'Còn sữa lẻ hôm trước chưa ghi: %. Ở bước Chai hủy, chọn Đã đổ thêm để bán, Tồn sang ngày mai hoặc Hủy cho từng phần.', v_miss using errcode = 'P0001';
  end if;
  insert into day_end_leftover_uses (day_end_id, from_day_end_id, product_id, ml, action)
  select p_id, lp.day_end_id, lp.product_id, lp.ml,
         (select u->>'action' from jsonb_array_elements(p->'leftover_uses') u where (u->>'product_id')::uuid = lp.product_id limit 1)
    from public._leftover_prev(p_outlet, p_date) lp;

  -- 0156: tồn sang ngày mai chỉ khi xay chưa quá 1 ngày trước (tồn tối đa 2 ngày), và phải ghi lại ở Sữa lẻ hôm nay
  select string_agg(coalesce(pr.short_name, pr.name), ', ') into v_miss
    from day_end_leftover_uses u join day_ends pd on pd.id = u.from_day_end_id
    left join day_end_leftovers pl on pl.day_end_id = u.from_day_end_id and pl.product_id = u.product_id
    join products pr on pr.id = u.product_id
   where u.day_end_id = p_id and u.action = 'carry' and coalesce(pl.made_date, pd.business_date) < p_date - 1;
  if v_miss is not null then
    raise exception 'Sữa lẻ % đã để 2 ngày, không tồn thêm được. Chọn Đã đổ thêm để bán hoặc Hủy.', v_miss using errcode = 'P0001';
  end if;
  select string_agg(coalesce(pr.short_name, pr.name), ', ') into v_miss
    from day_end_leftover_uses u join products pr on pr.id = u.product_id
   where u.day_end_id = p_id and u.action = 'carry'
     and not exists (select 1 from day_end_leftovers l where l.day_end_id = p_id and l.product_id = u.product_id);
  if v_miss is not null then
    raise exception 'Sữa lẻ % đã chọn Tồn sang ngày mai nhưng chưa ghi ở Sữa lẻ hôm nay (bước Chai tồn). Ghi số ml còn, hoặc đổi sang Hủy.', v_miss using errcode = 'P0001';
  end if;
  -- Phần tồn giữ ngày xay gốc
  update day_end_leftovers l set made_date = x.made
    from (select u.product_id, min(coalesce(pl.made_date, pd.business_date)) made
            from day_end_leftover_uses u join day_ends pd on pd.id = u.from_day_end_id
            left join day_end_leftovers pl on pl.day_end_id = u.from_day_end_id and pl.product_id = u.product_id
           where u.day_end_id = p_id and u.action = 'carry' group by u.product_id) x
   where l.day_end_id = p_id and l.product_id = x.product_id;

  -- Sữa lẻ hủy trừ nguyên liệu theo tỷ lệ với một chai 330 ml (Tùng 09/12 17:57): công thức một chai × ml ÷ 330.
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select p_outlet, public._stock_item(p_outlet, n.ingredient_id), -sum(n.qty), 'waste', 'day_ends', p_id, p_date
    from day_end_leftover_uses u
    cross join lateral (select ri.ingredient_id, ri.qty * u.ml / 330.0 as qty from recipe_items ri
                         where ri.recipe_id = public.current_recipe(u.product_id, p_date)
                        union all
                        select i.id, pd.cost_syrup_ml * u.ml / 330.0 from products pd join ingredients i on i.org_id = pd.org_id and i.code = 'syrup'
                         where pd.id = u.product_id and pd.cost_syrup_ml > 0) n
   where u.day_end_id = p_id and u.action = 'discard'
   group by public._stock_item(p_outlet, n.ingredient_id) having sum(n.qty) > 0;
end $$;
revoke all on function public._post_day_end_leftovers(uuid, date, uuid, jsonb) from public, anon, authenticated;

-- Sổ sữa lẻ: thêm số ml tồn sang ngày mai
create or replace function public.fn_leftover_book(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('date', d.business_date,
      'new_ml', coalesce((select sum(ml) from day_end_leftovers where day_end_id = d.id), 0),
      'topup_ml', coalesce((select sum(ml) from day_end_leftover_uses where day_end_id = d.id and action = 'topup'), 0),
      'discard_ml', coalesce((select sum(ml) from day_end_leftover_uses where day_end_id = d.id and action = 'discard'), 0),
      'carry_ml', coalesce((select sum(ml) from day_end_leftover_uses where day_end_id = d.id and action = 'carry'), 0),
      'items', coalesce((select jsonb_agg(jsonb_build_object('product_id', pr.id, 'name', pr.name, 'short_name', pr.short_name, 'new_ml', coalesce(l.ml, 0),
                  'topup_ml', coalesce(u.topup, 0), 'discard_ml', coalesce(u.discard, 0), 'carry_ml', coalesce(u.carry, 0)) order by pr.name)
                from products pr
                left join day_end_leftovers l on l.day_end_id = d.id and l.product_id = pr.id
                left join (select product_id, sum(ml) filter (where action = 'topup') topup, sum(ml) filter (where action = 'discard') discard,
                                  sum(ml) filter (where action = 'carry') carry
                             from day_end_leftover_uses where day_end_id = d.id group by product_id) u on u.product_id = pr.id
               where l.product_id is not null or u.product_id is not null), '[]'::jsonb),
      'by', public._person_label(d.created_by)) order by d.business_date desc)
    from day_ends d where d.outlet_id = p_outlet and d.status = 'active' and d.business_date between p_from and p_to), '[]'::jsonb);
end $$;
