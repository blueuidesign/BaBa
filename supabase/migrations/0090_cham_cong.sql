-- 0090 · Chấm công và Ghi đầu ngày (thiết kế CC01, CC01b, CC01c, CC03–CC07)
-- Nguồn: Tùng 08/12/2026 (13:49 và 16:05), ghi ở docs/Thong_tin_cung_cap.md:
--   · chấm vào trước 06:10 thì tính công từ 06:00; chấm sau 06:10 thì tính từ giờ chấm; giờ công kết thúc 11:00;
--   · chấm ra không quá 11:30; chấm ra sau 11:30 vẫn chỉ tính tới 11:00; về sớm trước 11:00 thì tính tới giờ chấm ra;
--   · hạn chấm công cuối cùng là 15:00, quên chấm ra sau đó thì ngày đó không tính công (Tùng 16:16);
--   · hôm trước chưa ghi cuối ngày thì chưa chấm công hôm nay được; nhân viên được ghi bù đúng ngày đó (Tùng 16:16);
--   · chủ đứng bán làm như nhân viên;
--   · ghi cuối ngày không quá 14:00; 15:00 báo chủ;
--   · mỗi lần chấm 2 ảnh cơ sở, không cần ảnh mặt; ảnh giữ 45 ngày;
--   · các mốc giờ dùng chung mọi cơ sở; bếp tạm thời không chấm công;
--   · Ghi đầu ngày là một chức năng chia bước: chấm công, ảnh, tiền có sẵn trong két.
-- Các mốc giờ nằm trong org_attendance_settings, không viết cứng trong code.
-- Chưa làm trong migration này: xóa ảnh quá 45 ngày, sửa công.

create table public.org_attendance_settings (
  org_id uuid primary key references public.orgs(id),
  checkin_deadline time not null default '06:10',
  work_start time not null default '06:00',
  work_end time not null default '11:00',
  checkout_deadline time not null default '11:30',
  checkout_last time not null default '15:00',
  day_end_deadline time not null default '14:00',
  owner_alert_time time not null default '15:00',
  photos_per_check integer not null default 2 check (photos_per_check between 0 and 6),
  photo_keep_days integer not null default 45 check (photo_keep_days > 0),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
insert into public.org_attendance_settings (org_id) select id from public.orgs on conflict do nothing;

-- Mỗi lần chấm là một dòng. Giờ lấy theo máy chủ.
create table public.attendance_events (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  outlet_id uuid not null references public.outlets(id),
  user_id uuid not null references public.profiles(id) default auth.uid(),
  business_date date not null,
  kind text not null check (kind in ('in', 'out')),
  at timestamptz not null default now(),
  note text,
  client_id uuid unique,
  unique (outlet_id, user_id, business_date, kind)
);
create index attendance_events_outlet_date on public.attendance_events (outlet_id, business_date);

create table public.attendance_photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.attendance_events(id),
  path text not null unique,
  client_id uuid unique,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  removed_at timestamptz  -- ảnh đã xóa khỏi kho ảnh sau thời hạn giữ; dòng này vẫn giữ để biết từng có ảnh
);
create index attendance_photos_event on public.attendance_photos (event_id);

-- Tiền đầu ngày: thêm số app gợi ý và ghi chú khi số đếm khác (TM01, TM02)
alter table public.cash_opens add column if not exists expected_vnd integer check (expected_vnd >= 0);
alter table public.cash_opens add column if not exists note text;

alter table public.org_attendance_settings enable row level security;
alter table public.attendance_events enable row level security;
alter table public.attendance_photos enable row level security;
create policy org_attendance_settings_read on public.org_attendance_settings for select to authenticated using (
  exists (select 1 from public.outlets o where o.org_id = org_attendance_settings.org_id and public.can_access_outlet(o.id)));
-- Nhân viên chỉ thấy công của mình; chủ cơ sở và admin thấy mọi người ở cơ sở
create policy attendance_events_read on public.attendance_events for select to authenticated using (
  public.can_manage_outlet(outlet_id) or (user_id = auth.uid() and public.can_access_outlet(outlet_id)));
create policy attendance_photos_read on public.attendance_photos for select to authenticated using (
  exists (select 1 from public.attendance_events e where e.id = attendance_photos.event_id
           and (public.can_manage_outlet(e.outlet_id) or (e.user_id = auth.uid() and public.can_access_outlet(e.outlet_id)))));

-- Công tính từ lúc nào: chấm không quá hạn thì từ giờ bắt đầu ca, quá hạn thì từ giờ chấm
create or replace function public.att_work_from(p_in time, p_deadline time, p_start time) returns time
language sql immutable as $$ select case when p_in <= p_deadline then p_start else p_in end $$;

-- Số phút công: từ lúc bắt đầu tính tới giờ kết thúc ca. Chấm ra sớm hơn giờ kết thúc thì tính tới giờ chấm ra;
-- chấm ra muộn hơn vẫn chỉ tính tới giờ kết thúc. Chưa có giờ ra (p_out null) thì tạm tính tới giờ kết thúc.
create or replace function public.att_work_minutes(p_in time, p_out time, p_deadline time, p_start time, p_end time) returns integer
language sql immutable as $$
  select greatest(0, (extract(epoch from (least(p_end, coalesce(p_out, p_end)) - public.att_work_from(p_in, p_deadline, p_start))) / 60)::int)
$$;

create or replace function public._att_settings(p_outlet uuid) returns public.org_attendance_settings
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings;
begin
  select a.* into s from org_attendance_settings a join outlets o on o.org_id = a.org_id where o.id = p_outlet;
  if not found then
    s.checkin_deadline := '06:10'; s.work_start := '06:00'; s.work_end := '11:00'; s.checkout_deadline := '11:30'; s.checkout_last := '15:00';
    s.day_end_deadline := '14:00'; s.owner_alert_time := '15:00'; s.photos_per_check := 2; s.photo_keep_days := 45;
  end if;
  return s;
end $$;
revoke all on function public._att_settings(uuid) from public, anon, authenticated;

create or replace function public.fn_attendance_settings(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  s := public._att_settings(p_outlet);
  return jsonb_build_object('checkin_deadline', to_char(s.checkin_deadline, 'HH24:MI'), 'work_start', to_char(s.work_start, 'HH24:MI'),
    'work_end', to_char(s.work_end, 'HH24:MI'), 'checkout_deadline', to_char(s.checkout_deadline, 'HH24:MI'), 'checkout_last', to_char(s.checkout_last, 'HH24:MI'),
    'day_end_deadline', to_char(s.day_end_deadline, 'HH24:MI'), 'owner_alert_time', to_char(s.owner_alert_time, 'HH24:MI'),
    'photos_per_check', s.photos_per_check, 'photo_keep_days', s.photo_keep_days,
    'server_now', to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI'));
end $$;

-- Ngày làm gần nhất trước hôm nay mà cơ sở chưa ghi cuối ngày; null khi không có. Ngày làm là ngày có người chấm công đầu ngày.
create or replace function public._att_pending_day(p_outlet uuid) returns date
language sql stable security definer set search_path = public as $$
  select d.business_date from (
    select max(business_date) as business_date from attendance_events where outlet_id = p_outlet and kind = 'in' and business_date < public.vn_today()) d
  where d.business_date is not null
    and not exists (select 1 from day_ends e where e.outlet_id = p_outlet and e.business_date = d.business_date and e.status = 'active')
$$;
revoke all on function public._att_pending_day(uuid) from public, anon, authenticated;

create or replace function public.fn_attendance_pending_day(p_outlet uuid) returns date
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return public._att_pending_day(p_outlet);
end $$;

-- Chấm công vào (kind = in) hoặc ra (kind = out). Giờ là giờ máy chủ lúc gọi.
create or replace function public.fn_check_attendance(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_kind text := coalesce(p->>'kind', 'in');
  v_date date := public.vn_today();
  v_id uuid; v_at timestamptz; v_t time; s org_attendance_settings; v_pending date;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then
    raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501';
  end if;
  if v_kind not in ('in', 'out') then raise exception 'Loại chấm công không hợp lệ' using errcode = 'P0001'; end if;
  if (select model from outlets where id = v_outlet) = 'KITCHEN' then
    raise exception 'Bếp chính chưa dùng chấm công' using errcode = 'P0001';
  end if;
  s := public._att_settings(v_outlet);
  select id, at into v_id, v_at from attendance_events where outlet_id = v_outlet and user_id = auth.uid() and business_date = v_date and kind = v_kind;
  if not found then
    if v_kind = 'in' then
      v_pending := public._att_pending_day(v_outlet);
      if v_pending is not null then
        raise exception 'Chưa chấm công được: ngày % chưa ghi cuối ngày. Ghi cuối ngày đó trước rồi quay lại chấm công.', to_char(v_pending, 'DD/MM') using errcode = 'P0001';
      end if;
    end if;
    if v_kind = 'out' and (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_last then
      raise exception 'Đã quá hạn chấm công cuối cùng %. Ngày hôm nay không được tính công.', to_char(s.checkout_last, 'HH24:MI') using errcode = 'P0001';
    end if;
    if v_kind = 'out' and not exists (select 1 from attendance_events where outlet_id = v_outlet and user_id = auth.uid() and business_date = v_date and kind = 'in') then
      raise exception 'Hôm nay bạn chưa chấm công đầu ngày nên chưa chấm ra được. Ghi đầu ngày trước.' using errcode = 'P0001';
    end if;
    insert into attendance_events (outlet_id, business_date, kind, note, client_id)
    values (v_outlet, v_date, v_kind, nullif(btrim(coalesce(p->>'note', '')), ''), v_client) returning id, at into v_id, v_at;
  end if;
  v_t := (v_at at time zone 'Asia/Ho_Chi_Minh')::time;
  return jsonb_build_object('id', v_id, 'kind', v_kind, 'at', v_at, 'time', to_char(v_t, 'HH24:MI'),
    'late', case when v_kind = 'in' then v_t > s.checkin_deadline else v_t > s.checkout_deadline end,
    'work_from', case when v_kind = 'in' then to_char(public.att_work_from(v_t, s.checkin_deadline, s.work_start), 'HH24:MI') end);
end $$;

-- Gắn ảnh vào lần chấm của chính mình. Ảnh nằm trong kho ảnh "attendance", đường dẫn bắt đầu bằng mã cơ sở.
create or replace function public.fn_add_attendance_photo(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_event uuid := (p->>'event_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_path text := nullif(btrim(coalesce(p->>'path', '')), '');
  e attendance_events; v_id uuid;
begin
  select * into e from attendance_events where id = v_event;
  if not found or auth.uid() is null or e.user_id <> auth.uid() or not public.can_access_outlet(e.outlet_id) then
    raise exception 'Chỉ gắn ảnh vào lần chấm công của chính mình' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from attendance_photos where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_path is null or v_path not like e.outlet_id::text || '/%' then
    raise exception 'Đường dẫn ảnh không đúng cơ sở' using errcode = 'P0001';
  end if;
  if (select count(*) from attendance_photos where event_id = v_event) >= 6 then
    raise exception 'Mỗi lần chấm công tối đa 6 ảnh' using errcode = 'P0001';
  end if;
  insert into attendance_photos (event_id, path, client_id) values (v_event, v_path, v_client) returning id into v_id;
  return jsonb_build_object('id', v_id, 'count', (select count(*) from attendance_photos where event_id = v_event));
end $$;

-- Xác nhận tiền có sẵn trong két đầu ngày. Số đếm khác số app gợi ý thì bắt buộc ghi chú.
create or replace function public.fn_confirm_cash_open(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_amount int := nullif(p->>'amount_vnd', '')::int;
  v_expected int := nullif(p->>'expected_vnd', '')::int;
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_date date := public.vn_today(); v_id uuid;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from cash_opens where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_amount is null or v_amount < 0 or v_expected < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
  if v_expected is not null and v_amount <> v_expected and v_note is null then
    raise exception 'Số đếm được khác số để lại hôm trước. Ghi chú lý do rồi lưu lại.' using errcode = 'P0001';
  end if;
  if exists (select 1 from day_closes where outlet_id = v_outlet and business_date = v_date and is_current) then
    raise exception 'Hôm nay đã chốt; mở khóa ngày trước khi sửa tiền đầu ngày' using errcode = 'P0001';
  end if;
  insert into cash_opens (outlet_id, client_id, business_date, amount_vnd, expected_vnd, note)
  values (v_outlet, v_client, v_date, v_amount, v_expected, v_note) returning id into v_id;
  return jsonb_build_object('id', v_id, 'diff_vnd', v_amount - coalesce(v_expected, v_amount));
end $$;

-- Ghi cuối ngày: giữ nguyên như 0082, chỉ nới một điều kiện để nhân viên ghi bù được ngày làm gần nhất còn thiếu
create or replace function public.fn_post_day_end(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $fn$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_cash int := nullif(p->>'cash_counted_vnd', '')::int;
  v_tr int := nullif(p->>'transfer_counted_vnd', '')::int;
  v_id uuid; v_left int; v_waste int; v_ecash int; v_etr int; v_open int; v_dmg jsonb;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then
    raise exception 'Bạn không có quyền ghi cuối ngày ở cơ sở này' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from day_ends where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  -- Nhân viên ghi cho hôm nay, và ghi bù đúng ngày làm gần nhất còn thiếu (0090: thiếu ngày đó thì chưa chấm công hôm nay được)
  if v_date <> public.vn_today() and not public.can_manage_outlet(v_outlet) and v_date is distinct from public._att_pending_day(v_outlet) then
    raise exception 'Nhân viên chỉ ghi cuối ngày cho hôm nay, hoặc ghi bù ngày làm gần nhất còn thiếu. Ngày khác thì nhờ chủ cơ sở.' using errcode = '42501';
  end if;
  if v_date > public.vn_today() then raise exception 'Không ghi cuối ngày cho ngày chưa tới' using errcode = 'P0001'; end if;
  if exists (select 1 from day_ends where outlet_id = v_outlet and business_date = v_date and status = 'active') then
    raise exception 'Ngày % đã ghi cuối ngày. Hoàn tác bản đó trước khi ghi lại.', to_char(v_date, 'DD/MM') using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x
              where coalesce((x->>'left_qty')::int, 0) < 0 or coalesce((x->>'waste_qty')::int, 0) < 0) then
    raise exception 'Số chai không được âm' using errcode = 'P0001';
  end if;
  select coalesce(sum(total_vnd) filter (where payment_method = 'cash'), 0), coalesce(sum(total_vnd) filter (where payment_method = 'transfer'), 0)
    into v_ecash, v_etr from orders where outlet_id = v_outlet and business_date = v_date and status = 'active' and not is_gift;
  select amount_vnd into v_open from cash_opens where outlet_id = v_outlet and business_date = v_date order by created_at desc limit 1;

  insert into day_ends (outlet_id, client_id, business_date, cash_counted_vnd, transfer_counted_vnd, cash_open_vnd, expected_cash_vnd, expected_transfer_vnd, money_note)
  values (v_outlet, v_client, v_date, v_cash, v_tr, v_open, v_ecash, v_etr, nullif(btrim(coalesce(p->>'money_note', '')), ''))
  returning id into v_id;
  insert into day_end_lines (day_end_id, product_id, left_qty, waste_qty)
  select v_id, (x->>'product_id')::uuid, coalesce((x->>'left_qty')::int, 0), coalesce((x->>'waste_qty')::int, 0)
    from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x
   where coalesce((x->>'left_qty')::int, 0) > 0 or coalesce((x->>'waste_qty')::int, 0) > 0;
  select coalesce(sum(left_qty), 0), coalesce(sum(waste_qty), 0) into v_left, v_waste from day_end_lines where day_end_id = v_id;
  update day_ends set left_total = v_left, waste_total = v_waste where id = v_id;

  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select v_outlet, n.ingredient_id, -sum(n.qty), 'waste', 'day_ends', v_id, v_date
    from day_end_lines l, lateral public._parts_stock_need(l.product_id, public.current_recipe(l.product_id, v_date), 'chai', null, l.waste_qty) n
   where l.day_end_id = v_id and l.waste_qty > 0
   group by n.ingredient_id having sum(n.qty) > 0;

  -- Hủy hàng hỏng (0074, 0082): có người hủy, người phụ trách
  v_dmg := public._post_day_end_damage(v_outlet, v_date, v_id, coalesce(p->'damage', '[]'::jsonb),
                                       nullif(p->>'damage_by', '')::uuid, nullif(p->>'damage_resp', '')::uuid);
  return jsonb_build_object('id', v_id, 'left_total', v_left, 'waste_total', v_waste, 'expected_cash_vnd', v_ecash, 'expected_transfer_vnd', v_etr,
                            'cash_open_vnd', v_open, 'damage', v_dmg);
end $fn$;

-- Bảng công: mỗi người mỗi ngày một dòng. Chủ cơ sở và admin thấy mọi người; nhân viên chỉ thấy mình.
create or replace function public.fn_attendance(p_outlet uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s org_attendance_settings; v_all boolean; r jsonb;
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  s := public._att_settings(p_outlet);
  v_all := public.can_manage_outlet(p_outlet);
  select coalesce(jsonb_agg(x order by (x->>'business_date') desc, x->>'name'), '[]'::jsonb) into r from (
    select jsonb_build_object(
      'user_id', i.user_id, 'name', coalesce(nullif(btrim(pr.full_name), ''), split_part(pr.email, '@', 1)), 'business_date', i.business_date,
      'in_id', i.id, 'in_at', i.at, 'in_time', to_char(ti.t, 'HH24:MI'), 'in_note', i.note, 'in_late', ti.t > s.checkin_deadline,
      'work_from', to_char(public.att_work_from(ti.t, s.checkin_deadline, s.work_start), 'HH24:MI'),
      'work_minutes', case when o.id is null and cl.closed then 0
                           else public.att_work_minutes(ti.t, (o.at at time zone 'Asia/Ho_Chi_Minh')::time, s.checkin_deadline, s.work_start, s.work_end) end,
      'no_credit', o.id is null and cl.closed,
      'out_id', o.id, 'out_at', o.at, 'out_time', to_char((o.at at time zone 'Asia/Ho_Chi_Minh')::time, 'HH24:MI'),
      'out_late', o.id is not null and (o.at at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_deadline,
      'out_missing', o.id is null and (i.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_deadline),
      'out_early', o.id is not null and (o.at at time zone 'Asia/Ho_Chi_Minh')::time < s.work_end,
      'day_end_at', de.created_at,
      'day_end_late', de.id is not null and ((de.created_at at time zone 'Asia/Ho_Chi_Minh')::date > i.business_date or (de.created_at at time zone 'Asia/Ho_Chi_Minh')::time > s.day_end_deadline),
      'day_end_missing', de.id is null and (i.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.day_end_deadline),
      'in_photos', coalesce((select jsonb_agg(ph.path order by ph.created_at) from attendance_photos ph where ph.event_id = i.id and ph.removed_at is null), '[]'::jsonb),
      'out_photos', coalesce((select jsonb_agg(ph.path order by ph.created_at) from attendance_photos ph where ph.event_id = o.id and ph.removed_at is null), '[]'::jsonb)) as x
    from attendance_events i
    cross join lateral (select (i.at at time zone 'Asia/Ho_Chi_Minh')::time as t) ti
    -- Hết hạn chấm công cuối cùng mà chưa chấm ra thì ngày đó không tính công
    cross join lateral (select (i.business_date < public.vn_today() or (now() at time zone 'Asia/Ho_Chi_Minh')::time > s.checkout_last) as closed) cl
    join profiles pr on pr.id = i.user_id
    left join attendance_events o on o.outlet_id = i.outlet_id and o.user_id = i.user_id and o.business_date = i.business_date and o.kind = 'out'
    left join day_ends de on de.outlet_id = i.outlet_id and de.business_date = i.business_date and de.status = 'active'
    where i.outlet_id = p_outlet and i.kind = 'in' and i.business_date between p_from and p_to
      and (v_all or i.user_id = auth.uid())) q;
  return r;
end $$;

revoke all on function public.fn_attendance_pending_day(uuid) from public, anon;
grant execute on function public.fn_attendance_pending_day(uuid) to authenticated;
revoke all on function public.fn_attendance_settings(uuid), public.fn_check_attendance(jsonb), public.fn_add_attendance_photo(jsonb),
  public.fn_confirm_cash_open(jsonb), public.fn_attendance(uuid, date, date) from public, anon;
grant execute on function public.fn_attendance_settings(uuid), public.fn_check_attendance(jsonb), public.fn_add_attendance_photo(jsonb),
  public.fn_confirm_cash_open(jsonb), public.fn_attendance(uuid, date, date) to authenticated;

-- Kho ảnh chấm công (Supabase Storage): riêng tư; đường dẫn <mã cơ sở>/<ngày>/<tên file>.
-- Người có quyền ở cơ sở được tải ảnh lên và xem ảnh của cơ sở đó (ảnh chụp quầy, không có mặt người). Không ai sửa, xóa qua app.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if;  -- database kiểm thử không có Storage
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('attendance', 'attendance', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do nothing;
  execute $p$create policy attendance_upload on storage.objects for insert to authenticated
    with check (bucket_id = 'attendance' and public.can_access_outlet(((storage.foldername(name))[1])::uuid))$p$;
  execute $p$create policy attendance_view on storage.objects for select to authenticated
    using (bucket_id = 'attendance' and public.can_access_outlet(((storage.foldername(name))[1])::uuid))$p$;
end $$;
