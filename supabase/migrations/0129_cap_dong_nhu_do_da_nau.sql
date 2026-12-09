-- 0129 · Chi nhánh nhận đồ cấp đông từ bếp thì coi như đồ đã nấu thông thường
-- Nguồn: Tùng 09/12 18:34 "Tốt nhất là coi nó như nguyên liệu đã nấu thông thường nhé" (trả lời: đồ cấp đông không rã đông trong ngày
--   thì xử lý thế nào). Thay cách 0128 giữ cấp đông ở chi nhánh.
-- Nhận phiếu giao ở chi nhánh: dòng cấp đông vào mặt hàng đã nấu cùng loại, hạn bán = ngày nhận (Tùng 18:1x: 1 ngày, bán trong ngày nhận).
--   Từ đó đi như đồ đã nấu: màn Bán trừ, bước cân cuối ngày cân, hết hạn thì tự trả về bếp lúc ghi cuối ngày.
-- Bếp nhận hàng trả về vì hết hạn vẫn vào cấp đông như 0104. Rã đông (fn_thaw) vẫn giữ cho phần cấp đông đã nằm ở chi nhánh, nếu có.

create or replace function public._transfer_in_item(t stock_transfers, p_ing uuid) returns uuid
language sql security definer set search_path = public as $$
  select case
    when t.kind = 'return_expired' and (select model from outlets where id = t.to_outlet) = 'KITCHEN'
         and exists (select 1 from ingredients where id = p_ing and cooked_of is not null)
      then public._frozen_item(p_ing)
    -- 0129: bếp giao đồ cấp đông cho chi nhánh thì vào đồ đã nấu cùng loại
    when t.kind = 'deliver' and (select model from outlets where id = t.to_outlet) <> 'KITCHEN'
         and exists (select 1 from ingredients where id = p_ing and frozen_of is not null)
      then (select frozen_of from ingredients where id = p_ing)
    else p_ing end
$$;
revoke all on function public._transfer_in_item(stock_transfers, uuid) from public, anon, authenticated;

do $mig$
declare d text; n text;
begin
  d := pg_get_functiondef('public.fn_receive_transfer(jsonb)'::regprocedure);
  if position('fi.id = l.ingredient_id and fi.frozen_of is not null' in d) = 0 then
    n := replace(d, $r$exists (select 1 from ingredients fi where fi.id = v_item and fi.frozen_of is not null) then public.vn_today() end;$r$,
                    $r$exists (select 1 from ingredients fi where fi.id = l.ingredient_id and fi.frozen_of is not null) then public.vn_today() end;$r$);
    if n = d then raise exception 'không vá được fn_receive_transfer'; end if;
    execute n;
  end if;
end $mig$;
