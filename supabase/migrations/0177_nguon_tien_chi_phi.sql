-- 0177 (Tùng 14/12/2026 10:41, duyệt N1–N8 lúc 10:48, duyệt thiết kế NT01–NT08 và "code đi nhé" lúc 11:09):
-- mỗi khoản chi và mỗi phiếu nhập kho có Nguồn tiền: 'till' = Tiền két (trừ két, hiện ở Kiểm tiền),
-- 'outside' = Không lấy từ két (không trừ két). Mặc định theo vai trò ở cơ sở đang ghi: chủ cơ sở và admin
-- 'outside' (kể cả khi chủ đang đứng ca), nhân viên 'till'. Không còn xét giờ chấm ra (thay 0168).
-- Khoản ghi trước khi bật tính năng có cash_source null và tính đúng như cách cũ (0141/0165/0168), nên không
-- báo cáo cũ nào đổi số (N3). Bật bằng cờ org_cash_settings.expense_cash_source_on (mặc định tắt).

alter table public.expenses add column if not exists cash_source text check (cash_source in ('till', 'outside'));
alter table public.purchases add column if not exists cash_source text check (cash_source in ('till', 'outside'));
alter table public.org_cash_settings add column if not exists expense_cash_source_on boolean not null default false;
comment on column public.expenses.cash_source is '0177: till = Tiền két (trừ két), outside = Không lấy từ két; null = ghi trước khi bật, tính theo cách cũ';
comment on column public.purchases.cash_source is '0177: nguồn tiền của phiếu nhập, chép sang khoản chi phiếu sinh ra';

-- Cờ bật tính năng của chuỗi chứa cơ sở
create or replace function public._cash_source_on(p_outlet uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.expense_cash_source_on from outlets o join org_cash_settings s on s.org_id = o.org_id where o.id = p_outlet), false)
$$;
revoke all on function public._cash_source_on(uuid) from public, anon, authenticated;

-- Mặc định theo vai trò (N1): chủ cơ sở đó hoặc admin → outside; nhân viên → till
create or replace function public._default_cash_source(p_outlet uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when public.can_manage_outlet(p_outlet) then 'outside' else 'till' end
$$;
revoke all on function public._default_cash_source(uuid) from public, anon, authenticated;

-- Nguồn tiền sẽ lưu: cờ tắt → null (cách cũ); có giá trị hợp lệ → giữ; trống → mặc định theo vai trò
create or replace function public._cash_source_pick(p_outlet uuid, p_val text) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._cash_source_on(p_outlet) then return null; end if;
  if nullif(p_val, '') is null then return public._default_cash_source(p_outlet); end if;
  if p_val not in ('till', 'outside') then raise exception 'Chọn nguồn tiền: Tiền két hoặc Không lấy từ két' using errcode = 'P0001'; end if;
  return p_val;
end $$;
revoke all on function public._cash_source_pick(uuid, text) from public, anon, authenticated;

-- Màn ghi chi phí, nhập hàng hỏi: tính năng bật chưa, mặc định của người đang dùng là gì
create or replace function public.fn_cash_source_default(p_outlet uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_access_outlet(p_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  return jsonb_build_object('on', public._cash_source_on(p_outlet), 'default', public._default_cash_source(p_outlet));
end $$;
revoke all on function public.fn_cash_source_default(uuid) from public, anon;
grant execute on function public.fn_cash_source_default(uuid) to authenticated;

-- Một khoản chi có đang trừ két không. Có nguồn tiền thì theo nguồn tiền (N2: không xét giờ chấm);
-- chưa có (khoản cũ) thì đúng quy tắc cũ: từ 10/12 khoản ghi trước giờ chấm ra đầu tiên (0168), trước đó khoản của người có chấm vào (0141).
-- Dùng được như cột tính sẵn khi đọc bảng expenses qua API: select('*,in_till').
create or replace function public.in_till(e public.expenses) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when e.cash_source is not null then e.cash_source = 'till'
    when e.spent_on >= date '2026-12-10' then
      e.created_at <= coalesce((select min(a.at) from attendance_events a
                                 where a.outlet_id = e.outlet_id and a.business_date = e.spent_on and a.kind = 'out'), 'infinity'::timestamptz)
    else e.created_by in (select a.user_id from attendance_events a where a.outlet_id = e.outlet_id and a.business_date = e.spent_on and a.kind = 'in')
  end
$$;
revoke all on function public.in_till(public.expenses) from public, anon;
grant execute on function public.in_till(public.expenses) to authenticated;

-- Chi từ két của một ngày (tên cũ: chi trong ca). Mọi chỗ tính két (_cash_live, _cash_after_count, chụp day_ends) gọi hàm này.
create or replace function public._shift_expense(p_outlet uuid, p_date date) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(e.amount_vnd), 0)::int from expenses e
   where e.outlet_id = p_outlet and e.spent_on = p_date and e.status = 'active' and public.in_till(e)
$$;
revoke all on function public._shift_expense(uuid, date) from public, anon, authenticated;

-- Ghi khoản chi: nhận cash_source (bản 0131 + nguồn tiền)
create or replace function public.fn_post_expense_v2(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_amount int := (p->>'amount_vnd')::int;
  v_date date := coalesce(nullif(p->>'spent_on', '')::date, public.vn_today());
  v_cat expense_categories;
  v_name text := nullif(trim(p->>'item_name'), '');
  v_ing ingredients;
  v_qty numeric := nullif(p->>'qty', '')::numeric;
  v_pur uuid; v_id uuid; v_stock boolean := false; v_src text;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ghi chi phí ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from expenses where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_amount is null or v_amount <= 0 then raise exception 'Số tiền phải lớn hơn 0' using errcode = 'P0001'; end if;
  if v_date > public.vn_today() then raise exception 'Không ghi chi phí cho ngày chưa tới' using errcode = 'P0001'; end if;
  v_src := public._cash_source_pick(v_outlet, p->>'cash_source');
  select c.* into v_cat from expense_categories c join outlets o on o.org_id = c.org_id
   where c.id = (p->>'category_id')::uuid and o.id = v_outlet and c.valid_to is null and c.status = 'active';
  if v_cat.id is null then raise exception 'Chọn loại chi' using errcode = 'P0001'; end if;
  if v_cat.code = 'dau_tu' then
    select * into v_cat from expense_categories where org_id = v_cat.org_id and code = 'dt_may' and valid_to is null;
  end if;
  if v_name is null then v_name := v_cat.name; end if;
  if char_length(v_name) > 120 then raise exception 'Tên khoản chi dài quá 120 ký tự' using errcode = 'P0001'; end if;

  if nullif(p->>'ingredient_id', '') is not null then
    select i.* into v_ing from ingredients i join outlets o on o.org_id = i.org_id
     where i.id = (p->>'ingredient_id')::uuid and o.id = v_outlet;
    if v_ing.id is null then raise exception 'Không tìm thấy món trong kho' using errcode = 'P0001'; end if;
    if v_cat.ingredient_grp is null or v_ing.grp <> v_cat.ingredient_grp then
      raise exception '% không thuộc loại %', v_ing.name, v_cat.name using errcode = 'P0001';
    end if;
  end if;
  if v_qty is not null and v_qty <= 0 then raise exception 'Số lượng phải lớn hơn 0' using errcode = 'P0001'; end if;

  if v_ing.id is not null and v_qty is not null then
    v_pur := (public.fn_post_purchase(jsonb_build_object(
      'outlet_id', v_outlet, 'business_date', v_date, 'total_vnd', v_amount, 'skip_expense', true, 'cash_source', v_src,
      'note', coalesce(nullif(trim(p->>'note'), ''), 'Ghi từ màn Chi phí'),
      'lines', jsonb_build_array(jsonb_build_object(
         'ingredient_id', v_ing.id, 'qty', v_qty * v_ing.purchase_factor,
         'unit_cost_vnd', round(v_amount / (v_qty * v_ing.purchase_factor))::int)))) ->> 'id')::uuid;
    v_stock := true;
  end if;

  insert into expenses (outlet_id, client_id, spent_on, category, amount_vnd, note, source, category_id, item_name,
                        ingredient_id, qty, purchase_id, replaces_id, created_by, cash_source)
  values (v_outlet, v_client, v_date, v_cat.legacy_category, v_amount, nullif(trim(p->>'note'), ''), 'manual', v_cat.id, v_name,
          v_ing.id, case when v_stock then v_qty end, v_pur, nullif(p->>'replaces_id', '')::uuid, auth.uid(), v_src)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'stock_applied', v_stock, 'purchase_id', v_pur, 'cash_source', v_src);
end $$;

-- Sửa khoản chi: không gửi nguồn tiền thì giữ nguồn của bản cũ (khoản cũ: theo cách tính cũ), không lấy mặc định theo vai trò
create or replace function public.fn_edit_expense(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v expenses; v_r jsonb; v_new jsonb;
begin
  select * into v from expenses where id = p_id;
  if not found or not public.can_access_outlet(v.outlet_id) then raise exception 'Không tìm thấy khoản chi' using errcode = '42501'; end if;
  if not public.can_manage_outlet(v.outlet_id) and not public._own_recent(v.outlet_id, v.created_by, v.spent_on) then
    raise exception 'Bạn chỉ sửa, hủy được khoản chi do chính mình ghi trong 7 ngày gần đây. Nhờ chủ cơ sở sửa giúp.' using errcode = '42501';
  end if;
  if v.status <> 'active' then raise exception 'Khoản chi này đã được sửa hoặc hủy' using errcode = 'P0001'; end if;
  if v.source = 'purchase' then raise exception 'Khoản này tự ghi từ phiếu nhập kho. Sửa ở phiếu nhập trong Lịch sử.' using errcode = 'P0001'; end if;
  if nullif(p->>'cash_source', '') is null then
    p := p || jsonb_build_object('cash_source', coalesce(v.cash_source, case when public.in_till(v) then 'till' else 'outside' end));
  end if;
  v_r := public.fn_reverse_expense(p_id, coalesce(nullif(trim(p->>'reason'), ''), 'Sửa khoản chi'));
  v_new := public.fn_post_expense_v2((p - 'reason') || jsonb_build_object('outlet_id', v.outlet_id, 'replaces_id', p_id));
  return v_new || jsonb_build_object('negative_stock', v_r->'negative_stock');
end $$;

-- Nhập hàng: nhận cash_source, lưu ở phiếu và ở khoản chi phiếu sinh ra (bản 0136 + nguồn tiền)
create or replace function public.fn_post_purchase(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_outlet uuid := (p->>'outlet_id')::uuid;
  v_client uuid := nullif(p->>'client_id', '')::uuid;
  v_date date := coalesce(nullif(p->>'business_date', '')::date, public.vn_today());
  v_total int := nullif(p->>'total_vnd', '')::int;
  v_skip boolean := coalesce((p->>'skip_expense')::boolean, false);
  v_id uuid; v_n int := 0; r record; v_sum numeric; v_left int; v_cnt int; v_i int := 0; v_amt int;
  v_sup text; v_src text;
begin
  if auth.uid() is null or not public.can_access_outlet(v_outlet) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v_client is not null then
    select id into v_id from purchases where client_id = v_client;
    if found then return jsonb_build_object('id', v_id, 'duplicate', true); end if;
  end if;
  if v_date > public.vn_today() then raise exception 'Không nhập hàng cho ngày chưa tới' using errcode = 'P0001'; end if;
  v_src := public._cash_source_pick(v_outlet, p->>'cash_source');
  insert into purchases (outlet_id, client_id, supplier_id, business_date, total_vnd, note, receipt_url, cash_source)
  values (v_outlet, v_client, nullif(p->>'supplier_id', '')::uuid, v_date, v_total, p->>'note', p->>'receipt_url', v_src)
  returning id into v_id;
  for r in select (x->>'ingredient_id')::uuid as ingredient_id, (x->>'qty')::numeric as qty,
                  nullif(x->>'unit_cost_vnd', '')::int as unit_cost_vnd, nullif(x->>'expires_at', '')::date as expires_at
             from jsonb_array_elements(coalesce(p->'lines', '[]'::jsonb)) x loop
    continue when r.qty is null or r.qty <= 0;
    insert into purchase_lines (purchase_id, ingredient_id, qty, unit_cost_vnd, expires_at)
    values (v_id, r.ingredient_id, r.qty, r.unit_cost_vnd, r.expires_at);
    insert into stock_movements (outlet_id, ingredient_id, qty_delta, reason, ref_table, ref_id, business_date, lot_id, expires_at, unit_cost_vnd)
    values (v_outlet, r.ingredient_id, r.qty, 'purchase', 'purchases', v_id, v_date, v_id, r.expires_at, r.unit_cost_vnd);
    update outlet_ingredient_settings set on_order_until = null where outlet_id = v_outlet and ingredient_id = r.ingredient_id;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Chưa có vật tư nào để nhập' using errcode = 'P0001'; end if;

  if coalesce(v_total, 0) > 0 and not v_skip then
    select s.name into v_sup from suppliers s join purchases pu on pu.supplier_id = s.id where pu.id = v_id;
    create temp table if not exists _pg (code text, val numeric, names text, n int, ing uuid, qty numeric, first_ord int) on commit drop;
    truncate _pg;
    insert into _pg
    select public.expense_code_for_grp(coalesce((select g.grp from ingredients g where g.id = public._dry_of(i.id) and g.id <> i.id), i.grp)), sum(pl.qty * coalesce(pl.unit_cost_vnd, 0)),
           string_agg(i.name, ', ' order by pl.id), count(*),
           case when count(*) = 1 then min(i.id::text)::uuid end,
           case when count(*) = 1 then round(sum(pl.qty / nullif(i.purchase_factor, 0)), 3) end,
           min(i.sort_order)
      from purchase_lines pl join ingredients i on i.id = pl.ingredient_id
     where pl.purchase_id = v_id
     group by 1;
    select coalesce(sum(val), 0), count(*) into v_sum, v_cnt from _pg;
    v_left := v_total;
    for r in select * from _pg order by val desc, first_ord loop
      v_i := v_i + 1;
      v_amt := case when v_i = v_cnt then v_left
                    when v_sum > 0 then round(v_total * r.val / v_sum)::int
                    else 0 end;
      if v_sum = 0 and v_i < v_cnt then continue; end if;
      v_left := v_left - v_amt;
      continue when v_amt = 0;
      insert into expenses (outlet_id, spent_on, category, amount_vnd, note, source, ref_id, purchase_id, category_id,
                            item_name, ingredient_id, qty, created_by, cash_source)
      select v_outlet, v_date, 'nhap_hang', v_amt, coalesce('Nhập hàng · ' || v_sup, 'Nhập hàng'), 'purchase', v_id, v_id, c.id,
             r.names, r.ing, r.qty, auth.uid(), v_src
        from outlets o join expense_categories c on c.org_id = o.org_id and c.code = r.code and c.valid_to is null
       where o.id = v_outlet;
    end loop;
  end if;
  return jsonb_build_object('id', v_id, 'lines', v_n, 'cash_source', v_src);
end $$;

-- Sửa phiếu nhập: không gửi nguồn tiền thì giữ nguồn của phiếu cũ (phiếu cũ chưa có: theo khoản chi của nó, cách tính cũ)
create or replace function public.fn_edit_purchase(p_id uuid, p_reason text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v purchases; v_new jsonb; v_rev jsonb; v_exp expenses; v_new_id uuid; v_total int; v_ing ingredients; v_n int; v_cat expense_categories;
        v_src text; v_any expenses;
begin
  select * into v from purchases where id = p_id for update;
  if not found or not public.can_manage_outlet(v.outlet_id) then raise exception 'Chỉ chủ cơ sở sửa được phiếu nhập' using errcode = '42501'; end if;
  if v.status <> 'posted' then raise exception 'Phiếu nhập này đã được hủy hoặc đã sửa' using errcode = 'P0001'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Cần ghi lý do sửa' using errcode = 'P0001'; end if;
  select * into v_exp from expenses where purchase_id = p_id and source = 'manual' and status = 'active' order by created_at limit 1;
  v_src := nullif(p->>'cash_source', '');
  if v_src is null then
    v_src := v.cash_source;
    if v_src is null then
      select * into v_any from expenses where purchase_id = p_id and status = 'active' order by created_at limit 1;
      if v_any.id is not null then v_src := case when public.in_till(v_any) then 'till' else 'outside' end; end if;
    end if;
  end if;

  v_rev := public.fn_reverse_purchase(p_id, 'Sửa phiếu: ' || trim(p_reason));
  v_new := public.fn_post_purchase(p || jsonb_build_object('outlet_id', v.outlet_id, 'skip_expense', v_exp.id is not null, 'cash_source', v_src));
  v_new_id := (v_new->>'id')::uuid;
  update purchases set edit_of = p_id where id = v_new_id;

  v_total := nullif(p->>'total_vnd', '')::int;
  if v_exp.id is not null and coalesce(v_total, 0) > 0 then
    select * into v_cat from expense_categories where id = v_exp.category_id;
    select count(*) into v_n from purchase_lines where purchase_id = v_new_id;
    if v_n = 1 then
      select i.* into v_ing from purchase_lines l join ingredients i on i.id = l.ingredient_id where l.purchase_id = v_new_id;
    end if;
    insert into expenses (outlet_id, spent_on, category, amount_vnd, note, source, category_id, item_name,
                          ingredient_id, qty, purchase_id, replaces_id, created_by, cash_source)
    select v.outlet_id, (select business_date from purchases where id = v_new_id), v_exp.category, v_total, v_exp.note, 'manual', v_exp.category_id,
           case when v_n = 1 then v_ing.name else v_exp.item_name end,
           case when v_n = 1 and v_ing.grp = v_cat.ingredient_grp then v_ing.id end,
           case when v_n = 1 and v_ing.grp = v_cat.ingredient_grp then
             (select round(l.qty / nullif(v_ing.purchase_factor, 0), 6) from purchase_lines l where l.purchase_id = v_new_id) end,
           v_new_id, v_exp.id, auth.uid(), (select cash_source from purchases where id = v_new_id);
  end if;
  return jsonb_build_object('id', v_new_id, 'reversal_id', v_rev->>'reversal_id', 'negative_stock', v_rev->'negative_stock');
end $$;

notify pgrst, 'reload schema';
