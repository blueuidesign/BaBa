-- 0125 · Sữa lẻ đếm theo ml (thiết kế CN07, CN08, CN14) và nút Đã xem ở Cần xử lý (thiết kế BK02)
-- Nguồn:
--   Hà 07/12, Tùng 08/12 10:38: sữa lẻ là sữa đã xay không đủ một chai, ghi lại để cho vào tủ lạnh mai dùng lại; hủy đi thì cũng ghi lại.
--   Tùng 08/12 13:49: không theo dõi cái chai đựng sữa lẻ, vẫn theo dõi lượng sữa; đổ thêm cho đầy để bán thì khi bán trừ vỏ chai đó.
--   Tùng 09/12 16:36: sữa lẻ ghi ở chỗ ghi hàng tồn cuối ngày (bước Chai tồn). Tùng 09/12 17:47: "Sữa lẻ đếm bằng ml. Cần làm nút đã xem".
-- Sữa lẻ chỉ là sổ ghi, không thêm dòng sổ kho: nguyên liệu đã trừ theo công thức lúc bán ly, chai bán ra trừ vỏ chai như mọi chai.
--   Hôm sau, ở bước Chai hủy, mỗi phần sữa lẻ hôm trước ghi là đã đổ thêm để bán hoặc hủy (thiết kế CN07).
-- Đã xem: chủ cơ sở bấm Đã xem một việc ở Cần xử lý thì việc đó xuống nhóm Đã xem, không còn đếm ở Trang chủ. Mỗi lần bấm là một dòng mới.

create table if not exists public.day_end_leftovers (
  day_end_id uuid not null references public.day_ends(id),
  product_id uuid not null references public.products(id),
  ml integer not null check (ml > 0 and ml <= 5000),
  primary key (day_end_id, product_id)
);
create table if not exists public.day_end_leftover_uses (
  day_end_id uuid not null references public.day_ends(id),
  from_day_end_id uuid not null references public.day_ends(id),
  product_id uuid not null references public.products(id),
  ml integer not null check (ml > 0),
  action text not null check (action in ('topup', 'discard')),
  primary key (day_end_id, from_day_end_id, product_id)
);
alter table public.day_end_leftovers enable row level security;
alter table public.day_end_leftover_uses enable row level security;
create policy day_end_leftovers_read on public.day_end_leftovers for select to authenticated
  using (exists (select 1 from public.day_ends d where d.id = day_end_id and public.can_access_outlet(d.outlet_id)));
create policy day_end_leftover_uses_read on public.day_end_leftover_uses for select to authenticated
  using (exists (select 1 from public.day_ends d where d.id = day_end_id and public.can_access_outlet(d.outlet_id)));

-- Sữa lẻ còn chờ xử lý của một ngày: sữa lẻ ghi ở bản cuối ngày còn hiệu lực gần nhất trước ngày đó
create or replace function public._leftover_prev(p_outlet uuid, p_date date) returns table (day_end_id uuid, business_date date, product_id uuid, ml integer)
language sql stable security definer set search_path = public as $$
  select d.id, d.business_date, l.product_id, l.ml
    from (select id, business_date from day_ends where outlet_id = p_outlet and status = 'active' and business_date < p_date
           order by business_date desc limit 1) d
    join day_end_leftovers l on l.day_end_id = d.id
$$;
revoke all on function public._leftover_prev(uuid, date) from public, anon, authenticated;

-- Màn Ghi cuối ngày đọc sữa lẻ hôm trước để hỏi đổ thêm hay hủy
create or replace function public.fn_leftover_prev(p_outlet uuid, p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('from_day_end_id', x.day_end_id, 'date', x.business_date, 'product_id', x.product_id, 'ml', x.ml))
                     from public._leftover_prev(p_outlet, coalesce(p_date, public.vn_today())) x), '[]'::jsonb);
end $$;
revoke all on function public.fn_leftover_prev(uuid, date) from public, anon;
grant execute on function public.fn_leftover_prev(uuid, date) to authenticated;

-- Ghi sữa lẻ cùng bản cuối ngày. p.leftovers [{product_id, ml}], p.leftover_uses [{product_id, action}]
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

  -- Mỗi phần sữa lẻ hôm trước phải ghi là đổ thêm để bán hoặc hủy
  select string_agg(coalesce(pr.short_name, pr.name) || ' ' || lp.ml || ' ml', ', ') into v_miss
    from public._leftover_prev(p_outlet, p_date) lp join products pr on pr.id = lp.product_id
   where not exists (select 1 from jsonb_array_elements(coalesce(p->'leftover_uses', '[]'::jsonb)) u
                      where (u->>'product_id')::uuid = lp.product_id and u->>'action' in ('topup', 'discard'));
  if v_miss is not null then
    raise exception 'Còn sữa lẻ hôm trước chưa ghi: %. Ở bước Chai hủy, chọn Đã đổ thêm để bán hoặc Hủy cho từng phần.', v_miss using errcode = 'P0001';
  end if;
  insert into day_end_leftover_uses (day_end_id, from_day_end_id, product_id, ml, action)
  select p_id, lp.day_end_id, lp.product_id, lp.ml,
         (select u->>'action' from jsonb_array_elements(p->'leftover_uses') u where (u->>'product_id')::uuid = lp.product_id limit 1)
    from public._leftover_prev(p_outlet, p_date) lp;
end $$;
revoke all on function public._post_day_end_leftovers(uuid, date, uuid, jsonb) from public, anon, authenticated;

-- Sổ sữa lẻ (thiết kế CN14): mỗi ngày có ghi cuối ngày: dư mới, đổ thêm bán, hủy, còn; kèm chi tiết theo món
create or replace function public.fn_leftover_book(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('date', d.business_date,
      'new_ml', coalesce((select sum(ml) from day_end_leftovers where day_end_id = d.id), 0),
      'topup_ml', coalesce((select sum(ml) from day_end_leftover_uses where day_end_id = d.id and action = 'topup'), 0),
      'discard_ml', coalesce((select sum(ml) from day_end_leftover_uses where day_end_id = d.id and action = 'discard'), 0),
      'items', coalesce((select jsonb_agg(jsonb_build_object('product_id', pr.id, 'name', pr.name, 'short_name', pr.short_name, 'new_ml', coalesce(l.ml, 0),
                  'topup_ml', coalesce(u.topup, 0), 'discard_ml', coalesce(u.discard, 0)) order by pr.name)
                from products pr
                left join day_end_leftovers l on l.day_end_id = d.id and l.product_id = pr.id
                left join (select product_id, sum(ml) filter (where action = 'topup') topup, sum(ml) filter (where action = 'discard') discard
                             from day_end_leftover_uses where day_end_id = d.id group by product_id) u on u.product_id = pr.id
               where l.product_id is not null or u.product_id is not null), '[]'::jsonb),
      'by', public._person_label(d.created_by)) order by d.business_date desc)
    from day_ends d where d.outlet_id = p_outlet and d.status = 'active' and d.business_date between p_from and p_to), '[]'::jsonb);
end $$;
revoke all on function public.fn_leftover_book(uuid, date, date) from public, anon;
grant execute on function public.fn_leftover_book(uuid, date, date) to authenticated;

-- ===== Đã xem ở Cần xử lý =====
create table if not exists public.attention_seen_events (
  id bigint generated always as identity primary key,
  outlet_id uuid not null references public.outlets(id),
  item_key text not null,
  seen boolean not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists attention_seen_key on public.attention_seen_events (item_key, id desc);
alter table public.attention_seen_events enable row level security;
create policy attention_seen_read on public.attention_seen_events for select to authenticated using (public.can_access_outlet(outlet_id));

-- Chủ cơ sở bấm Đã xem (seen = true) hoặc Bỏ đã xem (seen = false). Khóa việc lấy từ fn_attention.
create or replace function public.fn_mark_attention(p_outlet uuid, p_key text, p_seen boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_manage_outlet(p_outlet) then
    raise exception 'Chỉ chủ cơ sở bấm Đã xem được' using errcode = '42501';
  end if;
  if coalesce(btrim(p_key), '') = '' then raise exception 'Thiếu mã việc. Tải lại màn Cần xử lý rồi bấm lần nữa.'; end if;
  insert into attention_seen_events (outlet_id, item_key, seen, created_by) values (p_outlet, left(p_key, 64), coalesce(p_seen, true), auth.uid());
  return jsonb_build_object('key', p_key, 'seen', coalesce(p_seen, true));
end $$;
revoke all on function public.fn_mark_attention(uuid, text, boolean) from public, anon;
grant execute on function public.fn_mark_attention(uuid, text, boolean) to authenticated;

do $mig$
declare d text; n text;
begin
  -- Ghi cuối ngày: lưu sữa lẻ cùng lúc với số cân
  d := pg_get_functiondef('public.fn_post_day_end(jsonb)'::regprocedure);
  if position('_post_day_end_leftovers' in d) = 0 then
    n := replace(d, $r$  perform public._post_day_end_weighs(v_outlet, v_date, v_id,$r$,
                    $r$  perform public._post_day_end_leftovers(v_outlet, v_date, v_id, p);
  perform public._post_day_end_weighs(v_outlet, v_date, v_id,$r$);
    if n = d then raise exception 'không vá được fn_post_day_end'; end if;
    execute n;
  end if;

  -- Cần xử lý: mỗi việc có khóa ổn định và trạng thái Đã xem; việc đã xem xếp cuối
  d := pg_get_functiondef('public.fn_attention(date)'::regprocedure);
  if position('attention_seen_events' in d) = 0 then
    n := replace(d, $r$  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'level', level, 'outlet_id', outlet_id, 'outlet', outlet, 'title', title, 'sub', sub, 'link', link, 'at', at)
           order by level desc, at), '[]'::jsonb) into v_out from items;$r$,
    $r$  select coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'level', i.level, 'outlet_id', i.outlet_id, 'outlet', i.outlet, 'title', i.title, 'sub', i.sub, 'link', i.link, 'at', i.at,
             'key', k.key, 'seen', coalesce(s.seen, false), 'seen_by', case when s.seen then public._person_label(s.created_by) end, 'seen_at', case when s.seen then s.created_at end)
           order by coalesce(s.seen, false), i.level desc, i.at), '[]'::jsonb) into v_out
    from items i
    cross join lateral (select md5(i.kind || '|' || i.outlet_id || '|' || i.title || '|' || coalesce(i.link, '')) as key) k
    left join lateral (select e.seen, e.created_by, e.created_at from attention_seen_events e where e.item_key = k.key order by e.id desc limit 1) s on true;$r$);
    if n = d then raise exception 'không vá được fn_attention'; end if;
    execute n;
  end if;
end $mig$;
