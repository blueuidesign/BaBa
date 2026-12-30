-- 0237 (30/12/2026, Tùng 15:31: "vẫn chậm nhé, phải mất đến 10 giây"): Trang chủ gửi khoảng 30–40 lệnh cùng lúc.
-- Máy chủ gói miễn phí chỉ chạy nhanh được vài giây mỗi đợt, dồn nhiều lệnh thì bị hãm, một phép tính 23 ms thành hơn 400 ms.
-- Gom lại: mở app còn fn_boot, fn_catalog; Trang chủ còn fn_home, fn_attention_in, fn_unread. Không đổi số nào, không đổi ai được xem gì:
-- fn_boot, fn_catalog, fn_home, fn_unread chạy bằng quyền của chính người gọi (security invoker) nên RLS và quyền từng hàm giữ nguyên.

-- 1. Cần xử lý: chỉ tính các cơ sở màn đang xem, thay vì tính cả chuỗi rồi bỏ bớt ở app. p_outlets null là mọi cơ sở như trước.
do $$
declare s text := pg_get_functiondef('public.fn_attention(date)'::regprocedure);
  procedure_name constant text := 'FUNCTION public.fn_attention(p_date date DEFAULT NULL::date)';
  mine constant text := 'with mine as (select o.id, o.name, o.org_id from outlets o where public.can_access_outlet(o.id)),';
  m2 constant text := 'not exists (select 1 from mine m2';
  x text;
begin
  foreach x in array array[procedure_name, mine, m2] loop
    if (length(s) - length(replace(s, x, ''))) <> length(x) then raise exception 'fn_attention khác bản đã biết ở: %', x; end if;
  end loop;
  s := replace(s, procedure_name, 'FUNCTION public.fn_attention_in(p_date date, p_outlets uuid[])');
  -- Phiếu chuyển kho: "nơi nhận không thuộc cơ sở mình" phải xét trên mọi cơ sở được xem, không chỉ các cơ sở đang lọc
  s := replace(s, mine, 'with acc as materialized (select o.id, o.name, o.org_id from outlets o where public.can_access_outlet(o.id)), mine as materialized (select * from acc where p_outlets is null or acc.id = any(p_outlets)),');
  s := replace(s, m2, 'not exists (select 1 from acc m2');
  execute s;
end $$;
revoke all on function public.fn_attention_in(date, uuid[]) from public, anon;
grant execute on function public.fn_attention_in(date, uuid[]) to authenticated;
comment on function public.fn_attention_in(date, uuid[]) is '0237: Cần xử lý của các cơ sở trong p_outlets (null là mọi cơ sở được xem). Sửa quy tắc Cần xử lý thì sửa ở đây; fn_attention chỉ gọi lại hàm này.';
create or replace function public.fn_attention(p_date date default null) returns jsonb
language sql stable security definer set search_path = public as $$ select public.fn_attention_in(p_date, null) $$;

-- 2. Chạy một nhóm lệnh đọc trong một lượt. Lệnh nào lỗi thì ghi vào "err", các phần khác vẫn trả về.
create or replace function public.fn_home(p_outlet uuid, p_date date, p_all_handovers boolean default false) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare v_out jsonb := '{}'; v_err jsonb := '{}'; v jsonb; r record; v_kitchen boolean; v_flow boolean := false; v_end date;
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập' using errcode = '42501'; end if;
  select o.model = 'KITCHEN' into v_kitchen from outlets o where o.id = p_outlet;
  if not found then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  -- Câu lệnh là chữ cố định trong hàm, không ghép dữ liệu người dùng gửi. $1 cơ sở, $2 ngày, $3 xem bàn giao của mọi cơ sở, $4 ngày ghi cuối ngày gần nhất.
  -- chỗ: 'all' mọi cơ sở, 'shop' chi nhánh, 'old' bếp chưa bật Kế hoạch nấu-giao
  for r in select * from (values
    ('flow', 'all', 'select public.fn_flow($1)'),
    ('ends', 'all', 'select coalesce(jsonb_agg(x), ''[]'') from (select id, business_date, created_at, created_by, left_total, waste_total, cash_counted_vnd, cash_topup_vnd, transfer_counted_vnd, cash_open_vnd, expected_cash_vnd, expected_transfer_vnd, shift_expense_vnd, cash_given_vnd, cash_taken_vnd from day_ends where outlet_id = $1 and status = ''active'' and business_date <= $2 order by business_date desc limit 1) x'),
    ('cash_opens', 'all', 'select coalesce(jsonb_agg(x), ''[]'') from (select amount_vnd, created_at, created_by from cash_opens where outlet_id = $1 and business_date = $2 order by created_at desc limit 1) x'),
    ('handovers', 'all', 'select public.fn_cash_handovers(case when $3 then null else $1 end, $2 - 45, null)'),
    ('attendance', 'all', 'select public.fn_attendance($1, $2, $2)'),
    ('att_settings', 'all', 'select public.fn_attendance_settings($1)'),
    ('pending_day', 'all', 'select to_jsonb(public.fn_attendance_pending_day($1))'),
    ('grants', 'all', 'select coalesce(jsonb_agg(x), ''[]'') from (select business_date, reason from day_end_edit_grants where outlet_id = $1 and used_at is null order by business_date desc limit 1) x'),
    ('transfers', 'all', 'select public.fn_stock_transfers($1, null, null)'),
    ('syrup_plan', 'all', 'select coalesce(jsonb_agg(x), ''[]'') from (select planned_ml from syrup_cooks where outlet_id = $1 and status = ''planned'' limit 1) x'),
    ('copies', 'all', 'select coalesce(jsonb_agg(x), ''[]'') from (select at from day_end_copies where outlet_id = $1 and business_date = $2 order by at limit 1) x'),
    ('live', 'all', 'select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from public.fn_cash_live_days(array[$1], $4, $4) x'),
    ('sales', 'shop', 'select to_jsonb(x) from v_daily_sales x where outlet_id = $1 and business_date = $2'),
    ('photos', 'shop', 'select public.fn_outlet_photos($1, null)'),
    ('reminders', 'shop', 'select coalesce(jsonb_agg(x), ''[]'') from (select id, outlet_ids, weekdays, at, at_label, items, note from outlet_reminders where status = ''active'') x'),
    ('tasks', 'shop', 'select public.fn_stock_tasks($1)'),
    ('syrup', 'shop', 'select public.fn_syrup_state($1)'),
    ('gives', 'shop', 'select public.fn_cash_gives($1, $2 - 7, $2)'),
    ('pays', 'shop', 'select coalesce(jsonb_agg(x), ''[]'') from (select total_vnd, payment_method, paid_on from orders where outlet_id = $1 and business_date = $2 and status = ''active'' and not is_gift) x'),
    ('old_cash', 'shop', 'select coalesce(jsonb_agg(x order by x.business_date, x.seq_in_day), ''[]'') from (select id, seq_in_day, business_date, total_vnd, customer_name from orders where outlet_id = $1 and paid_on = $2 and status = ''active'' and payment_method = ''cash'' and not is_gift and total_vnd > 0) x'),
    ('shift', 'shop', 'select to_jsonb(public.fn_shift_expense($1, $2))'),
    ('after', 'shop', 'select public.fn_cash_after_count($1, $2)'),
    ('people', 'shop', 'select coalesce(jsonb_agg(x), ''[]'') from (select id, full_name, email from profiles where id in (select created_by from day_ends where outlet_id = $1 and business_date = $2 and status = ''active'' union select created_by from cash_opens where outlet_id = $1 and business_date = $2)) x'),
    ('cook', 'old', 'select public.fn_cook_batches($1, null)'),
    ('kstock', 'old', 'select public.fn_kitchen_stock($1)'),
    ('prep', 'old', 'select public.fn_prep($1)')) q(k, cho, lenh)
  loop
    continue when (r.cho = 'shop' and v_kitchen) or (r.cho = 'old' and (not v_kitchen or v_flow or v_err ? 'flow')) or (r.k = 'live' and v_end is null);
    begin
      v := null;
      execute r.lenh into v using p_outlet, p_date, p_all_handovers, v_end;
      v_out := v_out || jsonb_build_object(r.k, v);
      if r.k = 'flow' then v_flow := coalesce((v->>'on')::boolean, false); end if;
      if r.k = 'ends' then v_end := (v->0->>'business_date')::date; end if;
    exception when others then
      v_err := v_err || jsonb_build_object(r.k, sqlerrm);
    end;
  end loop;
  return v_out || jsonb_build_object('err', v_err);
end $$;
revoke all on function public.fn_home(uuid, date, boolean) from public, anon;
grant execute on function public.fn_home(uuid, date, boolean) to authenticated;
comment on function public.fn_home(uuid, date, boolean) is '0237: mọi số liệu của Trang chủ trong một lượt, bằng quyền của người gọi. Trang chủ cần thêm dữ liệu thì thêm một dòng ở đây, đừng gửi thêm lệnh riêng.';

-- 3. Mở app: hồ sơ, vai trò, cơ sở trong một lượt (trước là năm lệnh, chờ nhau ba chặng)
create or replace function public.fn_boot() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'profile', (select jsonb_build_object('id', p.id, 'email', p.email, 'full_name', p.full_name) from profiles p where p.id = auth.uid()),
    'org', coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'status', m.status)) from org_memberships m where m.user_id = auth.uid() and m.status = 'active'), '[]'),
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'outlet_id', m.outlet_id)) from memberships m where m.user_id = auth.uid() and m.status = 'active'), '[]'),
    'can_view_as', public.fn_can_view_as(),
    'outlets', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'model', o.model, 'settings', o.settings, 'price_list_id', o.price_list_id, 'org_id', o.org_id, 'kitchen_id', o.kitchen_id) order by o.name)
                          from outlets o where o.status <> 'closed'), '[]'))
$$;
revoke all on function public.fn_boot() from public, anon;
grant execute on function public.fn_boot() to authenticated;

-- 4. Danh mục trong một lượt (trước là bảy lệnh)
create or replace function public.fn_catalog(p_outlet uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'products', coalesce((select jsonb_agg(to_jsonb(x) order by x.sort_order) from products x), '[]'),
    'menu', coalesce((select jsonb_agg(jsonb_build_object('product_id', x.product_id, 'enabled', x.enabled, 'sort_order', x.sort_order)) from outlet_menu x where x.outlet_id = p_outlet), '[]'),
    'prices', coalesce((select jsonb_agg(jsonb_build_object('product_id', x.product_id, 'price_vnd', x.price_vnd, 'price_list_id', x.price_list_id, 'valid_from', x.valid_from, 'valid_to', x.valid_to)) from product_prices x), '[]'),
    'recipes', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'product_id', x.product_id, 'version', x.version, 'valid_from', x.valid_from, 'valid_to', x.valid_to, 'status', x.status,
                 'recipe_items', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', i.ingredient_id, 'qty', i.qty)) from recipe_items i where i.recipe_id = x.id), '[]'))) from recipes x where x.status = 'approved'), '[]'),
    'ingredients', coalesce((select jsonb_agg(to_jsonb(x) order by x.sort_order) from ingredients x where x.status = 'active' or x.cup_of is not null), '[]'),
    'batch_recipes', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('batch_recipe_items', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', i.ingredient_id, 'qty', i.qty)) from batch_recipe_items i where i.batch_recipe_id = x.id), '[]'))) from batch_recipes x where x.status = 'approved'), '[]'),
    'packaging', coalesce((select jsonb_agg(jsonb_build_object('ingredient_id', x.ingredient_id, 'qty_per_unit', x.qty_per_unit, 'consume_at', x.consume_at, 'product_kind', x.product_kind)) from packaging_rules x), '[]'))
$$;
revoke all on function public.fn_catalog(uuid) from public, anon;
grant execute on function public.fn_catalog(uuid) to authenticated;

-- 5. Số thông báo chưa đọc trên chuông (trước tải hết mã thông báo 30 ngày và mọi mã đã đọc về máy rồi mới đếm)
create or replace function public.fn_unread(p_outlet uuid, p_since timestamptz, p_user uuid) returns integer
language sql stable security invoker set search_path = public as $$
  select count(*)::int from notifications n
   where n.outlet_id = p_outlet and n.created_at >= p_since
     and not exists (select 1 from notification_reads r where r.notification_id = n.id and r.user_id = p_user)
$$;
revoke all on function public.fn_unread(uuid, timestamptz, uuid) from public, anon;
grant execute on function public.fn_unread(uuid, timestamptz, uuid) to authenticated;
