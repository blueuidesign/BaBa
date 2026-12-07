-- 0077 · Hàng hỏng chia Đã nấu · Gốc · Vật tư (Tùng duyệt Z16 bản 2, 07/12/2026)
-- Nguồn: docs/Thong_tin_cung_cap.md, các dòng Tùng 07/12 về hủy nguyên liệu đã nấu / gốc.
--   - Hủy nguyên liệu chia hai loại: đã nấu và gốc. Lý do của cả hai: Quá hạn, Hỏng, Đổ/rơi. Lý do ghi theo từng dòng.
--   - Đã nấu nhập theo gam đã nấu; tạm quy đổi 1 g nấu = 1 g gốc và VẪN trừ kho (hệ số của Hà tính sau).
--   - Mỗi dòng có ô chi tiết, không bắt buộc.
--   - Vật tư giữ lý do Vỡ/nứt, Móp/méo, Bẩn, Ướt, Nắp hỏng, Khác. "Khác" chỉ có ở vật tư.
-- Thay đổi (chỉ thêm, không đổi nghĩa cột cũ):
--   1) Lý do mới 'hong' (Hỏng). Các mã cũ vẫn hợp lệ để phiếu cũ đọc được.
--   2) waste_record_lines.cooked: true = nguyên liệu đã nấu, lượng là gam đã nấu, kho trừ 1-1 theo gam gốc.
--   3) waste_record_lines.note: ghi chú chi tiết của từng dòng.
--   4) _post_day_end_damage và fn_post_ingredient_waste nhận cooked, note theo từng dòng; màn Hủy nguyên liệu ghi lý do theo dòng.
-- Kiểm thử: tests/db/t_21_hang_hong_da_nau_goc.sql

alter table public.waste_records drop constraint if exists waste_records_reason_code_check;
alter table public.waste_records add constraint waste_records_reason_code_check
  check (reason_code in ('heo_dap', 'thoi_hong', 'moc', 'mot_sau', 'am', 'qua_han', 'roi_vai', 'khac', 'hong'));

alter table public.waste_record_lines drop constraint if exists waste_record_lines_reason_code_check;
alter table public.waste_record_lines add constraint waste_record_lines_reason_code_check
  check (reason_code is null or reason_code in ('heo_dap', 'thoi_hong', 'moc', 'mot_sau', 'am', 'qua_han', 'roi_vai', 'khac', 'hong',
                                                 'vo_nut', 'mop_meo', 'ban', 'uot', 'nap_hong'));

alter table public.waste_record_lines add column if not exists cooked boolean not null default false;
alter table public.waste_record_lines add column if not exists note text check (note is null or char_length(note) <= 200);
comment on column public.waste_record_lines.cooked is 'Nguyên liệu đã nấu (0077): qty là gam đã nấu, kho trừ tạm 1-1 theo gam gốc cho tới khi có hệ số quy đổi';
comment on column public.waste_record_lines.note is 'Ghi chú chi tiết của dòng (0077), không bắt buộc';

-- Kiểm tra các dòng hủy: số lượng, lý do theo nhóm, cờ đã nấu, ghi chú. Trả về câu lỗi hoặc null.
create or replace function public._waste_lines_error(p_org uuid, p_lines jsonb, p_allow_pack boolean)
returns text language plpgsql stable security definer set search_path to 'public' as $fn$
declare v_bad text;
begin
  if jsonb_typeof(coalesce(p_lines, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then
    return 'Chưa chọn nguyên liệu nào';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) x where coalesce((x->>'qty')::numeric, 0) <= 0) then
    return 'Số lượng hủy phải lớn hơn 0';
  end if;
  select string_agg(coalesce(i.name, 'không rõ'), ', ') into v_bad
    from jsonb_array_elements(p_lines) x left join ingredients i on i.id = (x->>'ingredient_id')::uuid and i.org_id = p_org
   where i.id is null or i.grp not in ('main', 'additive', 'made', 'packaging') or (i.grp = 'packaging' and not p_allow_pack);
  if v_bad is not null then return format('Không hủy được ở đây: %s', v_bad); end if;
  if exists (select 1 from jsonb_array_elements(p_lines) x where nullif(x->>'reason_code', '') is null) then
    return 'Mỗi dòng cần chọn một lý do';
  end if;
  select string_agg(i.name, ', ') into v_bad
    from jsonb_array_elements(p_lines) x join ingredients i on i.id = (x->>'ingredient_id')::uuid
   where (i.grp = 'packaging' and x->>'reason_code' not in ('vo_nut', 'mop_meo', 'ban', 'uot', 'nap_hong', 'khac'))
      or (i.grp <> 'packaging' and x->>'reason_code' not in ('qua_han', 'hong', 'roi_vai', 'heo_dap', 'thoi_hong', 'moc', 'mot_sau', 'am', 'khac'));
  if v_bad is not null then return format('Lý do không hợp lệ: %s', v_bad); end if;
  select string_agg(i.name, ', ') into v_bad
    from jsonb_array_elements(p_lines) x join ingredients i on i.id = (x->>'ingredient_id')::uuid
   where i.grp = 'packaging' and coalesce((x->>'cooked')::boolean, false);
  if v_bad is not null then return format('Vật tư không có loại đã nấu: %s', v_bad); end if;
  if exists (select 1 from jsonb_array_elements(p_lines) x where char_length(btrim(coalesce(x->>'note', ''))) > 200) then
    return 'Ghi chú mỗi dòng tối đa 200 ký tự';
  end if;
  return null;
end $fn$;
revoke all on function public._waste_lines_error(uuid, jsonb, boolean) from public, anon, authenticated;

-- Ghi các dòng của một phiếu hủy: gộp theo (nguyên liệu, lý do, đã nấu), nối ghi chú; trừ kho đủ lượng (đã nấu trừ 1-1).
create or replace function public._insert_waste_lines(p_waste uuid, p_outlet uuid, p_org uuid, p_date date, p_lines jsonb)
returns int language plpgsql security definer set search_path to 'public' as $fn$
declare v_total int;
begin
  insert into waste_record_lines (waste_id, ingredient_id, qty, unit_cost, amount_vnd, reason_code, cooked, note)
  select p_waste, x.ing, x.q, c.u, round(x.q * coalesce(c.u, 0))::int, x.r, x.ck, x.nt
    from (select (e->>'ingredient_id')::uuid ing, e->>'reason_code' r, coalesce((e->>'cooked')::boolean, false) ck,
                 sum((e->>'qty')::numeric) q, left(string_agg(nullif(btrim(coalesce(e->>'note', '')), ''), '; '), 200) nt
            from jsonb_array_elements(p_lines) e group by 1, 2, 3) x
    cross join lateral (select public._waste_unit_cost(p_org, x.ing, p_date) u) c;
  insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date)
  select p_outlet, ingredient_id, -sum(qty), 'waste', 'waste_records', p_waste, p_date
    from waste_record_lines where waste_id = p_waste group by ingredient_id;
  select coalesce(sum(amount_vnd), 0) into v_total from waste_record_lines where waste_id = p_waste;
  update waste_records set total_vnd = v_total where id = p_waste;
  return v_total;
end $fn$;
revoke all on function public._insert_waste_lines(uuid, uuid, uuid, date, jsonb) from public, anon, authenticated;

-- Hàng hỏng của Ghi cuối ngày (thay bản 0074): thêm cooked, note theo dòng
create or replace function public._post_day_end_damage(p_outlet uuid, p_date date, p_day_end uuid, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare v_org uuid; v_id uuid; v_total int; v_err text;
begin
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then return null; end if;
  select org_id into v_org from outlets where id = p_outlet;
  v_err := public._waste_lines_error(v_org, p_lines, true);
  if v_err is not null then raise exception 'Hàng hỏng: %', v_err using errcode = 'P0001'; end if;
  insert into waste_records (outlet_id, business_date, reason_code, note, day_end_id)
  values (p_outlet, p_date, 'khac', 'Ghi cuối ngày', p_day_end) returning id into v_id;
  v_total := public._insert_waste_lines(v_id, p_outlet, v_org, p_date, p_lines);
  return jsonb_build_object('id', v_id, 'total_vnd', v_total, 'lines', (select count(*) from waste_record_lines where waste_id = v_id));
end $fn$;
revoke all on function public._post_day_end_damage(uuid, date, uuid, jsonb) from public, anon, authenticated;

-- Màn Hủy nguyên liệu (thay bản 0071).
-- Cách mới: mỗi dòng có reason_code (Quá hạn, Hỏng, Đổ/rơi), cooked, note; phiếu không cần lý do chung (lưu 'khac', note null).
-- Cách cũ (lý do chung cho cả phiếu, dòng không có lý do) vẫn nhận, để bản app chưa cập nhật không lỗi.
create or replace function public.fn_post_ingredient_waste(p jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $fn$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_reason text := nullif(p->>'reason_code', '');
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_lines jsonb := coalesce(p->'lines', '[]'::jsonb);
  v_org uuid; v_id uuid; v_total int; v_err text;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then
    raise exception 'Bạn không có quyền ghi hủy ở cơ sở này' using errcode = '42501';
  end if;
  if v_client is not null then
    select id into v_id from waste_records where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_date > public.vn_today() then raise exception 'Không ghi hủy cho ngày chưa tới' using errcode = 'P0001'; end if;
  if v_date < public.vn_today() - 6 then raise exception 'Chỉ ghi hủy trong 7 ngày gần nhất' using errcode = 'P0001'; end if;
  if jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then raise exception 'Chưa chọn nguyên liệu nào' using errcode = 'P0001'; end if;

  if exists (select 1 from jsonb_array_elements(v_lines) x where nullif(x->>'reason_code', '') is null) then
    -- Cách cũ: lý do chung
    if v_reason is null then raise exception 'Chọn lý do hủy' using errcode = 'P0001'; end if;
    if v_reason not in ('heo_dap', 'thoi_hong', 'moc', 'mot_sau', 'am', 'qua_han', 'roi_vai', 'khac', 'hong') then
      raise exception 'Lý do hủy không hợp lệ' using errcode = 'P0001';
    end if;
    if v_reason = 'khac' and v_note is null then raise exception 'Chọn "Khác" thì ghi rõ lý do vào ô ghi chú' using errcode = 'P0001'; end if;
    v_lines := (select jsonb_agg(x || jsonb_build_object('reason_code', coalesce(nullif(x->>'reason_code', ''), v_reason))) from jsonb_array_elements(v_lines) x);
  else
    v_reason := 'khac';
  end if;

  select org_id into v_org from outlets where id = v_outlet;
  v_err := public._waste_lines_error(v_org, v_lines, false);
  if v_err is not null then raise exception '%', v_err using errcode = 'P0001'; end if;

  insert into waste_records (outlet_id, client_id, business_date, reason_code, note)
  values (v_outlet, v_client, v_date, v_reason, left(v_note, 200)) returning id into v_id;
  v_total := public._insert_waste_lines(v_id, v_outlet, v_org, v_date, v_lines);
  return jsonb_build_object('id', v_id, 'total_vnd', v_total,
    'no_cost', (select count(*) from waste_record_lines where waste_id = v_id and unit_cost is null));
end $fn$;
revoke all on function public.fn_post_ingredient_waste(jsonb) from public, anon;
grant execute on function public.fn_post_ingredient_waste(jsonb) to authenticated;
