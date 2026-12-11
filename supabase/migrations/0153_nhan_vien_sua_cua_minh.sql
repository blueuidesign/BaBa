-- 0153 · Nhân viên tự hủy hàng hỏng, sửa và hủy chi phí do chính mình ghi (Tùng 11/12/2026 10:04, 10:06 "ok cả 3").
-- 1. Màn Hủy hàng hỏng: nhân viên ghi được (vẫn chỉ trong 7 ngày gần nhất như chủ).
-- 2. Hoàn tác phiếu hủy hàng: nhân viên chỉ phiếu do chính mình ghi, trong 7 ngày (trước đây: phiếu của bất kỳ ai trong 7 ngày).
-- 3. Sửa, hủy khoản chi: nhân viên chỉ khoản do chính mình ghi, ngày chi trong 7 ngày gần nhất. Khoản chi mua nguyên liệu
--    có phiếu nhập kèm thì hủy luôn phiếu nhập đó (kho tự đảo). Ngoài đường này nhân viên vẫn không sửa, hủy phiếu nhập.
-- Chủ cơ sở, admin không đổi.
-- Các hàm được vá bằng cách thay chữ trong bản đang chạy (như 0131), để không đè phần đã sửa ở migration khác.

create or replace function public._own_recent(p_outlet uuid, p_by uuid, p_date date) returns boolean
language sql stable security definer set search_path = public as $$
  -- coalesce: bản ghi không có người ghi (nhập từ file cũ) hay thiếu ngày thì coi như không phải của mình
  select coalesce(auth.uid() is not null and p_by = auth.uid() and public.can_access_outlet(p_outlet)
     and p_date >= public.vn_today() - 6, false)
$$;
revoke all on function public._own_recent(uuid, uuid, date) from public, anon;
grant execute on function public._own_recent(uuid, uuid, date) to authenticated;

do $mig$
declare v_def text; v_new text;
begin
  -- 1. Ghi hủy hàng hỏng
  select pg_get_functiondef('public.fn_post_ingredient_waste(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def,
    $a$if auth.uid() is null or not public.can_manage_outlet(v_outlet) then
    raise exception 'Chỉ chủ cơ sở ghi được ở màn Hủy hàng hỏng. Nhân viên ghi hàng hỏng ở Ghi cuối ngày.' using errcode = '42501';$a$,
    $b$if auth.uid() is null or not public.can_access_outlet(v_outlet) then
    raise exception 'Bạn không có quyền ghi hủy hàng ở cơ sở này' using errcode = '42501';$b$);
  if v_new = v_def then raise exception 'không vá được fn_post_ingredient_waste'; end if;
  execute v_new;

  -- 2. Hoàn tác phiếu hủy hàng
  select pg_get_functiondef('public.fn_reverse_ingredient_waste(uuid,text)'::regprocedure) into v_def;
  v_new := replace(v_def,
    $a$if not public.can_manage_outlet(v.outlet_id) and v.business_date < public.vn_today() - 6 then$a$,
    $b$if not public.can_manage_outlet(v.outlet_id) and v.created_by is distinct from auth.uid() then
    raise exception 'Phiếu này do người khác ghi. Nhờ chủ cơ sở hoàn tác giúp.' using errcode = '42501';
  end if;
  if not public.can_manage_outlet(v.outlet_id) and v.business_date < public.vn_today() - 6 then$b$);
  if v_new = v_def then raise exception 'không vá được fn_reverse_ingredient_waste'; end if;
  execute v_new;

  -- 3a. Hủy khoản chi
  select pg_get_functiondef('public.fn_reverse_expense(uuid,text)'::regprocedure) into v_def;
  v_new := replace(v_def,
    $a$if not found or not public.can_manage_outlet(v.outlet_id) then raise exception 'Không tìm thấy khoản chi' using errcode = '42501'; end if;$a$,
    $b$if not found or not public.can_access_outlet(v.outlet_id) then raise exception 'Không tìm thấy khoản chi' using errcode = '42501'; end if;
  if not public.can_manage_outlet(v.outlet_id) and not public._own_recent(v.outlet_id, v.created_by, v.spent_on) then
    raise exception 'Bạn chỉ sửa, hủy được khoản chi do chính mình ghi trong 7 ngày gần đây. Nhờ chủ cơ sở sửa giúp.' using errcode = '42501';
  end if;
  -- nhân viên hủy khoản chi của mình có phiếu nhập kèm: cho đảo đúng phiếu đó (chỉ trong giao dịch này)
  if v.purchase_id is not null then perform set_config('baba.fix_purchase', v.purchase_id::text, true); end if;$b$);
  if v_new = v_def then raise exception 'không vá được fn_reverse_expense'; end if;
  execute v_new;

  -- 3b. Sửa khoản chi (đi qua fn_reverse_expense nên kiểm lại ở đó)
  select pg_get_functiondef('public.fn_edit_expense(uuid,jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def,
    $a$if not found or not public.can_manage_outlet(v.outlet_id) then raise exception 'Không tìm thấy khoản chi' using errcode = '42501'; end if;$a$,
    $b$if not found or not public.can_access_outlet(v.outlet_id) then raise exception 'Không tìm thấy khoản chi' using errcode = '42501'; end if;
  if not public.can_manage_outlet(v.outlet_id) and not public._own_recent(v.outlet_id, v.created_by, v.spent_on) then
    raise exception 'Bạn chỉ sửa, hủy được khoản chi do chính mình ghi trong 7 ngày gần đây. Nhờ chủ cơ sở sửa giúp.' using errcode = '42501';
  end if;$b$);
  if v_new = v_def then raise exception 'không vá được fn_edit_expense'; end if;
  execute v_new;

  -- 3c. Phiếu nhập: chỉ mở cho đúng phiếu mà fn_reverse_expense vừa đánh dấu
  select pg_get_functiondef('public.fn_reverse_purchase(uuid,text)'::regprocedure) into v_def;
  v_new := replace(v_def,
    $a$if not found or not public.can_manage_outlet(v.outlet_id) then raise exception 'Không tìm thấy phiếu nhập' using errcode = '42501'; end if;$a$,
    $b$if not found or not (public.can_manage_outlet(v.outlet_id)
       or (public.can_access_outlet(v.outlet_id) and coalesce(current_setting('baba.fix_purchase', true), '') = p_id::text)) then
    raise exception 'Không tìm thấy phiếu nhập' using errcode = '42501';
  end if;$b$);
  if v_new = v_def then raise exception 'không vá được fn_reverse_purchase'; end if;
  execute v_new;
end $mig$;
