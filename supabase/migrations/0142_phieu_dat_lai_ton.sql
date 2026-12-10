-- 0142 (Tùng 10/12/2026 14:47, 14:50): phiếu đặt tồn kho về 0 (Tùng 09/12 14:33) và phiếu nạp dữ liệu test không phải kiểm kho thật,
-- nên không được tính là lệch kho, hao hụt. Trước đây _diff_rows lấy mọi count_adjust của stock_counts, nên Lệch kho, Hao hụt,
-- Lãi ròng (Tổng quan chuỗi) bị đội lên.
-- stock_counts.kind: 'count' kiểm kho thật (mặc định), 'reset' đặt lại tồn đầu kỳ. Phiếu 'reset' vẫn chỉnh sổ như cũ, chỉ không vào báo cáo lệch.

alter table public.stock_counts add column if not exists kind text not null default 'count' check (kind in ('count', 'reset'));

-- Các phiếu đặt lại đã có: đặt về 0 ngày 09/12, nạp dữ liệu test 09/12, chỉnh phần cộng dư 10/12 (cùng việc đặt về 0)
update public.stock_counts set kind = 'reset'
 where kind = 'count' and (reason like 'Reset tồn kho về 0%' or reason like 'Dữ liệu test%' or reason like 'Đặt lại tồn về 0%');

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public._diff_rows(date,date)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$     and (m.ref_table <> 'day_ends' or exists (select 1 from day_ends d where d.id = m.ref_id and d.status = 'active'))$a$,
    $a$     and (m.ref_table <> 'day_ends' or exists (select 1 from day_ends d where d.id = m.ref_id and d.status = 'active'))
     and not exists (select 1 from stock_counts c where m.ref_table = 'stock_counts' and c.id = m.ref_id and c.kind = 'reset')$a$);
  if v_new = v_def then raise exception 'không vá được _diff_rows'; end if;
  execute v_new;
end $$;
