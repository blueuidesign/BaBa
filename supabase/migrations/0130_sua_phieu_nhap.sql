-- 0130: sửa phiếu nhập hàng (Tùng 09/12/2026 18:58)
-- Sổ cái chỉ thêm: sửa = hủy phiếu cũ (fn_reverse_purchase, đảo kho và chi phí) rồi ghi phiếu mới, cùng một giao dịch.
-- Phiếu mới trỏ về phiếu cũ bằng purchases.edit_of. Chỉ chủ cơ sở và admin (như hủy phiếu).
-- Phiếu sinh từ màn Chi phí (khoản chi tay có cộng kho) thì sửa ở Chi phí, không sửa ở đây.
alter table public.purchases add column if not exists edit_of uuid references public.purchases(id);

create or replace function public.fn_edit_purchase(p_id uuid, p_reason text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v purchases; v_new jsonb; v_rev jsonb;
begin
  select * into v from purchases where id = p_id for update;
  if not found or not public.can_manage_outlet(v.outlet_id) then raise exception 'Chỉ chủ cơ sở sửa được phiếu nhập' using errcode = '42501'; end if;
  if v.status <> 'posted' then raise exception 'Phiếu nhập này đã được hủy hoặc đã sửa' using errcode = 'P0001'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Cần ghi lý do sửa' using errcode = 'P0001'; end if;
  if exists (select 1 from expenses where purchase_id = p_id and source = 'manual' and status = 'active') then
    raise exception 'Phiếu này ghi từ màn Chi phí, hãy sửa ở Chi phí' using errcode = 'P0001';
  end if;
  v_rev := public.fn_reverse_purchase(p_id, 'Sửa phiếu: ' || trim(p_reason));
  v_new := public.fn_post_purchase(p || jsonb_build_object('outlet_id', v.outlet_id));
  update purchases set edit_of = p_id where id = (v_new->>'id')::uuid;
  return jsonb_build_object('id', v_new->>'id', 'reversal_id', v_rev->>'reversal_id', 'negative_stock', v_rev->'negative_stock');
end $$;
revoke all on function public.fn_edit_purchase(uuid, text, jsonb) from public, anon;
grant execute on function public.fn_edit_purchase(uuid, text, jsonb) to authenticated;
