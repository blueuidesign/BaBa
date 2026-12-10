-- 0141 (Tùng 10/12/2026 13:44, 13:48)
-- 1. Báo cáo cuối ngày, phần Tiền mặt có dòng "Chi trong ca", bị trừ khỏi tiền mặt trong két.
--    Chi trong ca = khoản chi (expenses, còn hiệu lực) của chi nhánh, ngày đó, do người chấm công vào hôm đó ghi
--    (Tùng chọn: "Khoản chi người chấm công ghi hôm đó"). Két cuối ngày = tiền đầu ngày + bán tiền mặt − chi trong ca.
--    Số này chụp lại lúc lưu Ghi cuối ngày (day_ends.shift_expense_vnd), như expected_cash_vnd. Mọi chỗ tính két lệch cộng lại phần này.
-- 2. Nước đường: một chai đầy 360 ml, nước đường trong chai cân 400 g (đã trừ vỏ; cả vỏ khoảng 420 g). Vỏ 19,9 g giữ nguyên.
--    Thêm cột syrup_bottle_net_g = 400; app quy chai dở: ml = (cân − vỏ × số chai) × 360 ÷ 400. Cột syrup_g_per_100ml (0138) không dùng nữa.

-- 1. Chi trong ca
alter table public.day_ends add column if not exists shift_expense_vnd int not null default 0;

create or replace function public._shift_expense(p_outlet uuid, p_date date) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(e.amount_vnd), 0)::int from expenses e
   where e.outlet_id = p_outlet and e.spent_on = p_date and e.status = 'active'
     and e.created_by in (select a.user_id from attendance_events a where a.outlet_id = p_outlet and a.business_date = p_date and a.kind = 'in')
$$;
revoke all on function public._shift_expense(uuid, date) from public, anon, authenticated;

create or replace function public.fn_shift_expense(p_outlet uuid, p_date date) returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền xem cơ sở này.' using errcode = '42501'; end if;
  return _shift_expense(p_outlet, p_date);
end $$;
grant execute on function public.fn_shift_expense(uuid, date) to authenticated;

create or replace function public.trg_day_end_shift_expense() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.shift_expense_vnd := _shift_expense(new.outlet_id, new.business_date);
  return new;
end $$;
drop trigger if exists day_end_shift_expense on public.day_ends;
create trigger day_end_shift_expense before insert on public.day_ends for each row execute function public.trg_day_end_shift_expense();
-- Các bản ghi cuối ngày đã có: điền chi trong ca theo khoản chi hiện có (cột mới, không đổi số cũ)
update public.day_ends d set shift_expense_vnd = public._shift_expense(d.outlet_id, d.business_date) where d.shift_expense_vnd = 0;

do $$
declare f text; v_def text; v_new text;
begin
  foreach f in array array['fn_attention', 'fn_chain_overview', 'fn_shrinkage'] loop
    select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.proname = f and p.pronamespace = 'public'::regnamespace;
    v_new := replace(v_def, 'case when d.cash_counted_vnd is not null then coalesce(d.cash_open_vnd, 0) else 0 end',
                            'case when d.cash_counted_vnd is not null then coalesce(d.cash_open_vnd, 0) - coalesce(d.shift_expense_vnd, 0) else 0 end');
    if v_new = v_def then raise exception 'không vá được %', f; end if;
    execute v_new;
  end loop;
  select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.proname = 'fn_staff_month' and p.pronamespace = 'public'::regnamespace;
  v_new := replace(v_def, 'case when de.cash_counted_vnd is not null then coalesce(de.cash_open_vnd, 0) else 0 end',
                          'case when de.cash_counted_vnd is not null then coalesce(de.cash_open_vnd, 0) - coalesce(de.shift_expense_vnd, 0) else 0 end');
  if v_new = v_def then raise exception 'không vá được fn_staff_month'; end if;
  execute v_new;
  select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.proname = 'trg_day_end_notify' and p.pronamespace = 'public'::regnamespace;
  v_new := replace(v_def, 'new.cash_counted_vnd - coalesce(new.cash_open_vnd, 0) - coalesce(new.expected_cash_vnd, 0)',
                          'new.cash_counted_vnd - coalesce(new.cash_open_vnd, 0) - coalesce(new.expected_cash_vnd, 0) + coalesce(new.shift_expense_vnd, 0)');
  if v_new = v_def then raise exception 'không vá được trg_day_end_notify'; end if;
  execute v_new;
end $$;

-- 2. Nước đường 360 ml = 400 g
alter table public.org_kitchen_settings add column if not exists syrup_bottle_net_g numeric not null default 400;
alter table public.org_kitchen_settings alter column syrup_bottle_ml set default 360;
update public.org_kitchen_settings set syrup_bottle_ml = 360, syrup_bottle_net_g = 400;

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$'syrup_g_per_100ml', k.syrup_g_per_100ml)$a$, $a$'syrup_g_per_100ml', k.syrup_g_per_100ml, 'syrup_bottle_net_g', k.syrup_bottle_net_g)$a$);
  if v_new = v_def then raise exception 'không vá được fn_org_settings'; end if;
  execute v_new;
  select pg_get_functiondef('public.fn_set_org_setting(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$('kitchen.syrup_g_per_100ml', 'org_kitchen_settings', 'syrup_g_per_100ml', 'num', 50, 300),$a$,
    $a$('kitchen.syrup_g_per_100ml', 'org_kitchen_settings', 'syrup_g_per_100ml', 'num', 50, 300),
    ('kitchen.syrup_bottle_net_g', 'org_kitchen_settings', 'syrup_bottle_net_g', 'num', 1, 5000),$a$);
  if v_new = v_def then raise exception 'không vá được fn_set_org_setting'; end if;
  execute v_new;
end $$;
