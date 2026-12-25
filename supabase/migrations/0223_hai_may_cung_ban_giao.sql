-- 0223 · Hai máy cùng bàn giao một lần tiền (test tự động 25/12/2026, Tùng 10:05 "vẫn test tiếp tự động").
-- Hai máy mở sẵn màn Bàn giao rồi cùng bấm thì ra hai lần bàn giao cho cùng một số tiền, két bị trừ hai lần.
-- App gửi kèm số lẽ ra trong két mà người bấm đang nhìn thấy (expected_seen). Số đó đã khác thì từ chối (hint RELOAD),
-- app tải lại số mới cho người dùng xem. Không gửi expected_seen (bản app cũ) thì như trước.
create function pg_temp.va223(p_fn text, p_from text, p_to text) returns void language plpgsql as $f$
declare d text; n int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.proname = p_fn and p.pronamespace = 'public'::regnamespace;
  n := (length(d) - length(replace(d, p_from, ''))) / length(p_from);
  if n <> 1 then raise exception '%: thấy % chỗ, cần 1: %', p_fn, n, left(p_from, 120); end if;
  execute replace(d, p_from, p_to);
end $f$;
do $do$
begin
  -- Hai lệnh của cùng chi nhánh xếp hàng, lệnh sau thấy lần bàn giao của lệnh trước
  perform pg_temp.va223('fn_declare_cash_handover', 'v_self := public.can_manage_outlet(v_outlet);',
    'perform pg_advisory_xact_lock(hashtextextended(''ban_giao:'' || v_outlet::text, 0)); v_self := public.can_manage_outlet(v_outlet);');
  perform pg_temp.va223('fn_declare_cash_handover', 'v_lack := v_expected - v_cnt;', $x$if nullif(p->>'expected_seen', '') is not null and v_expected is not null and (p->>'expected_seen')::int <> v_expected then
      raise exception 'Chưa bàn giao: tiền trong két vừa đổi từ % thành %, vì máy khác vừa ghi bàn giao, đơn hoặc khoản chi.', public._vnd((p->>'expected_seen')::int), public._vnd(v_expected) using errcode = 'P0001', hint = 'RELOAD';
    end if;
    v_lack := v_expected - v_cnt;$x$);
end $do$;
