-- 0234 · Chọn số phần quà của từng đơn
-- Vì sao: Tùng 29/12/2026 21:20, khoanh công tắc bật/tắt ở thẻ "Tặng 1 phần quà" màn Sửa đơn: "Chỗ này cho chọn số nhé".
-- Thay đổi: orders.gift_packs nhận 0–99 thay vì chỉ 0 hoặc 1 (0 = không tặng). App không gửi thì vẫn tính 1 phần.
--   Kho trừ đúng số phần (_post_gift_pack đã trừ theo v_n); tiền quà của đơn = số phần × giá một phần.
-- Kiểm thử: tests/db/t_208_tang_qua_moi_don.sql
alter table public.orders drop constraint if exists orders_gift_packs_check;
alter table public.orders add constraint orders_gift_packs_check check (gift_packs between 0 and 99);
comment on column public.orders.gift_packs is 'Số phần quà tặng kèm đơn (0208, 0234): null = ngoài chương trình, 0 = không tặng, 1–99 = số phần đã tặng. Khác is_gift (đơn cho không)';

create or replace function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn);
begin
  if (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 then
    raise exception 'không vá được % (0234): %', p_fn, left(p_old, 60);
  end if;
  execute replace(v_def, p_old, p_new);
end $$;

select pg_temp.patch('public._post_gift_pack(uuid, text, uuid)',
  $o$if v_n not in (0, 1) then raise exception 'Mỗi đơn chỉ tặng 0 hoặc 1 phần quà. Tải lại app rồi lưu lại.'$o$,
  $n$if v_n not between 0 and 99 then raise exception 'Số phần quà của một đơn phải từ 0 tới 99. Sửa lại số rồi lưu.'$n$);
select pg_temp.patch(f, 'case when gift_packs = 1 then', 'case when gift_packs > 0 then')
  from unnest(array['public.fn_profit_report(uuid, date, date)', 'public.fn_net_report(uuid, date, date)']::regprocedure[]) f;
