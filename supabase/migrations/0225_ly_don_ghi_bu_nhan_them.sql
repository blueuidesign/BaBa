-- 0225 · Hai lỗi tìm ra khi bấm thử trên app thật 25/12/2026 (Tùng 15:08 giao chạy thật các tính năng mới).
--  1. Đơn ghi bù cho ngày cũ lấy ly chia sẵn nhận SAU ngày bán. Ví dụ: đơn 24/12 trừ một ly tới 25/12 mới về, nên sổ ly thiếu
--     một ly so với tủ. Từ nay ngày cũ chỉ lấy ly đã có trong sổ tới hết ngày bán; không có thì trừ nguyên liệu như trước khi có ly.
--  2. Sửa phiếu nhập có trước lần cân: Lẽ ra còn và lệch đã đúng, nhưng dòng Nhận thêm giữ số cũ, phần chênh rơi vào "khoản khác",
--     và phần đã dùng bị trừ nhầm. Màn Vì sao lệch còn tính phần sửa đó thêm lần nữa ở Còn lại cuối ngày.
--  Không đổi số đã ghi.
create or replace function pg_temp.va(p_fn text, p_from text, p_to text, p_want int default 1) returns void language plpgsql as $f$
declare d text; n int;
begin
  select pg_get_functiondef(p.oid) into strict d from pg_proc p where p.proname = p_fn and p.pronamespace = 'public'::regnamespace;
  n := (length(d) - length(replace(d, p_from, ''))) / length(p_from);
  if n <> p_want then raise exception '%: thấy % chỗ, cần %: %', p_fn, n, p_want, left(p_from, 120); end if;
  execute replace(d, p_from, p_to);
end $f$;

-- Lúc một dòng sổ xảy ra, dùng cho màn Vì sao lệch: dòng của báo cáo cuối ngày tính theo giờ gốc của báo cáo
create or replace function public._trace_at(sm stock_movements) returns timestamptz
language sql stable security definer set search_path = public as $f$
  select coalesce((select coalesce(d.stock_at, d.created_at) from day_ends d
                    where d.id = case sm.ref_table when 'day_ends' then sm.ref_id when 'waste_records' then (select w.day_end_id from waste_records w where w.id = sm.ref_id) end),
                  public._doc_at(sm))
$f$;
revoke all on function public._trace_at(stock_movements) from public, anon, authenticated;

do $do$
begin
  perform pg_temp.va('_take_cups', 'floor(greatest(public._item_bal(p_outlet, i.id), 0))::int', $x$floor(greatest(least(public._item_bal(p_outlet, i.id), case when p_date < public.vn_today() then
  (select coalesce(sum(sm.qty_delta), 0) from stock_movements sm where sm.outlet_id = p_outlet and sm.ingredient_id = i.id and sm.business_date <= p_date) end), 0))::int$x$);

  perform pg_temp.va('_sale_absorb', 'used_qty = greatest(w.used_qty - q, 0)', $x$used_qty = case when coalesce(s.ref_table, '') = 'orders' then greatest(w.used_qty - q, 0) else w.used_qty end,
         in_qty = case when s.ref_table = 'purchases' or s.reason = 'transfer_adjust' then w.in_qty + q else w.in_qty end,
         other_qty = case when coalesce(s.ref_table, '') in ('orders', 'purchases') or s.reason = 'transfer_adjust' then w.other_qty else w.other_qty + q end$x$, 2);

  perform pg_temp.va('fn_weigh_trace', 'else sm.created_at end at', 'else public._trace_at(sm) end at');
  perform pg_temp.va('fn_weigh_trace', 'else mv.created_at <= d.created_at end)', 'else mv.at <= coalesce(d.stock_at, d.created_at) end)');
  perform pg_temp.va('fn_weigh_trace', 'else mv.created_at > d.created_at end)', 'else mv.at > coalesce(d.stock_at, d.created_at) end)');
  perform pg_temp.va('fn_weigh_trace', $x$when ref_table = 'stock_transfers' then 'sent' else 'misc' end grp$x$,
    $x$when ref_table = 'stock_transfers' then 'sent' when ref_table in ('soak_batches', 'cook_batches', 'cup_batches') then 'cook' else 'misc' end grp$x$);
end $do$;
