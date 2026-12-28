-- 0233 · Tùng 28/12 14:10, 14:57, 14:58: sửa lượng đã mang đi ngâm, nấu. Giữ nguyên lần ghi (giờ, người, kế hoạch), sổ kho chỉ thêm đúng phần chênh. Số cân, ly đã chia, phiếu giao không đổi.
create table if not exists public.batch_edits (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id),
  ref_table text not null check (ref_table in ('soak_batches', 'cook_batches')),
  ref_id uuid not null,
  old_qty numeric not null,
  new_qty numeric not null check (new_qty > 0),
  client_id uuid unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists batch_edits_ref on public.batch_edits (ref_id, created_at desc);
alter table public.batch_edits enable row level security;
do $do$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'batch_edits_read') then
    create policy batch_edits_read on public.batch_edits for select to authenticated using (public.can_access_outlet(outlet_id));
  end if;
end $do$;
revoke all on public.batch_edits from anon;
revoke insert, update, delete, truncate on public.batch_edits from authenticated;

create or replace function public.fn_flow_edit(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $fn$
declare v_kind text := p->>'kind'; v_id uuid := (p->>'id')::uuid; v_client uuid := nullif(p->>'client_id', '')::uuid; q numeric := round((p->>'qty')::numeric, 3);
  s soak_batches; b cook_batches; v_o uuid; v_raw uuid; v_old numeric; v_at timestamptz; v_tbl text; v_src uuid; v_diff numeric; bal numeric; c timestamptz; nm text; d date := public.vn_today();
begin
  if v_kind = 'soak' then select outlet_id into v_o from soak_batches where id = v_id;
  elsif v_kind in ('start', 'weigh') then select outlet_id into v_o from cook_batches where id = v_id;
  else raise exception 'Lần ghi cần sửa không hợp lệ'; end if;
  perform public._flow_begin(v_o, null);
  if v_client is not null and exists (select 1 from batch_edits where client_id = v_client) then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  if q is null or q <= 0 then raise exception 'Cần số gam đã mang đi, là số dương. Không có lần này thì bấm Hoàn tác.'; end if;
  -- đọc sau khi đã giữ khóa, để hai máy cùng sửa không đè nhau
  if v_kind = 'soak' then
    select * into s from soak_batches where id = v_id;
    v_tbl := 'soak_batches'; v_raw := s.raw_ingredient_id; v_old := s.raw_qty; v_at := s.created_at; v_src := s.raw_ingredient_id;
    if s.soaked_qty is distinct from s.raw_qty then raise exception 'Lần ngâm này ghi bằng màn cũ, không sửa thẳng được. Hoàn tác rồi ghi lại.'; end if;
  else
    select * into b from cook_batches where id = v_id;
    v_tbl := 'cook_batches'; v_raw := b.raw_ingredient_id; v_old := b.raw_qty; v_at := b.created_at; v_src := coalesce(b.source_ingredient_id, b.raw_ingredient_id);
  end if;
  if coalesce(s.status, b.status) <> 'active' then raise exception 'Lần ghi này đã hoàn tác ở máy khác. Xem lại rồi sửa tiếp.' using hint = 'RELOAD'; end if;
  if not (coalesce(s.created_by, b.created_by) = auth.uid() or (v_kind = 'weigh' and b.finished_by = auth.uid()) or public.can_manage_outlet(v_o)) then raise exception 'Chỉ người ghi hoặc chủ cơ sở mới sửa được' using errcode = '42501'; end if;
  if abs(coalesce((p->>'seen')::numeric, -1) - v_old) > 0.0005 then raise exception 'Máy khác vừa sửa lần này thành % g. Xem lại số mới rồi sửa tiếp.', public._gam(v_old) using hint = 'RELOAD'; end if;
  select name into nm from ingredients where id = v_raw;
  c := public._last_counted(v_o, v_raw);
  if c > v_at then raise exception 'Đã kiểm kho % lúc %, sau lần ghi này, nên không sửa được nữa. Số trong kho chưa đúng thì Kiểm kho lại.', nm, public._hm(c) using hint = 'COUNTED'; end if;
  v_diff := q - v_old;
  if v_diff = 0 then return jsonb_build_object('id', v_id, 'same', true); end if;
  if v_kind = 'soak' then
    bal := public._item_bal(v_o, s.soaked_ingredient_id);
    if v_diff < 0 and bal + v_diff < -0.0005 then raise exception '% đã mang % g đi chế biến, nên không sửa xuống % g được. Sửa lần mang đi chế biến trước.', nm, public._gam(v_old - greatest(bal, 0)), public._gam(q) using hint = 'USED'; end if;
  elsif b.source_ingredient_id is not null then
    bal := public._item_bal(v_o, b.source_ingredient_id);
    if v_diff > 0 and v_diff > bal + 0.0005 then raise exception '% đã sơ chế chỉ có % g, không sửa thành % g được. Ghi thiếu lúc sơ chế thì sửa lần đó trước.', nm, public._gam(v_old + greatest(bal, 0)), public._gam(q) using hint = 'USED'; end if;
  end if;
  if v_diff > 0 and v_src = v_raw and v_diff > public._item_bal(v_o, v_raw) + 0.0005 then
    raise exception 'Kho chỉ còn % g % gốc ngoài % g đã mang đi, không sửa thành % g được. Hàng về mà chưa ghi thì Nhập hàng trước, sổ sai thì Kiểm kho.', public._gam(greatest(public._item_bal(v_o, v_raw), 0)), nm, public._gam(v_old), public._gam(q) using hint = 'OVER_RAW';
  end if;
  insert into batch_edits (outlet_id, ref_table, ref_id, old_qty, new_qty, client_id, created_by) values (v_o, v_tbl, v_id, v_old, q, v_client, auth.uid());
  perform public._flow_move(v_o, v_src, -v_diff, 'batch_use', v_tbl, v_id, d);
  if v_kind = 'soak' then
    perform public._flow_move(v_o, s.soaked_ingredient_id, v_diff, 'batch_in', v_tbl, v_id, d);
    update soak_batches set raw_qty = q, soaked_qty = q where id = v_id;
  else
    update cook_batches set raw_qty = q where id = v_id;
  end if;
  return jsonb_build_object('id', v_id, 'old', v_old, 'new', q);
end $fn$;

-- Kèm theo mỗi lần ghi: lần sửa gần nhất, và giờ kiểm kho nếu đã kiểm sau lần ghi (không sửa được nữa)
create or replace function public._flow_fix(p_ref uuid, p_outlet uuid, p_raw uuid, p_at timestamptz) returns jsonb language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'edited', (select jsonb_build_object('from', e.old_qty, 'at', e.created_at, 'by', public._person_label(e.created_by)) from batch_edits e where e.ref_id = p_ref order by e.created_at desc limit 1),
    'locked', (select c.at from (select public._last_counted(p_outlet, p_raw) at) c where c.at > p_at))
$fn$;
revoke all on function public._flow_fix(uuid, uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.fn_flow_edit(jsonb) from public, anon;
grant execute on function public.fn_flow_edit(jsonb) to authenticated;

do $do$ declare d text := pg_get_functiondef('public.fn_flow(uuid)'::regprocedure); x text := '|| public._flow_fix(b.id, p_outlet, b.raw_ingredient_id, b.created_at)';
begin
  if position('_flow_fix' in d) = 0 then
    d := public._patch_once(d, $a$'plan_id', b.plan_id) order by coalesce(b.started_at, b.created_at))$a$, $a$'plan_id', b.plan_id) $a$ || x || $a$ order by coalesce(b.started_at, b.created_at))$a$);
    d := public._patch_once(d, $a$'plan_id', b.plan_id) order by b.created_at desc) from soak_batches$a$, $a$'plan_id', b.plan_id) $a$ || x || $a$ order by b.created_at desc) from soak_batches$a$);
    execute public._patch_once(d, $a$'plan_id', b.plan_id) order by b.finished_at desc)$a$, $a$'plan_id', b.plan_id) $a$ || x || $a$ order by b.finished_at desc)$a$);
  end if;
end $do$;
-- Lịch sử từng loại: dòng do sửa lượng ghi đúng tên, không thành một lần ngâm hay nấu nữa
do $do$ declare d text := pg_get_functiondef('public.fn_flow_history(uuid, uuid)'::regprocedure);
begin
  if position('batch_edits' in d) = 0 then
    execute public._patch_once(d, 'order by m.qty_delta) moves,', $a$order by m.qty_delta) moves,
           (select jsonb_build_object('from', e.old_qty, 'to', e.new_qty) from batch_edits e where e.ref_id = m.ref_id and e.created_at = m.created_at limit 1) edit,$a$);
  end if;
end $do$;

-- Tùng 28/12 14:58: mang đi ngâm, chế biến không quá lượng trong kho; nấu không quá lượng đã ngâm (đã chặn từ 0224); chia ly không quá lượng sẵn dùng (đã chặn từ 0224).
do $do$ declare d text := pg_get_functiondef('public.fn_flow_soak(jsonb)'::regprocedure);
begin
  if position('OVER_RAW' in d) = 0 then
    execute public._patch_once(d, 'insert into soak_batches', $a$if q > public._item_bal(v_o, r.id) + 0.0005 then raise exception 'Kho chỉ còn % g % gốc, không mang đi % g được. Hàng về mà chưa ghi thì Nhập hàng trước, sổ sai thì Kiểm kho.', public._gam(greatest(public._item_bal(v_o, r.id), 0)), r.name, public._gam(q) using hint = 'OVER_RAW'; end if;
  insert into soak_batches$a$);
  end if;
end $do$;
do $do$ declare d text := pg_get_functiondef('public.fn_flow_cook(jsonb)'::regprocedure);
begin
  if position('OVER_RAW' in d) = 0 then
    execute public._patch_once(d, 'insert into cook_batches', $a$if s is null and q > public._item_bal(v_o, r.id) + 0.0005 then raise exception 'Kho chỉ còn % g % gốc, không mang đi % g được. Hàng về mà chưa ghi thì Nhập hàng trước, sổ sai thì Kiểm kho.', public._gam(greatest(public._item_bal(v_o, r.id), 0)), r.name, public._gam(q) using hint = 'OVER_RAW'; end if;
  insert into cook_batches$a$);
  end if;
end $do$;
