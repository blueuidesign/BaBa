-- 0190: Lịch nhắc việc theo thứ và giờ chụp ảnh cơ sở 07:00–08:00 (Hà nhắn, Tùng duyệt 22/12/2026 10:48; thiết kế HN06–HN07, NL01–NL02, QT02, TK06).
-- Lịch nhắc chỉ để đọc: không đánh dấu xong, không báo cáo. Nhắc có giờ thì gửi thông báo cho người đã chấm công ở chi nhánh đó;
-- nhắc không giờ ("Lúc vắng khách") chỉ hiện trên Trang chủ và Quy trình ca.
-- Sửa = đóng bản cũ (replaced) và ghi bản mới, ngừng = stopped; không xóa dòng nào. root_id giữ nguyên qua các bản.

create table if not exists public.outlet_reminders (
  id uuid primary key default gen_random_uuid(),
  root_id uuid not null,
  client_id uuid unique,
  org_id uuid not null references public.orgs(id),
  outlet_ids uuid[] not null check (cardinality(outlet_ids) > 0),
  weekdays smallint[] not null check (cardinality(weekdays) > 0 and weekdays <@ array[2, 3, 4, 5, 6, 7, 8]::smallint[]),  -- 2 = thứ Hai … 8 = Chủ nhật
  at time,                        -- null: lúc vắng khách, không gửi thông báo
  at_label text,                  -- chữ đi sau giờ, vd "sau khi dọn hàng xong"
  items text[] not null check (cardinality(items) > 0),
  note text,
  status text not null default 'active' check (status in ('active', 'replaced', 'stopped')),
  edit_of uuid references public.outlet_reminders(id),
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default clock_timestamp(),
  ended_by uuid references public.profiles(id),
  ended_at timestamptz
);
create unique index if not exists outlet_reminders_one_active on public.outlet_reminders (root_id) where status = 'active';
alter table public.outlet_reminders enable row level security;
drop policy if exists outlet_reminders_read on public.outlet_reminders;
create policy outlet_reminders_read on public.outlet_reminders for select to authenticated
  using (exists (select 1 from unnest(outlet_ids) o where public.can_access_outlet(o)));

-- Thêm (không có id) hoặc sửa (có id). Phải quản lý được MỌI chi nhánh của bản cũ và bản mới, vì sửa là đổi cho tất cả chi nhánh đó.
create or replace function public.fn_save_reminder(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_client uuid := (p->>'client_id')::uuid; v_old outlet_reminders; v_id uuid := gen_random_uuid(); v_done outlet_reminders;
  v_outlets uuid[]; v_days smallint[]; v_items text[]; v_at time := nullif(p->>'at', '')::time; v_orgs uuid[];
begin
  if auth.uid() is null then raise exception 'Chưa đăng nhập' using errcode = '42501'; end if;
  if v_client is null then raise exception 'Thiếu client_id' using errcode = 'P0001'; end if;

  select array_agg(distinct x::uuid) into v_outlets from jsonb_array_elements_text(coalesce(p->'outlet_ids', '[]'::jsonb)) x;
  select array_agg(distinct x::smallint order by x::smallint) into v_days from jsonb_array_elements_text(coalesce(p->'weekdays', '[]'::jsonb)) x;
  select array_agg(btrim(x) order by n) into v_items from jsonb_array_elements_text(coalesce(p->'items', '[]'::jsonb)) with ordinality e(x, n) where btrim(x) <> '';
  if v_outlets is null then raise exception 'Chưa chọn chi nhánh nào để nhắc. Chọn ít nhất một chi nhánh.' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(v_outlets) o where not public.can_manage_outlet(o)) then
    raise exception 'Chỉ chủ cơ sở và admin đặt được lịch nhắc cho chi nhánh này' using errcode = '42501';
  end if;

  -- Gửi lại cùng một lần lưu: trả về bản đã ghi
  select * into v_done from outlet_reminders where client_id = v_client;
  if found then return v_done.id; end if;

  if v_days is null then raise exception 'Chưa chọn ngày nhắc. Chọn ít nhất một ngày trong tuần.' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(v_days) d where d not between 2 and 8) then raise exception 'Ngày trong tuần không hợp lệ' using errcode = 'P0001'; end if;
  if v_items is null then raise exception 'Chưa ghi việc cần nhắc. Ghi ít nhất một việc.' using errcode = 'P0001'; end if;
  if cardinality(v_items) > 10 or exists (select 1 from unnest(v_items) i where char_length(i) > 120)
     or char_length(coalesce(p->>'note', '')) > 200 or char_length(coalesce(p->>'at_label', '')) > 60 then
    raise exception 'Nội dung nhắc dài quá: tối đa 10 việc, mỗi việc 120 ký tự, ghi chú 200 ký tự' using errcode = 'P0001';
  end if;
  if exists (select 1 from outlets where id = any (v_outlets) and model = 'KITCHEN') then raise exception 'Lịch nhắc chỉ dùng cho chi nhánh, không dùng cho bếp' using errcode = 'P0001'; end if;
  select array_agg(distinct org_id) into v_orgs from outlets where id = any (v_outlets);
  if cardinality(v_orgs) <> 1 then raise exception 'Các chi nhánh phải cùng một chuỗi' using errcode = 'P0001'; end if;

  if p->>'id' is not null then
    select * into v_old from outlet_reminders where id = (p->>'id')::uuid for update;
    if not found or exists (select 1 from unnest(v_old.outlet_ids) o where not public.can_manage_outlet(o)) then
      raise exception 'Không sửa được nhắc việc này: bạn cần quản lý mọi chi nhánh đang được nhắc' using errcode = '42501';
    end if;
    if v_old.status <> 'active' then raise exception 'Nhắc việc này vừa được sửa hoặc ngừng ở máy khác. Mở lại Lịch nhắc để xem bản mới.' using errcode = 'P0001'; end if;
    update outlet_reminders set status = 'replaced', ended_by = auth.uid(), ended_at = clock_timestamp() where id = v_old.id;
  end if;

  insert into outlet_reminders (id, root_id, client_id, org_id, outlet_ids, weekdays, at, at_label, items, note, edit_of)
  values (v_id, coalesce(v_old.root_id, v_id), v_client, v_orgs[1], v_outlets, v_days, v_at,
          case when v_at is not null then nullif(btrim(p->>'at_label'), '') end, v_items, nullif(btrim(p->>'note'), ''), v_old.id);
  return v_id;
end $$;
revoke all on function public.fn_save_reminder(jsonb) from public, anon;
grant execute on function public.fn_save_reminder(jsonb) to authenticated;

-- Ngừng nhắc: giữ dòng cũ, chỉ đổi trạng thái. Bấm lại lần nữa thì không báo lỗi.
create or replace function public.fn_cancel_reminder(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v outlet_reminders;
begin
  select * into v from outlet_reminders where id = p_id for update;
  if not found or exists (select 1 from unnest(v.outlet_ids) o where not public.can_manage_outlet(o)) then
    raise exception 'Không ngừng được nhắc việc này: bạn cần quản lý mọi chi nhánh đang được nhắc' using errcode = '42501';
  end if;
  if v.status = 'stopped' then return; end if;
  if v.status = 'replaced' then raise exception 'Nhắc việc này vừa được sửa ở máy khác. Mở lại Lịch nhắc để xem bản mới.' using errcode = 'P0001'; end if;
  update outlet_reminders set status = 'stopped', ended_by = auth.uid(), ended_at = clock_timestamp() where id = p_id;
end $$;
revoke all on function public.fn_cancel_reminder(uuid) from public, anon;
grant execute on function public.fn_cancel_reminder(uuid) to authenticated;

-- Việc nền 10 phút một lần: tới giờ thì báo người đã chấm công ở chi nhánh và chưa chấm ra; chấm công sau giờ nhắc thì nhận ở lượt chạy kế tiếp.
-- Không ai chấm công thì không gửi. Mỗi người mỗi nhắc việc một lần trong ngày (dedupe theo root_id nên sửa nhắc việc giữa ngày không gửi lại).
create or replace function public.fn_job_weekly_reminders(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_date date := (p_now at time zone 'Asia/Ho_Chi_Minh')::date;
  v_t time := (p_now at time zone 'Asia/Ho_Chi_Minh')::time;
  v_wd smallint := extract(isodow from v_date)::smallint + 1;
  r record; v_before int; v_after int;
begin
  select count(*) into v_before from notifications where dedupe_key like 'reminder-%';
  for r in
    select m.root_id, m.items, m.note, o.id as outlet_id, i.user_id
      from outlet_reminders m
      cross join lateral unnest(m.outlet_ids) u(outlet_id)
      join outlets o on o.id = u.outlet_id
      join (select distinct a.outlet_id, a.user_id from attendance_events a where a.business_date = v_date and a.kind = 'in') i on i.outlet_id = o.id
     where m.status = 'active' and m.at is not null and v_t >= m.at and v_wd = any (m.weekdays)
       and not exists (select 1 from attendance_events x where x.outlet_id = o.id and x.user_id = i.user_id and x.business_date = v_date and x.kind = 'out')
  loop
    perform public._notify(r.outlet_id, 'info', 'info', 'Nhắc việc: ' || array_to_string(r.items, '; '), coalesce(r.note, 'Chỉ để nhắc, không cần báo cáo.'), '/lich-nhac',
      'reminder-' || r.root_id || '-' || r.outlet_id || '-' || r.user_id || '-' || v_date, 'user', r.user_id);
  end loop;
  select count(*) into v_after from notifications where dedupe_key like 'reminder-%';
  return v_after - v_before;
end $$;
revoke all on function public.fn_job_weekly_reminders(timestamptz) from public, anon, authenticated;
select cron.schedule('baba-weekly-reminders', '*/10 * * * *', $$ select public.fn_job_weekly_reminders() $$);

-- Hai nhắc việc Hà gửi 22/12, cho Gò Dầu và Phan Văn Hớn
do $$
declare v_org uuid; v_outlets uuid[]; a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
begin
  select org_id, array_agg(id order by name) into v_org, v_outlets from outlets where name in ('Gò Dầu', 'Phan Văn Hớn') and model <> 'KITCHEN' group by org_id limit 1;
  if v_outlets is null or exists (select 1 from outlet_reminders) then return; end if;
  insert into outlet_reminders (id, root_id, org_id, outlet_ids, weekdays, at, at_label, items, note) values
    (a, a, v_org, v_outlets, '{2,4,6}', '06:10', 'sau khi dọn hàng xong', array['Ngâm hạt điều, óc chó', 'Hấp bí đỏ, bắp'], 'Lượng ngâm, nấu đủ cho 2 ngày'),
    (b, b, v_org, v_outlets, '{3,5,7}', null, null, array['Dán tem chai, ly', 'Cột card chai, ly'], null);
end $$;

-- Chụp ảnh cơ sở 07:00–08:00 (trước là 07:15), chung mọi chi nhánh; vẫn sửa được ở Thiết lập
alter table public.org_attendance_settings alter column photo_until set default '08:00';
update public.org_attendance_settings set photo_until = '08:00' where photo_until = '07:15';
do $$
declare v_def text; v_new text;
begin
  -- _att_settings: giá trị mặc định khi chuỗi chưa có dòng thiết lập
  select pg_get_functiondef('public._att_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, 's.photo_until := ''07:15''', 's.photo_until := ''08:00''');
  if v_new = v_def then raise exception 'không vá được _att_settings (0190)'; end if;
  execute v_new;
end $$;
