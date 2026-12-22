-- 0192: Mầm Lành Nhẹ Bụng ngừng bán, tắt mọi menu; phiếu hủy có cột giữ số cũ
begin;
do $$
declare p uuid := t.product('lnb');
begin
  perform t.ok(p is not null, 'có món Mầm Lành Nhẹ Bụng');
  perform t.eq((select status::text from products where id = p), 'retired'::text, 'Lành Nhẹ Bụng ngừng bán');
  perform t.eq((select count(*)::int from outlet_menu where product_id = p and enabled), 0, 'không cơ sở nào còn bật Lành Nhẹ Bụng');
  perform t.eq((select count(*)::int from information_schema.columns where table_name = 'waste_record_lines'
                 and column_name in ('unit_cost_before_0192', 'amount_before_0192')), 2, 'phiếu hủy có cột giữ số cũ');
end $$;
rollback;
