-- 0213 (Tùng 23/12): bàn giao khi đếm được khác số lẽ ra trong két. Không đổi bản ghi nào.
-- 1. fn_declare_cash_handover so v_topup > v_lack cả khi không bù; đếm thừa thì v_lack âm nên lần giao bị chặn.
--    Đúng quy tắc 0155 (Tùng 11/12 10:44): đưa nhiều hơn két vẫn ghi, hiện ở Cần xử lý.
-- 2. Lần bàn giao thứ hai trong ngày: phần thiếu, thừa đã đếm ra ở lần trước không còn trong két, phải tính vào số lẽ ra.

-- Phần két lệch phát hiện lúc bàn giao (âm là thiếu). Báo cáo cuối ngày ghi lại sau đó thì số đếm mới thay cho lần đếm này. Cùng cách tính với handLech (src/lib/till.ts).
create or replace function public._hand_lech(h public.cash_handovers) returns int language sql stable security definer set search_path to 'public' as $f$
  select case when h.counted_vnd is null or h.expected_vnd is null or h.in_shift
                or not exists (select 1 from day_ends d where d.outlet_id = h.outlet_id and d.business_date = h.business_date and d.status = 'active' and d.created_at < h.created_at) then 0
              else h.counted_vnd - (h.expected_vnd - coalesce(h.known_short_vnd, 0)) end
$f$;
revoke all on function public._hand_lech(public.cash_handovers) from public, anon, authenticated;

-- Vá đúng chỗ cần đổi trên bản hàm đang có (gồm phần của 0212), không thay nguyên hàm
create or replace function pg_temp.patch(p_fn text, variadic p_pairs text[]) returns void language plpgsql as $$
declare d text; i int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn;
  for i in 1 .. array_length(p_pairs, 1) / 2 loop
    if (length(d) - length(replace(d, p_pairs[2 * i - 1], ''))) / length(p_pairs[2 * i - 1]) <> 1 then
      raise exception 'không vá được % (0213), chỗ: %', p_fn, p_pairs[2 * i - 1];
    end if;
    d := replace(d, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute d;
end $$;

select pg_temp.patch('fn_declare_cash_handover',
  'sum(h.declared_vnd - h.topup_vnd)', 'sum(h.declared_vnd - h.topup_vnd - public._hand_lech(h))',
  'if v_topup > v_lack then', 'if v_topup > 0 and v_topup > v_lack then');
select pg_temp.patch('_handover_avail', 'sum(x.declared_vnd - x.topup_vnd)', 'sum(x.declared_vnd - x.topup_vnd - public._hand_lech(x))');
select pg_temp.patch('fn_before_count_info', 'sum(h.declared_vnd - h.topup_vnd)', 'sum(h.declared_vnd - h.topup_vnd - public._hand_lech(h))');
