-- 0202 (Tùng 23/12/2026 10:40: "7 phiếu cũ kia huỷ đi nhé, không cần hiện luôn")
-- 7 phiếu trả về bếp app tự lập 10–22/12 (trước 0195), bếp chưa nhận, hàng thật vẫn ở chi nhánh.
-- 1. Hủy phiếu: thêm một dòng 'cancelled', phiếu và dòng hàng giữ nguyên.
--    KHÔNG cộng lại kho chi nhánh như fn_cancel_transfer: sáng 23/12 Tùng đã kiểm lại từ đầu (phiếu đặt lại về 0) ở Phan Văn Hớn và Gò Dầu,
--    cộng lại nữa thì tồn bị khống.
-- 2. stock_transfers.hidden: phiếu ẩn không hiện ở Giao hàng, Lịch sử bản ghi, Đối chiếu kho. Mở thẳng bằng đường dẫn cũ thì vẫn xem được.
-- 3. Tồn kho và Hạn dùng coi phiếu ẩn như trước khi hủy (hàng đã trừ khỏi sổ), nên hủy xong không làm hiện lại lô hay ly cũ.
alter table public.stock_transfers add column if not exists hidden boolean not null default false;
comment on column public.stock_transfers.hidden is '0202: phiếu đã hủy, ẩn khỏi các danh sách; hủy không cộng lại kho';

do $$
declare r record; v_by uuid; n int := 0;
begin
  select user_id into v_by from view_as_admins order by created_at limit 1;
  for r in select t.id, t.code, t.kind, t.created_by, t.day_end_id from stock_transfers t where t.id in (
      'bd41d467-0f82-4043-b5b6-18a7aa34e6bb', 'f9e62e82-578a-4522-819d-d93825200a79', '7ecea8e3-9bf0-460c-9977-0339d2a38ca8',
      '7ed58961-7b71-4c08-a216-f3cc77f3b559', 'fa16b1a8-eed6-499e-937d-be99ee16ce35', '4511037a-ac34-468e-8562-b61860ad4697',
      '95f3141f-013d-48e1-824f-5327519952f5') for update loop
    if r.kind <> 'return_expired' or r.day_end_id is null or public._transfer_state(r.id) <> 'sent' then
      raise exception 'Phiếu % không còn ở trạng thái chờ nhận, dừng lại để xem (0202)', r.code;
    end if;
    insert into stock_transfer_events (transfer_id, kind, note, created_by)
    values (r.id, 'cancelled', 'App tự lập, hàng vẫn ở chi nhánh. Hủy theo yêu cầu 23/12, không cộng lại kho vì đã kiểm kho lại từ đầu.', coalesce(v_by, r.created_by));
    update stock_transfers set hidden = true where id = r.id;
    n := n + 1;
  end loop;
  if n not in (0, 7) then raise exception 'Chỉ thấy % trong 7 phiếu (0202)', n; end if;
end $$;

/** Vá một đoạn của hàm đang chạy; đoạn cũ phải có đúng một chỗ. Chỉ dùng trong migration này. */
create or replace function pg_temp.patch(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn);
begin
  if (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 then
    raise exception 'không vá được % (0202): %', p_fn, left(p_old, 60);
  end if;
  execute replace(v_def, p_old, p_new);
end $$;

select pg_temp.patch('public.fn_stock_transfers(uuid, date, uuid)', 'or p_id is null and t.business_date', 'or p_id is null and not t.hidden and t.business_date');
select pg_temp.patch(p.oid::regprocedure, 'from stock_transfers t where (t.from_outlet = p_outlet or t.to_outlet = p_outlet) and', 'from stock_transfers t where not t.hidden and (t.from_outlet = p_outlet or t.to_outlet = p_outlet) and')
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'fn_history';
select pg_temp.patch(p.oid::regprocedure, 'where t.from_outlet = p_outlet and t.kind = ''return_expired'' and', 'where t.from_outlet = p_outlet and not t.hidden and t.kind = ''return_expired'' and')
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'fn_stock_check';
select pg_temp.patch(p.oid::regprocedure, 'and rt.kind = ''return_expired'' and public._transfer_state(rt.id) <> ''cancelled''', 'and rt.kind = ''return_expired'' and (rt.hidden or public._transfer_state(rt.id) <> ''cancelled'')')
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'fn_expiry_board';
select pg_temp.patch('public.fn_stock_overview(uuid)', 'where t.day_end_id = w.id and public._transfer_state(t.id) <> ''cancelled''', 'where t.day_end_id = w.id and (t.hidden or public._transfer_state(t.id) <> ''cancelled'')');
