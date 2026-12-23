-- 0201 Kiểm tiền: nhân viên bù tiền thiếu (việc 22; Tùng 23/12 10:04, 10:13, duyệt 10:26; thiết kế BU01–BU07, quy tắc B1–B6)
-- B1: số đếm (cash_counted_vnd) giữ nguyên nghĩa, tiền bù ghi riêng ở cột mới. B2: chỉ bù khi thiếu quá mức bỏ qua, không quá số thiếu.
-- B3: tiền trong két = đếm được + bù. B4: phần còn thiếu sau khi bù quá mức bỏ qua mới bắt buộc lý do và vào Cần xử lý.
-- B6: không đụng doanh thu, chi phí. Lệch gốc (_cash_diff_count) không đổi; Hao hụt và Tổng quan chuỗi lấy lệch sau khi bù vì tiền đã đủ lại.
alter table public.day_ends add column if not exists cash_topup_vnd int not null default 0;
alter table public.day_ends drop constraint if exists day_ends_cash_topup_ck;
alter table public.day_ends add constraint day_ends_cash_topup_ck check (cash_topup_vnd >= 0 and (cash_topup_vnd = 0 or cash_counted_vnd is not null));
comment on column public.day_ends.cash_topup_vnd is 'Tiền nhân viên bỏ thêm vào két vì đếm thiếu (0201). Tiền trong két sau khi đếm = cash_counted_vnd + cash_topup_vnd.';

-- Vá một đoạn trong hàm đang chạy; không thấy đúng số chỗ cần vá thì dừng cả migration
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text, p_times int default 1) returns void language plpgsql as $f$
declare v_def text := pg_get_functiondef(p_fn::regprocedure); n int;
begin
  n := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if n <> p_times then raise exception 'không vá được %: thấy % chỗ, cần % (%)', p_fn, n, p_times, left(p_old, 60); end if;
  execute replace(v_def, p_old, p_new);
end $f$;

do $$
begin
  -- 1. Ghi cuối ngày: nhận tiền bù, chặn số không hợp lệ, lý do chỉ bắt buộc theo phần còn lệch sau khi bù
  perform pg_temp.patch('public.fn_post_day_end(jsonb)', $o$v_open int; v_dmg jsonb;$o$, $n$v_open int; v_dmg jsonb;
  v_topup int := coalesce(nullif(p->>'cash_topup_vnd', '')::int, 0); v_lack int;$n$);
  perform pg_temp.patch('public.fn_post_day_end(jsonb)', $o$abs(v_cash - coalesce(v_open, 0)$o$, $n$abs(v_cash + v_topup - coalesce(v_open, 0)$n$, 2);
  perform pg_temp.patch('public.fn_post_day_end(jsonb)', $o$  -- 0145: lệch tiền mặt quá mức bỏ qua thì bắt buộc lý do$o$, $n$  -- 0201: tiền nhân viên bù (Tùng 23/12 10:04)
  if v_topup < 0 then raise exception 'Số tiền bù không được âm' using errcode = 'P0001'; end if;
  if v_topup > 0 then
    v_lack := coalesce(v_open, 0) + public._cash_given(v_outlet, v_date, true) - public._cash_taken(v_outlet, v_date) - public._shift_expense(v_outlet, v_date) + v_ecash - coalesce(v_cash, 0);
    if v_cash is null then raise exception 'Chưa ghi số tiền đếm được nên chưa ghi tiền bù được.' using errcode = 'P0001'; end if;
    if v_lack <= public._cash_ignore(v_outlet) then
      raise exception 'Két không còn thiếu nên không cần bù. Số trên app vừa đổi, mở lại bước Kiểm tiền để xem.' using errcode = 'P0001';
    end if;
    if v_topup > v_lack then
      raise exception 'Số bù (%) nhiều hơn số đang thiếu (%). Mở lại bước Kiểm tiền, sửa số bù.', public._vnd(v_topup), public._vnd(v_lack) using errcode = 'P0001';
    end if;
  end if;
  -- 0145: lệch tiền mặt quá mức bỏ qua thì bắt buộc lý do$n$);
  perform pg_temp.patch('public.fn_post_day_end(jsonb)', $o$money_note, cash_diff_reason)$o$, $n$money_note, cash_diff_reason, cash_topup_vnd)$n$);
  perform pg_temp.patch('public.fn_post_day_end(jsonb)', $o$nullif(btrim(coalesce(p->>'cash_diff_reason', '')), ''))$o$, $n$nullif(btrim(coalesce(p->>'cash_diff_reason', '')), ''), v_topup)$n$);

  -- 2. Tiền đang có trong két = đếm được + bù
  perform pg_temp.patch('public._handover_avail(uuid)', $o$coalesce(d.cash_counted_vnd, 0)$o$, $n$coalesce(d.cash_counted_vnd, 0) + d.cash_topup_vnd$n$);
  perform pg_temp.patch('public.fn_declare_cash_handover(jsonb)', $o$select id, cash_counted_vnd into$o$, $n$select id, cash_counted_vnd + cash_topup_vnd into$n$);
  perform pg_temp.patch('public._cash_after_count(uuid,date)', $o$d.cash_counted_vnd as counted,$o$, $n$d.cash_counted_vnd as counted, d.cash_topup_vnd as topup,$n$);
  perform pg_temp.patch('public._cash_after_count(uuid,date)', $o$'counted_vnd', (select counted from de),$o$, $n$'counted_vnd', (select counted from de), 'topup_vnd', (select topup from de),$n$);

  -- 3. Cần xử lý: tính theo lệch sau khi bù, ghi rõ đã bù bao nhiêu
  perform pg_temp.patch('public.fn_attention(date)', $o$select coalesce(d.cash_counted_vnd, 0) - coalesce(d.cash_open_vnd, 0)$o$, $n$select coalesce(d.cash_counted_vnd, 0) + d.cash_topup_vnd - coalesce(d.cash_open_vnd, 0)$n$);
  perform pg_temp.patch('public.fn_attention(date)', $o$public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd) as diff) x$o$, $n$public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd) + d.cash_topup_vnd as diff) x$n$);
  perform pg_temp.patch('public.fn_attention(date)', $o$else 'khớp' end || ' · ' else '' end || coalesce('Lý do lúc đếm: '$o$,
    $n$else 'khớp' end || ' · ' else '' end || case when d.cash_topup_vnd > 0 then 'Nhân viên đã bù ' || public._vnd(d.cash_topup_vnd) || ' · ' else '' end || coalesce('Lý do lúc đếm: '$n$);

  -- 4. Hao hụt, Tổng quan chuỗi: tiền đã bù thì không còn mất
  perform pg_temp.patch('public.fn_shrinkage(date,date,uuid,uuid)', $o$public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd), 0)$o$, $n$public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd) + d.cash_topup_vnd, 0)$n$);
  perform pg_temp.patch('public.fn_chain_overview(date,date,uuid)', $o$public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd), 0)$o$, $n$public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd) + d.cash_topup_vnd, 0)$n$);

  -- 5. Báo cáo nhân viên trong tháng: giữ số lệch lúc đếm, thêm tổng đã bù
  perform pg_temp.patch('public.fn_staff_month(uuid,uuid,date,date)', $o$      'weigh_over', (select count(*) from w),$o$, $n$      'cash_topup', coalesce((select sum(cash_topup_vnd) from de), 0),
      'weigh_over', (select count(*) from w),$n$);

  -- 6. Thông báo cho chủ lúc ghi cuối ngày: ghi cả số thiếu và số đã bù; mức cảnh báo theo phần còn lệch
  perform pg_temp.patch('public.trg_day_end_notify()', $o$case when abs(coalesce(v_diff, 0)) > public._cash_ignore$o$, $n$case when abs(coalesce(v_diff, 0) + new.cash_topup_vnd) > public._cash_ignore$n$);
  perform pg_temp.patch('public.trg_day_end_notify()', $o$else 'thừa ' || public._vnd(v_diff) end || coalesce($o$,
    $n$else 'thừa ' || public._vnd(v_diff) end || case when new.cash_topup_vnd = 0 then '' when v_diff + new.cash_topup_vnd = 0 then ', nhân viên đã bù đủ' else ', nhân viên bù ' || public._vnd(new.cash_topup_vnd) || ', còn thiếu ' || public._vnd(-(v_diff + new.cash_topup_vnd)) end || coalesce($n$);
end $$;
