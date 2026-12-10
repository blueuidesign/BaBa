-- 0145 · Kiểm tiền chỉ đối chiếu tiền mặt (Tùng 10/12/2026 19:47, 19:54, 19:59; thiết kế KT00–KT02)
-- 1. Lệch két = tiền mặt đếm được − (két đầu ca − chi trong ca + bán tiền mặt theo đơn). Chuyển khoản không còn kiểm,
--    chỉ ghi ra; mọi chỗ tính két lệch bỏ phần chuyển khoản (kể cả bản ghi cũ có kiểm chuyển khoản).
-- 2. Lệch không quá org_cash_settings.diff_ignore_vnd (1.000 đ) thì bỏ qua: không bắt lý do, không vào Cần xử lý,
--    không báo két lệch; màn vẫn cảnh báo.
-- 3. Lệch quá mức đó thì bắt buộc lý do (day_ends.cash_diff_reason), máy chủ chặn nếu thiếu.

alter table public.org_cash_settings add column if not exists diff_ignore_vnd int not null default 1000;
alter table public.day_ends add column if not exists cash_diff_reason text;

create or replace function public._cash_ignore(p_outlet uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select c.diff_ignore_vnd from org_cash_settings c join outlets o on o.org_id = c.org_id where o.id = p_outlet), 1000)
$$;
revoke all on function public._cash_ignore(uuid) from public, anon, authenticated;

do $$
declare f text; v_def text; v_new text; a text;
begin
  foreach f in array array['fn_attention', 'fn_chain_overview', 'fn_shrinkage', 'fn_staff_month'] loop
    select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.proname = f and p.pronamespace = 'public'::regnamespace;
    v_new := v_def;
    foreach a in array array['d', 'de'] loop
      v_new := replace(v_new, format('coalesce(%1$s.cash_counted_vnd, 0) + coalesce(%1$s.transfer_counted_vnd, 0)', a), format('coalesce(%1$s.cash_counted_vnd, 0)', a));
      v_new := replace(v_new, format('- coalesce(%1$s.expected_cash_vnd, 0) - coalesce(%1$s.expected_transfer_vnd, 0)', a), format('- coalesce(%1$s.expected_cash_vnd, 0)', a));
      v_new := replace(v_new, format('(%1$s.cash_counted_vnd is not null or %1$s.transfer_counted_vnd is not null)', a), format('%1$s.cash_counted_vnd is not null', a));
      v_new := replace(v_new, format('%1$s.cash_counted_vnd is not null or %1$s.transfer_counted_vnd is not null', a), format('%1$s.cash_counted_vnd is not null', a));
    end loop;
    if f = 'fn_attention' then
      v_new := replace(v_new, 'd.cash_counted_vnd is not null and x.diff <> 0', 'd.cash_counted_vnd is not null and abs(x.diff) > public._cash_ignore(m.id)');
      v_new := replace(v_new, $r$coalesce('"' || d.money_note || '"', public._person_label(d.created_by) || ' ghi cuối ngày') as sub$r$,
                              $r$coalesce('Lý do: ' || d.cash_diff_reason || coalesce(' · "' || d.money_note || '"', ''), '"' || d.money_note || '"', public._person_label(d.created_by) || ' ghi cuối ngày') as sub$r$);
    end if;
    if v_new = v_def or v_new like '%transfer_counted_vnd%' then raise exception 'không vá được %', f; end if;
    execute v_new;
  end loop;

  select pg_get_functiondef('public.trg_day_end_notify()'::regprocedure) into v_def;
  v_new := replace(v_def, $r$case when coalesce(v_diff, 0) <> 0 then 'warn' else 'ok' end$r$,
                          $r$case when abs(coalesce(v_diff, 0)) > public._cash_ignore(new.outlet_id) then 'warn' else 'ok' end$r$);
  v_new := replace(v_new, $r$when v_diff = 0 then 'khớp'$r$,
                          $r$when v_diff = 0 then 'khớp' when abs(v_diff) <= public._cash_ignore(new.outlet_id) then 'lệch nhỏ ' || public._vnd(abs(v_diff)) || ', bỏ qua'$r$);
  v_new := replace(v_new, $r$'thừa ' || public._vnd(v_diff) end,$r$, $r$'thừa ' || public._vnd(v_diff) end || coalesce(' · lý do: ' || new.cash_diff_reason, ''),$r$);
  if v_new = v_def then raise exception 'không vá được trg_day_end_notify'; end if;
  execute v_new;

  -- fn_post_day_end: nhận lý do lệch, bắt buộc khi lệch quá mức
  select pg_get_functiondef('public.fn_post_day_end(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $r$  select amount_vnd into v_open from cash_opens where outlet_id = v_outlet and business_date = v_date order by created_at desc limit 1;
$r$, $r$  select amount_vnd into v_open from cash_opens where outlet_id = v_outlet and business_date = v_date order by created_at desc limit 1;
  -- 0145: lệch tiền mặt quá mức bỏ qua thì bắt buộc lý do (Tùng 10/12 19:59)
  if v_cash is not null and abs(v_cash - coalesce(v_open, 0) + public._shift_expense(v_outlet, v_date) - v_ecash) > public._cash_ignore(v_outlet)
     and btrim(coalesce(p->>'cash_diff_reason', '')) = '' then
    raise exception 'Tiền mặt lệch %. Chọn lý do lệch rồi lưu lại.', public._vnd(abs(v_cash - coalesce(v_open, 0) + public._shift_expense(v_outlet, v_date) - v_ecash)) using errcode = 'P0001';
  end if;
$r$);
  v_new := replace(v_new, 'expected_cash_vnd, expected_transfer_vnd, money_note)
  values (v_outlet, v_client, v_date, v_cash, v_tr, v_open, v_ecash, v_etr, nullif(btrim(coalesce(p->>''money_note'', '''')), ''''))',
                          'expected_cash_vnd, expected_transfer_vnd, money_note, cash_diff_reason)
  values (v_outlet, v_client, v_date, v_cash, v_tr, v_open, v_ecash, v_etr, nullif(btrim(coalesce(p->>''money_note'', '''')), ''''), nullif(btrim(coalesce(p->>''cash_diff_reason'', '''')), ''''))');
  if v_new not like '%cash_diff_reason)%' or v_new not like '%_cash_ignore(v_outlet)%' then raise exception 'không vá được fn_post_day_end'; end if;
  execute v_new;

  -- Thiết lập: mức lệch bỏ qua
  select pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $r$'cash', jsonb_build_object('keep_vnd', c.keep_vnd)$r$, $r$'cash', jsonb_build_object('keep_vnd', c.keep_vnd, 'diff_ignore_vnd', c.diff_ignore_vnd)$r$);
  if v_new = v_def then raise exception 'không vá được fn_org_settings'; end if;
  execute v_new;
  select pg_get_functiondef('public.fn_set_org_setting(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $r$('cash.keep_vnd', 'org_cash_settings', 'keep_vnd', 'int', 0, 10000000)$r$,
                          $r$('cash.keep_vnd', 'org_cash_settings', 'keep_vnd', 'int', 0, 10000000),
    ('cash.diff_ignore_vnd', 'org_cash_settings', 'diff_ignore_vnd', 'int', 0, 50000)$r$);
  if v_new = v_def then raise exception 'không vá được fn_set_org_setting'; end if;
  execute v_new;
end $$;
