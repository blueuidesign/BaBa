-- 0193 · Nấu nước đường: kế hoạch → Đã nấu → kiểm phần còn dư và nguyên liệu còn lại (thiết kế HN08–HN09, ND01–ND05, VD01, KN01).
-- Vì sao: Tùng 22/12/2026 14:31 "ở đó cũng kiểm nước đường còn dư luôn ... Hoa nhài và đường thốt nốt sẽ kiểm ở mỗi lần nấu đường luôn. Còn muối hồng thì bỏ luôn khỏi kiểm";
--   14:54 "Ghi cuối ngày không còn kiểm nước đường nữa ... Màn 1 là kế hoạch nấu -> bấm nút đã nấu -> ghi lượng còn dư từ trước và ghi lượng nấu được.
--   Áp dụng cho cả chi nhánh và bếp ... có báo lượng lệch, cần chú ý nhưng vẫn cho ghi và note vào vấn đề nếu lệch trên 10%"; 20:58 "Sau đó làm nhé" (duyệt cả X1–X4).
-- Cách làm:
--   * syrup_cooks: một lần nấu. planned (đang nấu, chưa đụng kho) → done, hoặc cancelled; hoàn tác thì reversed. Mỗi cơ sở chỉ một kế hoạch đang chạy.
--   * syrup_cook_checks: ba dòng mỗi lần nấu (nước đường còn dư, đường thốt nốt, hoa nhài): lẽ ra còn, kiểm được, lệch, đã dùng, mức cho qua, vượt mức.
--   * Đã nấu: chỉnh sổ nước đường về số còn dư (count_adjust), ghi mẻ như 0120 (fn_post_syrup), chỉnh sổ nguyên liệu về số cân. Mọi dòng sổ gắn production_batches của mẻ
--     nên Hoàn tác đảo đủ một lần.
--   * Mức cho qua (X1, X3) = max(diff_pct% lượng đã dùng từ lần kiểm trước, diff_min_g). Lần đầu chỉ lấy mốc (X4, baseline). Sổ không đủ cho mẻ (chưa ghi hàng vào) thì
--     không coi là lệch (no_stock). Hai trường hợp này vẫn chỉnh sổ nhưng không vào Hao hụt, không vào Cần xử lý. Lệch không bao giờ chặn lưu.
--   * Ghi cuối ngày: ingredients.day_end_weigh = false cho syrup, đường thốt nốt, hoa nhài, muối hồng.
-- Tương thích ngược: app cũ gọi fn_post_syrup vẫn ghi mẻ được; app cũ gửi số cân 4 loại này lúc ghi cuối ngày thì máy chủ bỏ qua, không lỗi.
-- Kiểm thử: tests/db/t_93_nau_kiem_nuoc_duong.sql

-- 1. Bảng
create table if not exists public.syrup_cooks (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  client_id uuid unique,
  status text not null default 'planned' check (status in ('planned', 'done', 'cancelled', 'reversed')),
  planned_ml numeric not null check (planned_ml > 0),
  cooked_ml numeric check (cooked_ml > 0),
  batch_id uuid unique references public.production_batches(id),
  business_date date,
  sold_cups int,
  note text,
  end_seq bigint,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  finished_by uuid,
  finished_at timestamptz,
  check (status not in ('done', 'reversed') or (batch_id is not null and cooked_ml is not null and business_date is not null and finished_at is not null))
);
comment on table public.syrup_cooks is '0193: lần nấu nước đường. planned = đang nấu, chưa đụng kho; done = đã nấu và đã kiểm; end_seq = dòng sổ kho cuối cùng của lần nấu, mốc cho lần kiểm sau.';
create unique index if not exists syrup_cooks_one_plan on public.syrup_cooks (outlet_id) where status = 'planned';
create index if not exists syrup_cooks_outlet_date on public.syrup_cooks (outlet_id, business_date);
alter table public.syrup_cooks enable row level security;
drop policy if exists syrup_cooks_read on public.syrup_cooks;
create policy syrup_cooks_read on public.syrup_cooks for select to authenticated using (public.can_access_outlet(outlet_id));
revoke all on public.syrup_cooks from anon, authenticated;
grant select on public.syrup_cooks to authenticated;

create table if not exists public.syrup_cook_checks (
  cook_id uuid not null references public.syrup_cooks(id),
  ingredient_id uuid not null references public.ingredients(id),
  is_syrup boolean not null default false,
  prev_qty numeric,
  expected_qty numeric not null,
  net_qty numeric not null check (net_qty >= 0),
  diff_qty numeric not null,
  used_qty numeric not null default 0,
  limit_qty numeric not null default 0,
  recipe_qty numeric,
  baseline boolean not null default false,
  no_stock boolean not null default false,
  over boolean not null default false,
  parts jsonb not null default '[]'::jsonb,
  primary key (cook_id, ingredient_id)
);
comment on table public.syrup_cook_checks is '0193: số kiểm mỗi lần nấu nước đường. baseline = lần kiểm đầu, chỉ lấy mốc; no_stock = sổ không đủ, chưa ghi hàng vào; hai loại này không tính là lệch.';
alter table public.syrup_cook_checks enable row level security;
drop policy if exists syrup_cook_checks_read on public.syrup_cook_checks;
create policy syrup_cook_checks_read on public.syrup_cook_checks for select to authenticated
  using (exists (select 1 from syrup_cooks c where c.id = syrup_cook_checks.cook_id and public.can_access_outlet(c.outlet_id)));
revoke all on public.syrup_cook_checks from anon, authenticated;
grant select on public.syrup_cook_checks to authenticated;

-- 2. Ghi cuối ngày không kiểm bốn loại này nữa
alter table public.ingredients add column if not exists day_end_weigh boolean not null default true;
comment on column public.ingredients.day_end_weigh is '0193: false = không cân ở Ghi cuối ngày (nước đường, đường thốt nốt, hoa nhài kiểm khi nấu nước đường; muối hồng không kiểm).';
update public.ingredients set day_end_weigh = false where code in ('syrup', 'thot_not', 'nhai', 'muoi_hong') and cooked_of is null and soaked_of is null and frozen_of is null;

do $$
declare d text; n text;
begin
  select pg_get_functiondef('public._weigh_items(uuid,date)'::regprocedure) into d;
  n := replace(d, 'r.status = ''active'' and r.cooked_of is null', 'r.status = ''active'' and r.day_end_weigh and r.cooked_of is null');
  if n = d then raise exception 'không vá được _weigh_items (0193)'; end if;
  execute n;
end $$;

-- 3. Số trên sổ của một mặt hàng ở một cơ sở, và lượng đã dùng sau mốc p_seq.
--   Đã dùng = mọi dòng ra (bán, hủy, giao đi, nấu) trừ phần hoàn lại; không tính hàng vào, chỉnh theo số đếm, mẻ đã hoàn tác.
create or replace function public._syrup_book(p_outlet uuid, p_item uuid, p_seq bigint, p_syrup boolean)
returns table(book numeric, used numeric, sold numeric, sent numeric)
language sql stable security definer set search_path = public as $$
  with m as (
    select sm.*, coalesce(sm.server_seq > p_seq, false) after_prev
      from stock_movements sm where sm.outlet_id = p_outlet and sm.ingredient_id = p_item
  ), u as (
    select * from m where after_prev
       and reason not in ('count_adjust', 'purchase', 'transfer_in', 'transfer_adjust', 'batch_in')
       and coalesce(ref_table, '') not in ('purchases', 'stock_counts')
       and not (coalesce(ref_table, '') = 'production_batches'
                and (p_syrup or exists (select 1 from production_batches b where b.id = m.ref_id and b.status = 'reversed')))
  )
  select coalesce((select sum(qty_delta) from m), 0),
         greatest(0, coalesce((select -sum(qty_delta) from u), 0)),
         greatest(0, coalesce((select -sum(qty_delta) from u where ref_table = 'orders'), 0)),
         greatest(0, coalesce((select -sum(qty_delta) from u where ref_table = 'stock_transfers'), 0))
$$;
revoke all on function public._syrup_book(uuid, uuid, bigint, boolean) from public, anon, authenticated;

-- Lần nấu đã kiểm gần nhất còn hiệu lực
create or replace function public._syrup_last(p_outlet uuid) returns public.syrup_cooks
language sql stable security definer set search_path = public as $$
  select c.* from syrup_cooks c where c.outlet_id = p_outlet and c.status = 'done' order by c.end_seq desc limit 1
$$;
revoke all on function public._syrup_last(uuid) from public, anon, authenticated;

-- 4. Dữ liệu cho màn Nấu nước đường
create or replace function public.fn_syrup_state(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o outlets; br batch_recipes; sy ingredients; lc syrup_cooks; b record; v_pct numeric; v_min numeric; ks org_kitchen_settings; v_avg numeric; v_today date := public.vn_today();
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  select * into o from outlets where id = p_outlet;
  select * into ks from org_kitchen_settings where org_id = o.org_id;
  v_pct := coalesce(ks.diff_pct, 10); v_min := coalesce(ks.diff_min_g, 3);
  select * into sy from ingredients where org_id = o.org_id and code = 'syrup';
  select * into br from batch_recipes where output_ingredient_id = sy.id and status = 'approved' order by version desc limit 1;
  lc := public._syrup_last(p_outlet);
  select * into b from public._syrup_book(p_outlet, sy.id, lc.end_seq, true);
  -- Trung bình mỗi ngày trong 7 ngày trước hôm nay (chia đủ 7 ngày): chi nhánh bán, bếp giao đi
  select greatest(0, -coalesce(sum(m.qty_delta), 0)) / 7 into v_avg from stock_movements m
   where m.outlet_id = p_outlet and m.ingredient_id = sy.id and m.business_date between v_today - 7 and v_today - 1 and m.ref_table in ('orders', 'stock_transfers')
     and m.reason not in ('transfer_in', 'transfer_adjust');
  return jsonb_build_object(
    'kitchen', o.model = 'KITCHEN', 'pct', v_pct, 'min', v_min, 'avg_day', round(v_avg),
    'bottle', jsonb_build_object('ml', coalesce(ks.syrup_bottle_ml, 360), 'tare_g', coalesce(ks.syrup_bottle_tare_g, 19.9), 'net_g', coalesce(ks.syrup_bottle_net_g, 400)),
    'plan', (select jsonb_build_object('id', c.id, 'ml', c.planned_ml, 'at', c.created_at, 'by', public._person_label(c.created_by)) from syrup_cooks c where c.outlet_id = p_outlet and c.status = 'planned'),
    'recipe_ml', br.output_qty,
    'syrup', jsonb_build_object('book', round(b.book, 1), 'used', round(b.used, 1), 'sold', round(b.sold, 1), 'sent', round(b.sent, 1)),
    'last', case when lc.id is not null then jsonb_build_object('at', lc.finished_at,
        'after_ml', lc.cooked_ml + (select k.net_qty from syrup_cook_checks k where k.cook_id = lc.id and k.is_syrup),
        'cups', (select coalesce(sum(ol.qty), 0) from orders od join order_lines ol on ol.order_id = od.id where od.outlet_id = p_outlet and od.status = 'active' and od.created_at > lc.finished_at)) end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', i.id, 'name', i.name, 'unit', i.unit, 'qty', bi.qty, 'book', round(k.book, 1), 'used', round(k.used, 1),
                'first', lc.id is null or not exists (select 1 from syrup_cook_checks x where x.cook_id = lc.id and x.ingredient_id = i.id)) order by bi.qty desc)
              from batch_recipe_items bi join ingredients i on i.id = bi.ingredient_id
              cross join lateral public._syrup_book(p_outlet, i.id, lc.end_seq, false) k
             where bi.batch_recipe_id = br.id), '[]'::jsonb));
end $$;

-- 5. Lưu kế hoạch (tạo mới hoặc sửa số ml của kế hoạch đang chạy). Không đụng sổ kho.
create or replace function public.fn_save_syrup_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_outlet uuid := (p->>'outlet_id')::uuid; v_ml numeric := (p->>'ml')::numeric; v_client uuid := nullif(p->>'client_id', '')::uuid; v_id uuid;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from syrup_cooks where client_id = v_client and outlet_id = v_outlet;
    if found and exists (select 1 from syrup_cooks where id = v_id and status <> 'planned') then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_ml is null or v_ml <= 0 then raise exception 'Số ml dự tính phải lớn hơn 0' using errcode = 'P0001'; end if;
  if v_ml > 20000 then raise exception 'Số ml quá lớn, kiểm tra lại (tối đa 20.000 ml một lần)' using errcode = 'P0001'; end if;
  insert into syrup_cooks (outlet_id, client_id, planned_ml) values (v_outlet, v_client, v_ml)
  on conflict (outlet_id) where status = 'planned' do update set planned_ml = excluded.planned_ml
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.fn_cancel_syrup_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c syrup_cooks;
begin
  select * into c from syrup_cooks where id = (p->>'id')::uuid for update;
  if c.id is null or auth.uid() is null or not public.can_access_outlet(c.outlet_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if c.status = 'cancelled' then return jsonb_build_object('id', c.id, 'duplicate', true); end if;
  if c.status <> 'planned' then raise exception 'Lần nấu này đã ghi xong nên không bỏ được. Muốn bỏ thì hoàn tác ở Lịch sử nước đường.' using errcode = 'P0001'; end if;
  update syrup_cooks set status = 'cancelled', finished_by = auth.uid(), finished_at = now() where id = c.id;
  return jsonb_build_object('id', c.id);
end $$;

-- 6. Đã nấu: {id, left_ml, left_parts, cooked_ml, items: [{ingredient_id, net, parts}], note}
create or replace function public.fn_finish_syrup_cook(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c syrup_cooks; lc syrup_cooks; v_left numeric := (p->>'left_ml')::numeric; v_ml numeric := (p->>'cooked_ml')::numeric;
  v_org uuid; v_syrup uuid; v_pct numeric; v_min numeric; b record; ri record; e jsonb; v_net numeric; v_batch uuid; v_date date := public.vn_today(); v_cups int; v_first boolean; v_prev numeric; v_need numeric;
begin
  select * into c from syrup_cooks where id = (p->>'id')::uuid for update;
  if c.id is null or auth.uid() is null or not public.can_access_outlet(c.outlet_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if c.status in ('done', 'reversed') then return jsonb_build_object('id', c.id, 'duplicate', true); end if;
  if c.status = 'cancelled' then raise exception 'Kế hoạch nấu này đã bỏ. Lên kế hoạch lại rồi ghi.' using errcode = 'P0001'; end if;
  if v_left is null or v_left < 0 then raise exception 'Chưa ghi nước đường còn dư từ trước (hết thì ghi 0)' using errcode = 'P0001'; end if;
  if v_ml is null or v_ml <= 0 then raise exception 'Số ml nấu ra phải lớn hơn 0' using errcode = 'P0001'; end if;
  select org_id into v_org from outlets where id = c.outlet_id;
  select id into v_syrup from ingredients where org_id = v_org and code = 'syrup';
  select coalesce(max(s.diff_pct), 10), coalesce(max(s.diff_min_g), 3) into v_pct, v_min from org_kitchen_settings s where s.org_id = v_org;
  lc := public._syrup_last(c.outlet_id);
  v_first := lc.id is null;
  select coalesce(sum(ol.qty), 0) into v_cups from orders od join order_lines ol on ol.order_id = od.id
   where not v_first and od.outlet_id = c.outlet_id and od.status = 'active' and od.created_at > lc.finished_at;

  -- Phần nước đường còn dư: kiểm trước khi cộng mẻ mới
  select * into b from public._syrup_book(c.outlet_id, v_syrup, lc.end_seq, true);
  select lc.cooked_ml + k.net_qty into v_prev from syrup_cook_checks k where k.cook_id = lc.id and k.is_syrup;
  insert into syrup_cook_checks (cook_id, ingredient_id, is_syrup, prev_qty, expected_qty, net_qty, diff_qty, used_qty, limit_qty, baseline, no_stock, parts)
  values (c.id, v_syrup, true, v_prev, round(b.book, 1), round(v_left, 1), round(v_left, 1) - round(b.book, 1), round(b.used, 1),
          round(greatest(b.used * v_pct / 100, v_min), 1), v_first, not v_first and b.book < 0, coalesce(p->'left_parts', '[]'::jsonb));

  v_batch := (public.fn_post_syrup(jsonb_build_object('outlet_id', c.outlet_id, 'ml', v_ml, 'client_id', c.id)) ->> 'id')::uuid;
  if v_left <> b.book then
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
    values (c.outlet_id, v_syrup, v_left - b.book, 'count_adjust', 'production_batches', v_batch, v_date);
  end if;

  -- Nguyên liệu còn lại sau khi nấu: sổ đã trừ mẻ này theo công thức
  for ri in
    select i.id, i.name, round(bi.qty * v_ml / br.output_qty, 2) need
      from production_batches pb join batch_recipes br on br.id = pb.batch_recipe_id join batch_recipe_items bi on bi.batch_recipe_id = br.id join ingredients i on i.id = bi.ingredient_id
     where pb.id = v_batch
  loop
    select x into e from jsonb_array_elements(coalesce(p->'items', '[]'::jsonb)) x where (x->>'ingredient_id')::uuid = ri.id limit 1;
    v_net := (e->>'net')::numeric; v_need := ri.need;
    if v_net is null then raise exception 'Chưa cân % còn lại. Cân hoặc bấm Hết rồi lưu.', ri.name using errcode = 'P0001'; end if;
    if v_net < 0 then raise exception 'Số cân % không được âm', ri.name using errcode = 'P0001'; end if;
    select * into b from public._syrup_book(c.outlet_id, ri.id, lc.end_seq, false);
    select k.net_qty into v_prev from syrup_cook_checks k where k.cook_id = lc.id and k.ingredient_id = ri.id;
    insert into syrup_cook_checks (cook_id, ingredient_id, prev_qty, expected_qty, net_qty, diff_qty, used_qty, limit_qty, recipe_qty, baseline, no_stock, parts)
    values (c.id, ri.id, v_prev, round(b.book, 1), round(v_net, 1), round(v_net, 1) - round(b.book, 1), round(b.used, 1),
            round(greatest(b.used * v_pct / 100, v_min), 1), v_need, v_prev is null, v_prev is not null and b.book < 0, coalesce(e->'parts', '[]'::jsonb));
    if v_net <> b.book then
      insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
      values (c.outlet_id, ri.id, v_net - b.book, 'count_adjust', 'production_batches', v_batch, v_date);
    end if;
  end loop;

  update syrup_cook_checks set over = abs(diff_qty) > limit_qty where cook_id = c.id and not baseline and not no_stock;
  update syrup_cooks set status = 'done', cooked_ml = v_ml, batch_id = v_batch, business_date = v_date, sold_cups = case when v_first then null else v_cups end,
         note = left(nullif(btrim(coalesce(p->>'note', '')), ''), 200), finished_by = auth.uid(), finished_at = now(),
         end_seq = (select max(server_seq) from stock_movements where ref_table = 'production_batches' and ref_id = v_batch)
   where id = c.id;
  return jsonb_build_object('id', c.id, 'batch_id', v_batch, 'over', (select count(*) from syrup_cook_checks k where k.cook_id = c.id and k.over));
end $$;

-- 7. Hoàn tác mẻ (0120) thêm phần chỉnh sổ khi kiểm. Phải hoàn tác từ lần mới nhất, vì lần kiểm sau đã lấy số của lần trước làm mốc.
create or replace function public.fn_reverse_syrup(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := (p->>'id')::uuid; v_reason text := btrim(coalesce(p->>'reason', '')); b production_batches; v_seq bigint; lc syrup_cooks;
begin
  select * into b from production_batches where id = v_id for update;
  if not found or auth.uid() is null or not public.can_access_outlet(b.outlet_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if b.status = 'reversed' then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  if v_reason = '' then raise exception 'Cần ghi lý do hoàn tác' using errcode = 'P0001'; end if;
  if b.created_by <> auth.uid() and not public.can_manage_outlet(b.outlet_id) then raise exception 'Chỉ người ghi hoặc chủ cơ sở hoàn tác được' using errcode = '42501'; end if;
  select max(server_seq) into v_seq from stock_movements where ref_table = 'production_batches' and ref_id = v_id;
  lc := public._syrup_last(b.outlet_id);
  if lc.id is not null and lc.batch_id is distinct from v_id and lc.end_seq > v_seq then
    raise exception 'Sau lần nấu này đã có lần nấu khác kiểm lại kho. Hoàn tác lần nấu mới nhất trước.' using errcode = 'P0001';
  end if;
  update production_batches set status = 'reversed', reversal_reason = v_reason where id = v_id;
  update syrup_cooks set status = 'reversed' where batch_id = v_id;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select outlet_id, ingredient_id, -qty_delta, 'reversal', 'production_batches', v_id, public.vn_today()
    from stock_movements where ref_table = 'production_batches' and ref_id = v_id and reason in ('batch_use', 'batch_in', 'count_adjust');
  return jsonb_build_object('id', v_id);
end $$;

-- 8. Lịch sử nước đường: từng lần nấu trong kỳ, kể cả mẻ ghi bằng app cũ (không có số kiểm)
create or replace function public.fn_syrup_history(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception 'Khoảng ngày không hợp lệ (tối đa 62 ngày)' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'kitchen', (select model = 'KITCHEN' from outlets where id = p_outlet),
    'out_ml', (select greatest(0, -coalesce(sum(m.qty_delta), 0)) from stock_movements m join ingredients i on i.id = m.ingredient_id and i.code = 'syrup'
                where m.outlet_id = p_outlet and m.business_date between p_from and p_to
                  and m.ref_table = (select case when o.model = 'KITCHEN' then 'stock_transfers' else 'orders' end from outlets o where o.id = p_outlet)
                  and m.reason not in ('transfer_in', 'transfer_adjust')),
    'cooks', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'at', coalesce(c.finished_at, b.created_at), 'date', b.business_date, 'ml', coalesce(b.output_qty, b.batch_count * br.output_qty),
                 'planned_ml', c.planned_ml, 'by', public._person_label(b.created_by), 'status', b.status, 'reason', b.reversal_reason, 'note', c.note, 'cups', c.sold_cups,
                 'can_undo', b.status = 'active' and (b.created_by = auth.uid() or public.can_manage_outlet(p_outlet)),
                 'checks', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'syrup', k.is_syrup, 'prev', k.prev_qty, 'expected', k.expected_qty, 'net', k.net_qty, 'diff', k.diff_qty,
                              'used', k.used_qty, 'recipe', k.recipe_qty, 'baseline', k.baseline, 'no_stock', k.no_stock, 'over', k.over) order by k.is_syrup desc, k.recipe_qty desc)
                            from syrup_cook_checks k join ingredients i on i.id = k.ingredient_id where k.cook_id = c.id), '[]'::jsonb)) order by b.created_at desc, b.server_seq desc)
               from production_batches b join batch_recipes br on br.id = b.batch_recipe_id join ingredients s on s.id = br.output_ingredient_id and s.code = 'syrup'
               left join syrup_cooks c on c.batch_id = b.id
              where b.outlet_id = p_outlet and b.business_date between p_from and p_to), '[]'::jsonb));
end $$;

revoke all on function public.fn_syrup_state(uuid), public.fn_save_syrup_plan(jsonb), public.fn_cancel_syrup_plan(jsonb), public.fn_finish_syrup_cook(jsonb),
  public.fn_reverse_syrup(jsonb), public.fn_syrup_history(uuid, date, date) from public, anon;
grant execute on function public.fn_syrup_state(uuid), public.fn_save_syrup_plan(jsonb), public.fn_cancel_syrup_plan(jsonb), public.fn_finish_syrup_cook(jsonb),
  public.fn_reverse_syrup(jsonb), public.fn_syrup_history(uuid, date, date) to authenticated;

-- 9. Phần lệch vào Hao hụt (loại "syrup"), và Cần xử lý khi vượt mức
do $$
declare d text; n text;
begin
  select pg_get_functiondef('public._diff_rows(date,date)'::regprocedure) into d;
  n := replace(d, '  union all
  select case when t.kind = ''deliver''', '  union all
  -- 0193: lệch khi kiểm lúc nấu nước đường (không tính lần lấy mốc và lần sổ chưa ghi hàng vào)
  select ''syrup'', c.outlet_id, -k.diff_qty * coalesce(public._std_unit_cost(k.ingredient_id, c.business_date), 0)
    from syrup_cooks c join syrup_cook_checks k on k.cook_id = c.id
   where c.status = ''done'' and not k.baseline and not k.no_stock and k.diff_qty <> 0 and c.business_date between p_from and p_to
  union all
  select case when t.kind = ''deliver''');
  if n = d then raise exception 'không vá được _diff_rows (0193)'; end if;
  execute n;

  select pg_get_functiondef('public.fn_shrinkage(date,date,uuid,uuid)'::regprocedure) into d;
  n := replace(d, 'array[''day_end'', ''count'', ', 'array[''day_end'', ''syrup'', ''count'', ');
  if n = d then raise exception 'không vá được fn_shrinkage (0193)'; end if;
  execute n;

  select pg_get_functiondef('public.fn_attention(date)'::regprocedure) into d;
  -- Neo vào dòng "bán khi chưa nhận hàng", chèn một nhánh union all phía trước
  n := replace(d, '    select ''kho'', 2, m.id, m.name,
           m.name || '': '' || case when s.kind = ''not_received''', '    -- 0193: lệch trên mức khi kiểm lúc nấu nước đường (Tùng 22/12 14:54)
    select ''kho'', 3, m.id, m.name,
           m.name || '': '' || case when k.is_syrup then ''nước đường'' else lower(left(i.name, 1)) || substr(i.name, 2) end
             || case when k.diff_qty < 0 then '' thiếu '' else '' thừa '' end || public._vnd(round(abs(k.diff_qty))::int) || '' '' || i.unit || case when k.is_syrup then '' khi nấu'' else '' khi nấu nước đường'' end,
           ''Lẽ ra còn '' || public._vnd(round(k.expected_qty)::int) || '' '' || i.unit || '', kiểm được '' || public._vnd(round(k.net_qty)::int) || '' '' || i.unit
             || case when k.used_qty > 0 then '' · lệch '' || round(abs(k.diff_qty) / k.used_qty * 100) || ''% lượng dùng'' else '''' end
             || '' · '' || public._person_label(c.finished_by) || coalesce('': "'' || c.note || ''"'', ''''),
           ''/nuoc-duong/lich-su?o='' || m.id || ''&id='' || c.batch_id, c.finished_at
      from mine m join syrup_cooks c on c.outlet_id = m.id and c.business_date = v_date and c.status = ''done''
      join syrup_cook_checks k on k.cook_id = c.id and k.over join ingredients i on i.id = k.ingredient_id
    union all
    select ''kho'', 2, m.id, m.name,
           m.name || '': '' || case when s.kind = ''not_received''');
  if n = d then raise exception 'không vá được fn_attention (0193)'; end if;
  execute n;
end $$;
notify pgrst, 'reload schema';
