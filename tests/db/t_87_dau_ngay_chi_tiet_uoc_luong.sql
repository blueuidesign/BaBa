-- 0186 (Tùng 21/12/2026 11:05, L2): Ghi đầu ngày lưu các dòng tạo ra số ước lượng két; bản ghi không gửi thì để trống.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb; d jsonb;
begin
  perform t.login((f->>'staff')::uuid);
  r := fn_confirm_cash_open(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 200000, 'expected_vnd', 196000,
    'expected_detail', jsonb_build_object('date', vn_today() - 1, 'prev', 200000, 'changed', 0, 'after', 4000, 'given', 0, 'amount', 196000)));
  select expected_detail into d from cash_opens where id = (r->>'id')::uuid;
  perform t.eq((d->>'prev')::int, 200000, 'lưu số đếm lần trước');
  perform t.eq((d->>'after')::int, 4000, 'lưu phần đã giao chủ sau lúc đếm');
  perform t.eq((d->>'amount')::int, 196000, 'lưu số ước lượng');
  perform t.eq((r->>'diff_vnd')::int, 4000, 'chênh vẫn tính như cũ');

  perform t.login((f->>'owner')::uuid);
  r := fn_confirm_cash_open(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 100000));
  select expected_detail into d from cash_opens where id = (r->>'id')::uuid;
  perform t.eq(d is null, true, 'không gửi chi tiết thì để trống');
  r := fn_confirm_cash_open(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'amount_vnd', 100000, 'expected_detail', '"x"'::jsonb));
  select expected_detail into d from cash_opens where id = (r->>'id')::uuid;
  perform t.eq(d is null, true, 'chi tiết không phải object thì bỏ qua');

  -- fn_history_detail (0186): chủ xem đủ khoản chi, nhân viên bị chặn
  insert into expenses (outlet_id, spent_on, category, amount_vnd, item_name, created_by, cash_source)
    values (a, vn_today(), 'khac', 35000, 'Đá', (f->>'owner')::uuid, 'till') returning jsonb_build_object('id', id) into r;
  d := fn_history_detail('expense', (r->>'id')::uuid);
  perform t.eq((d->>'total')::int, 35000, 'chi tiết khoản chi: số tiền');
  perform t.eq(d->>'item', 'Đá', 'chi tiết khoản chi: mua gì');
  perform t.eq(d->>'cash_source', 'till', 'chi tiết khoản chi: nguồn tiền');
  perform t.login((f->>'staff')::uuid);
  begin
    perform fn_history_detail('expense', (r->>'id')::uuid);
    perform t.eq(false, true, 'nhân viên không xem được chi tiết lịch sử');
  exception when insufficient_privilege then perform t.eq(true, true, 'nhân viên bị chặn');
  end;
end $$;
rollback;
