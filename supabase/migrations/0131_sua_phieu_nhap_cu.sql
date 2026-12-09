-- 0131: sửa được mọi phiếu nhập cũ, kể cả phiếu ghi từ màn Chi phí; sửa dòng thành đồ đã nấu (Tùng 09/12/2026 20:36)
-- 1. Phiếu ghi từ màn Chi phí (có khoản chi tay đi kèm): sửa ở Phiếu đã nhập thì hủy phiếu cũ và khoản chi cũ,
--    ghi phiếu mới, rồi ghi lại khoản chi giữ nguyên loại chi, tên, ghi chú của khoản cũ với số tiền mới.
-- 2. Đồ đã nấu nhập có giá thì khoản chi tính theo nhóm của hàng gốc (hạt đã nấu là nguyên liệu chính), không rơi vào phụ liệu.

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_post_purchase(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, 'select public.expense_code_for_grp(i.grp),',
    'select public.expense_code_for_grp(coalesce((select g.grp from ingredients g where g.id = i.cooked_of), i.grp)),');
  if v_new = v_def then raise exception 'không vá được fn_post_purchase'; end if;
  execute v_new;
end $$;

create or replace function public.fn_edit_purchase(p_id uuid, p_reason text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v purchases; v_new jsonb; v_rev jsonb; v_exp expenses; v_new_id uuid; v_total int; v_ing ingredients; v_n int; v_cat expense_categories;
begin
  select * into v from purchases where id = p_id for update;
  if not found or not public.can_manage_outlet(v.outlet_id) then raise exception 'Chỉ chủ cơ sở sửa được phiếu nhập' using errcode = '42501'; end if;
  if v.status <> 'posted' then raise exception 'Phiếu nhập này đã được hủy hoặc đã sửa' using errcode = 'P0001'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Cần ghi lý do sửa' using errcode = 'P0001'; end if;
  select * into v_exp from expenses where purchase_id = p_id and source = 'manual' and status = 'active' order by created_at limit 1;

  v_rev := public.fn_reverse_purchase(p_id, 'Sửa phiếu: ' || trim(p_reason));
  v_new := public.fn_post_purchase(p || jsonb_build_object('outlet_id', v.outlet_id, 'skip_expense', v_exp.id is not null));
  v_new_id := (v_new->>'id')::uuid;
  update purchases set edit_of = p_id where id = v_new_id;

  -- Phiếu ghi từ Chi phí: ghi lại khoản chi tay theo số tiền mới, giữ loại chi cũ
  v_total := nullif(p->>'total_vnd', '')::int;
  if v_exp.id is not null and coalesce(v_total, 0) > 0 then
    select * into v_cat from expense_categories where id = v_exp.category_id;
    select count(*) into v_n from purchase_lines where purchase_id = v_new_id;
    if v_n = 1 then
      select i.* into v_ing from purchase_lines l join ingredients i on i.id = l.ingredient_id where l.purchase_id = v_new_id;
    end if;
    insert into expenses (outlet_id, spent_on, category, amount_vnd, note, source, category_id, item_name,
                          ingredient_id, qty, purchase_id, replaces_id, created_by)
    select v.outlet_id, (select business_date from purchases where id = v_new_id), v_exp.category, v_total, v_exp.note, 'manual', v_exp.category_id,
           case when v_n = 1 then v_ing.name else v_exp.item_name end,
           case when v_n = 1 and v_ing.grp = v_cat.ingredient_grp then v_ing.id end,
           case when v_n = 1 and v_ing.grp = v_cat.ingredient_grp then
             (select round(l.qty / nullif(v_ing.purchase_factor, 0), 6) from purchase_lines l where l.purchase_id = v_new_id) end,
           v_new_id, v_exp.id, auth.uid();
  end if;
  return jsonb_build_object('id', v_new_id, 'reversal_id', v_rev->>'reversal_id', 'negative_stock', v_rev->'negative_stock');
end $$;
revoke all on function public.fn_edit_purchase(uuid, text, jsonb) from public, anon;
grant execute on function public.fn_edit_purchase(uuid, text, jsonb) to authenticated;
