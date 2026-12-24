-- 0218: (1) lần cân đầu sau khi đặt kho về 0 là số khởi đầu (Tùng 24/12 16:22); (2) báo cáo có thêm ly chia sẵn (I2, HB05, Tùng 24/12 16:23).
-- (1) Đặt kho về 0 khi hộp còn hàng thì lần cân kế tiếp thừa đúng phần hàng cũ. Phần thừa đó không phải lệch: sổ vẫn chỉnh về số cân,
--     nhưng không vào lệch kho, hao hụt, vượt mức. Chỉ áp dụng từ 23/12/2026, báo cáo cũ giữ nguyên. Số đã cân, lẽ ra còn, lệch của dòng không đổi.

alter table public.day_end_weighs add column if not exists baseline boolean not null default false;
comment on column public.day_end_weighs.baseline is '0218: lần cân đầu sau khi đặt kho về 0, là số khởi đầu nên phần thừa không tính lệch kho';

-- Hàm trên production không giữ chú thích, nên chỗ vá phải là mã, không phải chú thích.
create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0218), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

-- Lần cân này có phải số khởi đầu không: phiếu kho gần nhất của nguyên liệu là phiếu đặt về 0, lập sau lần cân thật trước đó
create or replace function public._weigh_start(p_outlet uuid, p_date date, p_raw uuid, p_diff numeric, p_at timestamptz) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select p_diff > 0 and coalesce((
    select c.kind = 'reset' and c.business_date >= date '2026-12-23' and x.total = 0
           and c.counted_at > coalesce((select w.at from public._last_weighs(p_outlet, p_date) w where w.raw_id = p_raw), '-infinity'::timestamptz)
      from stock_counts c
      cross join lateral (select count(*) n, coalesce(sum(l.qty_actual), 0) total from stock_count_lines l where l.stock_count_id = c.id and public._dry_of(l.ingredient_id) = p_raw) x
     where c.outlet_id = p_outlet and x.n > 0 and c.business_date <= p_date and (p_at is null or c.counted_at <= p_at)
     order by c.counted_at desc limit 1), false)
$$;
revoke all on function public._weigh_start(uuid, date, uuid, numeric, timestamptz) from public, anon, authenticated;

select pg_temp.patch('_post_day_end_weighs',
  'd numeric; v_cups text;', 'd numeric; v_cups text; v_base boolean;',
  '    select e into x from jsonb_array_elements', E'    v_base := not c.estimated and public._weigh_start(p_outlet, p_date, c.ingredient_id, c.diff_qty, (select de.weighed_at from day_ends de where de.id = p_day_end)); -- 0218\n    if v_base then c.over := false; end if;\n    select e into x from jsonb_array_elements',
  'reason, note, basis, estimated, since_date, prev_qty, in_qty, other_qty)', 'reason, note, basis, estimated, since_date, prev_qty, in_qty, other_qty, baseline)',
  'c.prev_qty, c.in_qty, c.other_qty', 'c.prev_qty, c.in_qty, c.other_qty, v_base');

select pg_temp.patch('fn_day_end_weigh_check',
  '''over'', abs(c.net_qty - n.e) > c.limit_qty,', '''over'', abs(c.net_qty - n.e) > c.limit_qty and not b.baseline, ''baseline'', b.baseline,',
  'round(c.expected_qty - coalesce(g.qty, 0), 1) e) n)', 'round(c.expected_qty - coalesce(g.qty, 0), 1) e) n
                     cross join lateral (select not c.estimated and public._weigh_start(v_outlet, v_date, c.ingredient_id, c.net_qty - n.e, public._weigh_at(v_date, p->>''weighed_at'')) baseline) b)');

select pg_temp.patch('trg_sale_before_weigh', 'over = abs(w.diff_qty - q) > w.limit_qty', 'over = not w.baseline and abs(w.diff_qty - q) > w.limit_qty');

-- Phần chỉnh sổ của lần khởi đầu không vào lệch kho. Ly dư ngày đó cũng chia từ hàng chưa có trên sổ nên bỏ theo.
create or replace function public._no_loss_move(p_ref_table text, p_ref uuid, p_ing uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select (p_ref_table = 'stock_counts' and exists (select 1 from stock_counts c where c.id = p_ref and (c.kind = 'reset'
            or exists (select 1 from stock_count_lines l where l.stock_count_id = c.id and l.ingredient_id = p_ing and l.baseline))))
      or (p_ref_table = 'day_ends' and exists (select 1 from day_end_weighs w where w.day_end_id = p_ref and w.baseline
            and (w.ingredient_id = public._dry_of(p_ing)
                 or exists (select 1 from ingredients ci join day_end_cups dc on dc.product_id = ci.cup_of and dc.day_end_id = p_ref and dc.extra_qty > 0 where ci.id = p_ing))))
$$;

select pg_temp.patch('fn_stock_check',
  '''over'', w.over,', '''over'', w.over, ''baseline'', w.baseline,',
  '''money'', round(w.diff_qty * coalesce(', '''money'', case when w.baseline then 0 else 1 end * round(w.diff_qty * coalesce(');
select pg_temp.patch('fn_day_end_weigh_detail',
  '''over'', w.over,', '''over'', w.over, ''baseline'', w.baseline,',
  '''money'', round(w.diff_qty * coalesce(', '''money'', case when w.baseline then 0 else 1 end * round(w.diff_qty * coalesce(');
select pg_temp.patch('fn_weigh_trace',
  'hw.over, hw.estimated, hw.reason', 'hw.over, hw.baseline, hw.estimated, hw.reason',
  '''over'', w.over, ''estimated'', w.estimated,', '''over'', w.over, ''baseline'', w.baseline, ''estimated'', w.estimated,',
  '''money'', round(w.diff_qty * coalesce(', '''money'', case when w.baseline then 0 else 1 end * round(w.diff_qty * coalesce(');

-- Ngày đã ghi: hai chi nhánh đặt về 0 sáng 23/12, cân lại 24/12
update public.day_end_weighs w set baseline = true, over = false
  from public.day_ends d
 where d.id = w.day_end_id and d.status = 'active' and d.business_date >= date '2026-12-23' and w.basis = 'raw' and not w.estimated
   and public._weigh_start(d.outlet_id, d.business_date, w.ingredient_id, w.diff_qty, coalesce(d.weighed_at, d.created_at));

-- (2) Ly chia sẵn đếm lúc ghi cuối ngày, cho báo cáo ngày. Ly dư là chi nhánh tự chia thêm nên không tính lệch (0207).
create or replace function public.fn_day_end_cup_detail(p_day_end uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare v_outlet uuid; v_date date;
begin
  select outlet_id, business_date into v_outlet, v_date from day_ends where id = p_day_end;
  if auth.uid() is null or v_outlet is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.name, 'net', c.fresh + c.frozen + c.left_qty, 'expected', c.expected_qty,
             'short', c.short_qty, 'extra', c.extra_qty, 'reason', c.reason, 'money', round(-c.short_qty * coalesce(public._cup_unit_cost(p.id, v_date), 0))) order by c.short_qty desc, p.sort_order)
    from day_end_cups c join products p on p.id = c.product_id where c.day_end_id = p_day_end), '[]'::jsonb);
end $$;
revoke all on function public.fn_day_end_cup_detail(uuid) from public, anon;
grant execute on function public.fn_day_end_cup_detail(uuid) to authenticated;

select pg_temp.patch('fn_chain_overview', '''checked_in'', (select', '''cup_short'', (select coalesce(sum(c.short_qty), 0) from day_end_cups c join day_ends d on d.id = c.day_end_id
                        where d.outlet_id = o.id and d.status = ''active'' and d.business_date between p_from and p_to),
        ''checked_in'', (select');

select pg_temp.patch('fn_staff_month',
  'so as (select s.*,', 'cu as (select de.business_date, c.short_qty, c.reason, p.name, round(-c.short_qty * coalesce(public._cup_unit_cost(p.id, de.business_date), 0)) as vnd
            from de join day_end_cups c on c.day_end_id = de.id and c.short_qty > 0 join products p on p.id = c.product_id),
    so as (select s.*,',
  '''out_of_stock'', (select', '''cup_short'', coalesce((select sum(short_qty) from cu), 0),
      ''cup_vnd'', coalesce((select sum(vnd) from cu), 0),
      ''out_of_stock'', (select',
  'from w x group by x.business_date', 'from w x group by x.business_date
          union all
          select jsonb_build_object(''d'', x.business_date, ''kind'', ''cup'', ''at'', '''', ''title'', ''thiếu ly chia sẵn: '' || string_agg(x.name || '' '' || x.short_qty || '' ly'', '', '' order by x.name),
                   ''sub'', nullif(string_agg(distinct x.reason, '' · ''), ''''), ''link'', ''/bao-cao-ngay?o='' || p_outlet || ''&d='' || x.business_date)
            from cu x group by x.business_date');
