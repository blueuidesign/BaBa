-- 0164 (đặt số 0162 lúc viết, đổi số vì luồng khác đã dùng 0162) (Tùng 11/12/2026 11:19, 14:34; thiết kế LS01–LS06): chủ cơ sở sửa bản ghi ở Tài khoản → Lịch sử bản ghi.
-- 1. fn_history: danh sách mọi loại bản ghi của một cơ sở trong một khoảng ngày, chỉ chủ cơ sở và admin.
-- 2. Dán tem: fn_edit_label (chỉ chủ) = dòng đảo + dòng mới cùng cơ sở, cùng ngày, nối bằng label_logs.edit_of; lý do bắt buộc.
-- 3. Ảnh cơ sở (Tùng 14:40: "Không thể gỡ ảnh quầy như vậy vì thông tin đó là bắt buộc của task đó, gỡ đi thì phải thay thế mới cho lưu"):
--    ảnh quầy, bảng hiệu chỉ Thay ảnh (fn_replace_outlet_photo: ảnh mới cùng lần chụp, ảnh cũ ghi vào outlet_photo_removals với replaced_by);
--    ảnh card không bắt buộc thì Gỡ được (fn_remove_outlet_photo). Không xóa file, không xóa dòng ảnh; ảnh đã gỡ, đã thay không còn hiện.
-- Không chuyển cơ sở (Tùng 14:34: "không cần sửa chuyển sang cơ sở khác, chỉ cần hủy và sửa thông tin").

-- 2. Dán tem
alter table public.label_logs add column if not exists edit_of uuid references public.label_logs(id);

create or replace function public.fn_edit_label(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l label_logs; v_id uuid := (p->>'id')::uuid; v_cups int := coalesce(nullif(p->>'cups', '')::int, 0);
  v_bottles int := coalesce(nullif(p->>'bottles', '')::int, 0); v_reason text := btrim(coalesce(p->>'reason', ''));
  v_client uuid := nullif(p->>'client_id', '')::uuid; v_new uuid;
begin
  if v_client is not null then
    select id into v_new from label_logs where client_id = v_client;
    if v_new is not null then return jsonb_build_object('id', v_new, 'duplicate', true); end if;
  end if;
  select * into l from label_logs where id = v_id and reversal_of is null;
  if l.id is null or auth.uid() is null or not public.can_manage_outlet(l.outlet_id) then
    raise exception 'Chỉ chủ cơ sở sửa được lần ghi dán tem' using errcode = '42501';
  end if;
  if exists (select 1 from label_logs where reversal_of = l.id) then raise exception 'Lần ghi này đã hủy hoặc đã sửa rồi. Mở lần ghi mới nhất để sửa.'; end if;
  if v_reason = '' then raise exception 'Cần lý do sửa, ví dụ gõ nhầm số'; end if;
  if v_cups < 0 or v_bottles < 0 then raise exception 'Số ly, số chai không được âm'; end if;
  if v_cups + v_bottles = 0 then raise exception 'Số mới đều bằng 0: muốn bỏ lần ghi này thì bấm Hủy bản ghi'; end if;
  if v_cups = l.cups and v_bottles = l.bottles then raise exception 'Số mới giống số cũ, không có gì để sửa'; end if;
  insert into label_logs (outlet_id, business_date, cups, bottles, reversal_of, reason, created_by)
  values (l.outlet_id, l.business_date, l.cups, l.bottles, l.id, left('Sửa: ' || v_reason, 200), auth.uid());
  insert into label_logs (outlet_id, business_date, cups, bottles, edit_of, reason, client_id, created_by)
  values (l.outlet_id, l.business_date, v_cups, v_bottles, l.id, left(v_reason, 200), v_client, auth.uid()) returning id into v_new;
  if l.created_by is not null and l.created_by <> auth.uid() then
    perform public._notify(l.outlet_id, 'info', 'info',
      public._person_label(auth.uid()) || ' sửa lần dán tem ' || to_char(l.business_date, 'DD/MM') || ' của bạn',
      l.cups || ' ly, ' || l.bottles || ' chai → ' || v_cups || ' ly, ' || v_bottles || ' chai. Lý do: ' || v_reason,
      '/dan-tem', 'label-edit-' || l.id, 'user', l.created_by);
  end if;
  return jsonb_build_object('id', v_new);
end $$;
revoke all on function public.fn_edit_label(jsonb) from public, anon;
grant execute on function public.fn_edit_label(jsonb) to authenticated;

-- 3. Gỡ ảnh cơ sở
create table if not exists public.outlet_photo_removals (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null unique references public.outlet_photos(id),
  replaced_by uuid references public.outlet_photos(id),
  reason text not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.outlet_photo_removals enable row level security;
-- Không có policy: chỉ đọc, ghi qua hàm.

create or replace function public._photo_kinds_left(p_check uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct ph.kind)::int from outlet_photos ph
   where ph.check_id = p_check and ph.kind in ('quay', 'bang_hieu')
     and not exists (select 1 from outlet_photo_removals r where r.photo_id = ph.id)
$$;
revoke all on function public._photo_kinds_left(uuid) from public, anon, authenticated;

create or replace function public.fn_remove_outlet_photo(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ph outlet_photos; c outlet_photo_checks; v_reason text := btrim(coalesce(p_reason, ''));
begin
  select * into ph from outlet_photos where id = p_id;
  if ph.id is not null then select * into c from outlet_photo_checks where id = ph.check_id; end if;
  if c.id is null or auth.uid() is null or not public.can_manage_outlet(c.outlet_id) then
    raise exception 'Chỉ chủ cơ sở gỡ được ảnh cơ sở' using errcode = '42501';
  end if;
  if ph.kind in ('quay', 'bang_hieu') then raise exception 'Ảnh quầy, bảng hiệu là bắt buộc nên không gỡ được. Bấm Thay ảnh để thay bằng ảnh mới.'; end if;
  if v_reason = '' then raise exception 'Cần lý do gỡ ảnh, ví dụ chụp nhầm cơ sở'; end if;
  if exists (select 1 from outlet_photo_removals where photo_id = p_id) then raise exception 'Ảnh này đã gỡ hoặc đã thay rồi'; end if;
  insert into outlet_photo_removals (photo_id, reason) values (p_id, left(v_reason, 200));
  return jsonb_build_object('id', p_id);
end $$;
revoke all on function public.fn_remove_outlet_photo(uuid, text) from public, anon;
grant execute on function public.fn_remove_outlet_photo(uuid, text) to authenticated;

-- Thay ảnh: ảnh mới vào cùng lần chụp (cùng cơ sở, cùng ngày), cùng loại; không đổi done_at, không báo chụp trễ
create or replace function public.fn_replace_outlet_photo(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_old uuid := (p->>'id')::uuid; v_path text := nullif(btrim(coalesce(p->>'path', '')), ''); v_reason text := btrim(coalesce(p->>'reason', ''));
  v_client uuid := nullif(p->>'client_id', '')::uuid; ph outlet_photos; c outlet_photo_checks; v_new uuid;
begin
  if v_client is not null then
    select id into v_new from outlet_photos where client_id = v_client;
    if v_new is not null then return jsonb_build_object('id', v_new, 'duplicate', true); end if;
  end if;
  select * into ph from outlet_photos where id = v_old;
  if ph.id is not null then select * into c from outlet_photo_checks where id = ph.check_id; end if;
  if c.id is null or auth.uid() is null or not public.can_manage_outlet(c.outlet_id) then
    raise exception 'Chỉ chủ cơ sở thay được ảnh cơ sở' using errcode = '42501';
  end if;
  if exists (select 1 from outlet_photo_removals where photo_id = v_old) then raise exception 'Ảnh này đã gỡ hoặc đã thay rồi. Mở ảnh mới nhất để thay.'; end if;
  if v_reason = '' then raise exception 'Cần lý do thay ảnh, ví dụ chụp nhầm cơ sở'; end if;
  if v_path is null then raise exception 'Chưa có ảnh mới: chụp hoặc chọn ảnh rồi mới lưu được'; end if;
  if v_path not like c.outlet_id::text || '/%' then raise exception 'Đường dẫn ảnh không đúng cơ sở' using errcode = 'P0001'; end if;
  insert into outlet_photos (check_id, kind, path, client_id) values (c.id, ph.kind, v_path, v_client) returning id into v_new;
  insert into outlet_photo_removals (photo_id, replaced_by, reason) values (v_old, v_new, left(v_reason, 200));
  return jsonb_build_object('id', v_new);
end $$;
revoke all on function public.fn_replace_outlet_photo(jsonb) from public, anon;
grant execute on function public.fn_replace_outlet_photo(jsonb) to authenticated;

-- Ảnh đã gỡ không tính ở màn Chụp ảnh và lúc xét đủ ảnh
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_add_outlet_photo(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$(select count(distinct kind) from outlet_photos where check_id = c.id and kind in ('quay', 'bang_hieu')) = 2$a$,
    $a$public._photo_kinds_left(c.id) = 2$a$);
  if v_new = v_def then raise exception 'không vá được fn_add_outlet_photo'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_outlet_photos(uuid, date)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$from outlet_photos where check_id = c.id order by kind, seq desc$a$,
    $a$from outlet_photos ph where check_id = c.id and not exists (select 1 from outlet_photo_removals r where r.photo_id = ph.id) order by kind, seq desc$a$);
  if v_new = v_def then raise exception 'không vá được fn_outlet_photos'; end if;
  execute v_new;
end $$;

-- 1. Lịch sử bản ghi
create or replace function public.fn_history(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if auth.uid() is null or not public.can_manage_outlet(p_outlet) then
    raise exception 'Lịch sử bản ghi chỉ chủ cơ sở xem được' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception 'Khoảng ngày không hợp lệ (tối đa 62 ngày)'; end if;
  with x as (
    -- Đơn, chi phí ghi tay, kiểm kho, ghi cuối ngày, đối chiếu cũ, nấu cũ: lấy như v_activity
    select a.kind, a.ref_id as id, a.at, a.business_date as d, a.title, a.detail, a.amount_vnd as amount, a.status, a.actor_id
      from v_activity a where a.outlet_id = p_outlet and a.business_date between p_from and p_to and a.kind in ('order', 'expense', 'count', 'close', 'cook')
    union all
    select 'purchase', pu.id, pu.purchased_at, pu.business_date, 'Nhập hàng' || coalesce(' từ ' || s.name, ''),
      (select string_agg(i.name || ' ' || trim(to_char(l.qty, 'FM999G999D0')) || ' ' || i.unit, ' · ') from purchase_lines l join ingredients i on i.id = l.ingredient_id where l.purchase_id = pu.id)
        || coalesce(' · ' || pu.reversal_reason, ''),
      case when pu.status = 'reversal' then -pu.total_vnd else pu.total_vnd end, pu.status, pu.created_by
      from purchases pu left join suppliers s on s.id = pu.supplier_id where pu.outlet_id = p_outlet and pu.business_date between p_from and p_to
    union all
    select 'waste', w.id, w.created_at, w.business_date, 'Hủy hàng hỏng',
      coalesce(w.note, '') || coalesce(' · ' || w.reversal_reason, ''), w.total_vnd, w.status, w.created_by
      from waste_records w where w.outlet_id = p_outlet and w.business_date between p_from and p_to and w.day_end_id is null
    union all
    select 'batch', b.id, b.produced_at, b.business_date, coalesce(br.name, 'Mẻ'),
      case when b.output_qty is not null then trim(to_char(b.output_qty, 'FM999G999D0')) || ' ra' else b.batch_count || ' mẻ' end || coalesce(' · ' || b.reversal_reason, ''),
      null::int, coalesce(b.status, 'active'), b.created_by
      from production_batches b left join batch_recipes br on br.id = b.batch_recipe_id where b.outlet_id = p_outlet and b.business_date between p_from and p_to
    union all
    select 'label', l.id, l.created_at, l.business_date,
      case when l.edit_of is not null then 'Dán tem (đã sửa)' else 'Dán tem' end,
      l.cups || ' ly · ' || l.bottles || ' chai' || coalesce(' · ' || rv.reason, ''), null::int,
      case when ed.id is not null then 'edited' when rv.id is not null then 'reversed' else 'active' end, l.created_by
      from label_logs l
      left join label_logs rv on rv.reversal_of = l.id
      left join label_logs ed on ed.edit_of = l.id
     where l.outlet_id = p_outlet and l.business_date between p_from and p_to and l.reversal_of is null
    union all
    select 'photo', ph.id, ph.created_at, c.business_date,
      'Ảnh ' || case ph.kind when 'quay' then 'quầy' when 'bang_hieu' then 'bảng hiệu' else 'card xanh, card trắng' end,
      coalesce(case when rm.replaced_by is not null then 'Đã thay: ' else 'Đã gỡ: ' end || rm.reason, ''), null::int, case when rm.replaced_by is not null then 'edited' when rm.id is not null then 'removed' else 'active' end, ph.created_by
      from outlet_photos ph join outlet_photo_checks c on c.id = ph.check_id
      left join outlet_photo_removals rm on rm.photo_id = ph.id
     where c.outlet_id = p_outlet and c.business_date between p_from and p_to
    union all
    select 'cash_open', co.id, co.created_at, co.business_date, 'Tiền đầu ngày', co.note, co.amount_vnd,
      case when exists (select 1 from cash_opens n where n.outlet_id = co.outlet_id and n.business_date = co.business_date and n.created_at > co.created_at) then 'superseded' else 'active' end,
      co.created_by
      from cash_opens co where co.outlet_id = p_outlet and co.business_date between p_from and p_to
    union all
    select 'attendance', ae.id, ae.at, ae.business_date, case ae.kind when 'in' then 'Chấm công vào' when 'out' then 'Chấm ra' else 'Chấm công' end,
      ae.note, null::int, 'active', ae.user_id
      from attendance_events ae where ae.outlet_id = p_outlet and ae.business_date between p_from and p_to
    union all
    select 'handover', h.id, h.created_at, h.business_date,
      case when h.handback then 'Bàn giao tiền' when h.in_shift then 'Giao tiền cho chủ (giữa ca)' else 'Giao tiền cho chủ' end,
      h.note, h.declared_vnd, 'active', h.created_by
      from cash_handovers h where h.outlet_id = p_outlet and h.business_date between p_from and p_to
    union all
    select 'cash_give', g.id, g.created_at, g.business_date, 'Chủ giao tiền mặt', g.note, g.amount_vnd, 'active', g.created_by
      from cash_gives g where g.outlet_id = p_outlet and g.business_date between p_from and p_to
    union all
    select 'transfer', t.id, t.created_at, t.business_date,
      'Phiếu ' || t.code || case when t.from_outlet = p_outlet then ' gửi ' || (select name from outlets where id = t.to_outlet) else ' nhận từ ' || (select name from outlets where id = t.from_outlet) end,
      t.note, null::int, 'active', t.created_by
      from stock_transfers t where (t.from_outlet = p_outlet or t.to_outlet = p_outlet) and t.business_date between p_from and p_to
    union all
    select 'thaw', th.id, th.created_at, th.business_date, 'Rã đông ' || (select name from ingredients where id = th.frozen_ingredient_id),
      trim(to_char(th.qty, 'FM999G999D0')) || coalesce(' · ' || th.reverse_reason, ''), null::int, th.status, th.created_by
      from thaws th where th.outlet_id = p_outlet and th.business_date between p_from and p_to
    union all
    select 'soak', sb.id, sb.created_at, sb.soaked_on, case sb.method when 'luoc' then 'Luộc ' else 'Ngâm ' end || (select name from ingredients where id = sb.raw_ingredient_id),
      trim(to_char(sb.raw_qty, 'FM999G999D0')) || coalesce(' · ' || sb.reverse_reason, ''), null::int, sb.status, sb.created_by
      from soak_batches sb where sb.outlet_id = p_outlet and sb.soaked_on between p_from and p_to
    union all
    select 'cook_batch', cb.id, cb.created_at, cb.cooked_on, 'Nấu ' || (select name from ingredients where id = cb.raw_ingredient_id),
      trim(to_char(cb.raw_qty, 'FM999G999D0')) || coalesce(' → ' || trim(to_char(cb.cooked_qty, 'FM999G999D0')), '') || coalesce(' · ' || cb.reverse_reason, ''),
      null::int, cb.status, cb.created_by
      from cook_batches cb where cb.outlet_id = p_outlet and cb.cooked_on between p_from and p_to
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'id', x.id, 'at', x.at, 'date', x.d, 'title', x.title, 'detail', nullif(x.detail, ''),
           'amount', x.amount, 'status', x.status, 'by', case when x.actor_id is not null then public._person_label(x.actor_id) end)
           order by x.at desc nulls last), '[]'::jsonb)
    into r from x;
  return r;
end $$;
revoke all on function public.fn_history(uuid, date, date) from public, anon;
grant execute on function public.fn_history(uuid, date, date) to authenticated;

-- Chi tiết một lần dán tem cho màn Lịch sử: bản ghi, chuỗi sửa, hủy
create or replace function public.fn_label_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l label_logs;
begin
  select * into l from label_logs where id = p_id and reversal_of is null;
  if l.id is null or auth.uid() is null or not public.can_manage_outlet(l.outlet_id) then raise exception 'Chỉ chủ cơ sở xem được' using errcode = '42501'; end if;
  return jsonb_build_object('id', l.id, 'outlet_id', l.outlet_id, 'date', l.business_date, 'cups', l.cups, 'bottles', l.bottles, 'at', l.created_at,
    'by', public._person_label(l.created_by), 'edit_of', l.edit_of, 'edit_reason', case when l.edit_of is not null then l.reason end,
    'reversal', (select jsonb_build_object('at', r.created_at, 'by', public._person_label(r.created_by), 'reason', r.reason) from label_logs r where r.reversal_of = l.id),
    'edited_to', (select e.id from label_logs e where e.edit_of = l.id),
    'prev', (select jsonb_build_object('id', o.id, 'cups', o.cups, 'bottles', o.bottles, 'at', o.created_at, 'by', public._person_label(o.created_by)) from label_logs o where o.id = l.edit_of));
end $$;
revoke all on function public.fn_label_detail(uuid) from public, anon;
grant execute on function public.fn_label_detail(uuid) to authenticated;

-- Chi tiết một ảnh cơ sở
create or replace function public.fn_photo_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ph outlet_photos; c outlet_photo_checks;
begin
  select * into ph from outlet_photos where id = p_id;
  if ph.id is not null then select * into c from outlet_photo_checks where id = ph.check_id; end if;
  if c.id is null or auth.uid() is null or not public.can_manage_outlet(c.outlet_id) then raise exception 'Chỉ chủ cơ sở xem được' using errcode = '42501'; end if;
  return jsonb_build_object('id', ph.id, 'outlet_id', c.outlet_id, 'date', c.business_date, 'kind', ph.kind, 'path', ph.path, 'at', ph.created_at,
    'by', public._person_label(ph.created_by), 'done_at', c.done_at,
    'removed', (select jsonb_build_object('at', r.created_at, 'by', public._person_label(r.created_by), 'reason', r.reason, 'replaced_by', r.replaced_by) from outlet_photo_removals r where r.photo_id = ph.id),
    'replaces', (select jsonb_build_object('id', r.photo_id, 'reason', r.reason) from outlet_photo_removals r where r.replaced_by = ph.id));
end $$;
revoke all on function public.fn_photo_detail(uuid) from public, anon;
grant execute on function public.fn_photo_detail(uuid) to authenticated;
