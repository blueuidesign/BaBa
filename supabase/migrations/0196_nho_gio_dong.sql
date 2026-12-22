-- 0196 (việc 17 Hà nhắn, quy tắc 2; Tùng đồng ý 22/12/2026 21:46): nhớ giờ đong nguyên liệu.
-- Đong một lần từ 10:20. Đơn bán sau giờ đong không tính vào lệch, và tự trừ khỏi số vừa đong để ra tồn mang sang ngày mai.
-- Cách tính: bỏ các đơn đó khỏi "lẽ ra còn"; sổ chỉnh về số đong rồi các đơn đó (đã trừ kho lúc bán) tự trừ tiếp.
-- Đơn bán TRƯỚC giờ đong mà sau khi lưu mới ghi, sửa, hủy: số đong đã phản ánh rồi, nên chỉ sửa phần lệch của ngày đó, không đổi tồn mang sang.
-- Bản ghi cũ và app cũ không gửi giờ đong (weighed_at null): tính như trước.
alter table public.day_ends add column if not exists weighed_at timestamptz;
comment on column public.day_ends.weighed_at is '0196: giờ đong nguyên liệu. Đơn bán sau giờ này trừ vào số đã đong. null = bản cũ, coi như đong lúc lưu.';

-- Giờ bán của một đơn; bản hủy thì lấy giờ bán của đơn bị hủy
create or replace function public._sale_at(p_order uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce(r.placed_at, o.placed_at) from orders o left join orders r on r.id = o.reversal_of where o.id = p_order
$$;
revoke all on function public._sale_at(uuid) from public, anon, authenticated;

do $$
declare d text; n text;
begin
  -- Lần cân gần nhất: lấy giờ đong thật
  select pg_get_functiondef('public._last_weighs(uuid,date)'::regprocedure) into d;
  n := replace(d, 'd.business_date, d.created_at,', 'd.business_date, coalesce(d.weighed_at, d.created_at),');
  if n = d then raise exception 'không vá được _last_weighs (0196)'; end if;
  execute n;

  select pg_get_functiondef('public._weigh_calc(uuid,date,jsonb,jsonb,boolean)'::regprocedure) into d;
  n := replace(d, 'p_pending_waste boolean)', 'p_pending_waste boolean, p_at timestamp with time zone)');
  if n = d then raise exception 'không vá được _weigh_calc 1 (0196)'; end if; d := n;
  n := replace(d, 'sm.business_date = lw.business_date and sm.created_at > lw.at)', 'sm.business_date = lw.business_date and coalesce(case when sm.ref_table = ''orders'' then public._sale_at(sm.ref_id) end, sm.created_at) > lw.at)');
  if n = d then raise exception 'không vá được _weigh_calc 2 (0196)'; end if; d := n;
  n := replace(d, E'     where true\n', E'     where not (p_at is not null and sm.ref_table = ''orders'' and sm.business_date >= p_date and coalesce(public._sale_at(sm.ref_id), sm.created_at) > p_at) -- 0196: bán sau giờ đong\n');
  if n = d then raise exception 'không vá được _weigh_calc 3 (0196)'; end if;
  drop function public._weigh_calc(uuid, date, jsonb, jsonb, boolean);
  execute n;
  revoke all on function public._weigh_calc(uuid, date, jsonb, jsonb, boolean, timestamptz) from public, anon, authenticated;

  select pg_get_functiondef('public.fn_day_end_weigh_check(jsonb)'::regprocedure) into d;
  n := replace(d, 'coalesce(p->''weighs'', ''[]''::jsonb), true)', 'coalesce(p->''weighs'', ''[]''::jsonb), true, public._weigh_at(v_date, p->>''weighed_at''))');
  if n = d then raise exception 'không vá được fn_day_end_weigh_check (0196)'; end if;
  execute n;

  select pg_get_functiondef('public._post_day_end_weighs(uuid,date,uuid,jsonb,jsonb)'::regprocedure) into d;
  n := replace(d, 'p_lines, p_weighs, false)', 'p_lines, p_weighs, false, (select de.weighed_at from day_ends de where de.id = p_day_end))');
  if n = d then raise exception 'không vá được _post_day_end_weighs (0196)'; end if;
  execute n;

  select pg_get_functiondef('public.fn_post_day_end(jsonb)'::regprocedure) into d;
  n := replace(d, 'perform public._post_day_end_weighs(', 'if coalesce(jsonb_array_length(p->''weighs''), 0) > 0 then update day_ends set weighed_at = public._weigh_at(v_date, p->>''weighed_at'') where id = v_id; end if; -- 0196
  perform public._post_day_end_weighs(');
  if n = d then raise exception 'không vá được fn_post_day_end (0196)'; end if;
  execute n;

  -- Tồn kho: ly chia sẵn, chai tồn trừ dần theo đơn bán từ giờ đong
  select pg_get_functiondef('public.fn_stock_overview(uuid)'::regprocedure) into d;
  n := replace(d, 'od.created_at > w.created_at', 'od.placed_at > coalesce(w.weighed_at, w.created_at)');
  if n = d then raise exception 'không vá được fn_stock_overview 1 (0196)'; end if; d := n;
  n := replace(d, 'od.created_at > l.created_at', 'od.placed_at > coalesce(l.weighed_at, l.created_at)');
  if n = d then raise exception 'không vá được fn_stock_overview 2 (0196)'; end if; d := n;
  n := replace(d, '''at'', w.created_at)', '''at'', coalesce(w.weighed_at, w.created_at))');
  if n = d then raise exception 'không vá được fn_stock_overview 3 (0196)'; end if;
  execute n;

  -- Thẻ kho: sổ lúc cân không gồm đơn bán sau giờ đong
  select pg_get_functiondef('public.fn_stock_card(uuid,uuid,date)'::regprocedure) into d;
  n := replace(d, '''at'', d.created_at, ''by''', '''at'', coalesce(d.weighed_at, d.created_at), ''by''');
  if n = d then raise exception 'không vá được fn_stock_card 1 (0196)'; end if; d := n;
  n := replace(d, 'and not (m.reason = ''count_adjust'' and m.ref_table = ''day_ends'' and m.ref_id = d.id)', 'and not (m.reason = ''count_adjust'' and m.ref_table = ''day_ends'' and m.ref_id = d.id)
                            and not (d.weighed_at is not null and m.ref_table = ''orders'' and m.business_date = p_date and coalesce(public._sale_at(m.ref_id), m.created_at) > d.weighed_at)');
  if n = d then raise exception 'không vá được fn_stock_card 2 (0196)'; end if;
  execute n;
end $$;

-- Giờ đong app gửi lên: không trước ngày đang ghi, không ở tương lai (cho lệch đồng hồ 5 phút)
create or replace function public._weigh_at(p_date date, p_at text) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare v timestamptz := nullif(p_at, '')::timestamptz;
begin
  if v is null then return null; end if;
  if v > now() + interval '5 minutes' then raise exception 'Giờ đong % chưa tới. Sửa lại giờ đong.', to_char(v at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') using errcode = 'P0001'; end if;
  if (v at time zone 'Asia/Ho_Chi_Minh')::date < p_date then raise exception 'Giờ đong phải trong hoặc sau ngày %.', to_char(p_date, 'DD/MM') using errcode = 'P0001'; end if;
  return least(v, now());
end $$;
revoke all on function public._weigh_at(date, text) from public, anon, authenticated;

-- Đơn bán trước giờ đong mà ghi, sửa, hủy sau khi đã lưu: cộng trả lại sổ đúng phần đó và sửa phần lệch của ngày
create or replace function public.trg_sale_before_weigh() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_de uuid; v_at timestamptz; m record; q numeric;
begin
  select d.id, d.weighed_at into v_de, v_at from day_ends d
   where d.outlet_id = new.outlet_id and d.business_date = new.business_date and d.status = 'active' and d.weighed_at is not null;
  if v_de is null or coalesce(public._sale_at(new.ref_id), new.created_at) > v_at then return null; end if;
  select mp.raw_id, mp.factor into m from outlets o cross join lateral public._weigh_map(o.org_id) mp where o.id = new.outlet_id and mp.item_id = new.ingredient_id;
  if m.raw_id is null or not exists (select 1 from day_end_weighs w where w.day_end_id = v_de and w.ingredient_id = m.raw_id) then return null; end if;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  values (new.outlet_id, new.ingredient_id, -new.qty_delta, 'count_adjust', 'day_ends', v_de, new.business_date);
  q := round(new.qty_delta * m.factor, 1);
  update day_end_weighs w set expected_qty = w.expected_qty + q, diff_qty = w.diff_qty - q, used_qty = greatest(w.used_qty - q, 0), over = abs(w.diff_qty - q) > w.limit_qty
   where w.day_end_id = v_de and w.ingredient_id = m.raw_id;
  return null;
end $$;
drop trigger if exists sale_before_weigh on public.stock_movements;
create trigger sale_before_weigh after insert on public.stock_movements for each row when (new.ref_table = 'orders') execute function public.trg_sale_before_weigh();
