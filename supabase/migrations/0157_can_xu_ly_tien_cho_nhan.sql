-- 0157 · Cần xử lý có thêm việc nhận tiền, nhận hàng (Tùng 11/12/2026 11:29, 11:35; thiết kế TM20, TM21)
-- 1. Tiền nhân viên bàn giao chờ chủ nhận: chỉ người quản lý chi nhánh thấy (việc của chủ).
-- 2. Tiền chủ giao cho chi nhánh chờ xác nhận: người ở chi nhánh thấy, trừ người lập phiếu.
-- 3. Phiếu giao hàng chờ nhận: tính cả phiếu giao hôm nay (trước đây chỉ phiếu từ hôm trước).
-- Trang chủ vẫn giữ các dòng riêng để bấm nhận; Cần xử lý ghi thêm cho đầy đủ.

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_attention(date)'::regprocedure) into v_def;

  v_new := replace(v_def,
    E'\n       and (public._transfer_state(t.id) = ''disputed'' or t.business_date < v_date or t.kind <> ''deliver'')', '');
  if v_new = v_def then raise exception 'không vá được fn_attention (phiếu giao hôm nay)'; end if;
  v_def := v_new;

  v_new := replace(v_def, '    -- Nguyên liệu lệch vượt mức khi cân cuối ngày', $r$    -- 0157: tiền nhân viên bàn giao chờ chủ nhận (chỉ chủ thấy)
    select 'tien', 2, m.id, m.name,
           'Tiền chờ nhận · ' || public._vnd(h.declared_vnd),
           public._person_label(h.created_by) || ' · ' || to_char(h.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI')
             || case when h.handback then ' · đưa bạn ' || public._vnd(h.box_vnd) || ', bạn đưa lại ' || public._vnd(h.keep_vnd) else ' · giao chủ' end,
           '/tien-mat', h.created_at
      from mine m join cash_handovers h on h.outlet_id = m.id and h.business_date <= v_date
     where public.can_manage_outlet(m.id) and h.declared_vnd > 0
       and public._cash_handover_state(h.id) in ('pending', 'unreceived')
    union all
    -- 0157: tiền chủ giao cho chi nhánh chờ xác nhận (người ở chi nhánh thấy, trừ người lập phiếu)
    select 'tien', 2, m.id, m.name,
           'Chủ giao tiền chờ bạn xác nhận · ' || public._vnd(g.amount_vnd),
           public._person_label(g.created_by) || ' · ' || to_char(g.created_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') || coalesce(' · ' || g.note, ''),
           '/tien-mat', g.created_at
      from mine m join cash_gives g on g.outlet_id = m.id and g.business_date <= v_date
     where g.created_by is distinct from auth.uid()
       and (public._cash_give_state(g.id)).state = 'pending'
    union all
    -- Nguyên liệu lệch vượt mức khi cân cuối ngày$r$);
  if v_new = v_def then raise exception 'không vá được fn_attention (tiền chờ nhận)'; end if;
  execute v_new;
end $$;
