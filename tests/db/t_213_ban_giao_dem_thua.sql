-- 0213: đếm được nhiều hơn lẽ ra trong két vẫn bàn giao được
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; h jsonb; r cash_handovers;
begin
  insert into cash_opens (outlet_id, business_date, amount_vnd, created_at, created_by) values (a, vn_today(), 20000, now() - interval '3 hours', (f->>'staff')::uuid);
  perform t.login((f->>'staff')::uuid);
  -- giữa ca, thừa 5.000
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'counted_vnd', 25000, 'topup_vnd', 0, 'keep_vnd', 20000));
  select * into r from cash_handovers where id = (h->>'id')::uuid;
  perform t.eq(r.expected_vnd, 20000, 'lẽ ra trong két'); perform t.eq(r.box_vnd, 25000, 'đưa chủ đúng số đếm'); perform t.eq(r.topup_vnd, 0, 'không bù');
  -- đã ghi cuối ngày, thừa 3.000
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'cash_counted_vnd', 20000, 'lines', '[]'::jsonb, 'cash_diff_reason', 'x'));
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'counted_vnd', 23000, 'topup_vnd', 0, 'keep_vnd', 20000));
  select * into r from cash_handovers where id = (h->>'id')::uuid;
  perform t.eq(r.box_avail_vnd, 20000, 'giữ số lẽ ra để Cần xử lý báo thừa'); perform t.eq(r.declared_vnd, 3000, 'chủ giữ phần thừa');
  -- giao tiếp lần nữa: lẽ ra còn đúng 20.000 chủ đưa lại; đếm thiếu 1.500 rồi giao lần ba thì lẽ ra không nhắc lại phần thiếu đó
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'counted_vnd', 18500, 'topup_vnd', 0, 'keep_vnd', 15000, 'short_reason', 'x'));
  select * into r from cash_handovers where id = (h->>'id')::uuid; perform t.eq(r.expected_vnd, 20000, 'lần hai: lẽ ra 20.000');
  h := fn_declare_cash_handover(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'counted_vnd', 15000, 'topup_vnd', 0, 'keep_vnd', 10000));
  select * into r from cash_handovers where id = (h->>'id')::uuid; perform t.eq(r.expected_vnd, 15000, 'lần ba: lẽ ra 15.000');
  -- bù khi đang thừa vẫn bị chặn
  perform t.throws(format('select fn_declare_cash_handover(%L::jsonb)', jsonb_build_object('outlet_id', a, 'counted_vnd', 13000, 'topup_vnd', 1000, 'keep_vnd', 0)), 'thừa thì không bù', '%không cần bù%');
end $$;
rollback;
