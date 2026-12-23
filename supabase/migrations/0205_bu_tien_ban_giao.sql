-- 0205 Bù tiền ở màn Bàn giao (việc 22; Tùng 23/12 11:28, duyệt 14:11; thiết kế BU08–BU13, quy tắc G1–G6)
-- Nối tiếp 0201: ngoài lúc Kiểm tiền, nhân viên bù được lúc bàn giao, kể cả khi chưa ghi cuối ngày.
-- box_vnd vẫn là tổng tiền đưa chủ, giờ = đếm được + bù, nên declared_vnd = box − keep và mọi chỗ tính Giao chủ trong ca giữ nguyên.
-- Lần bàn giao trước 0205 có counted_vnd = null: không biết đủ hay thiếu, mọi cách tính như cũ.
alter table public.cash_handovers
  add column if not exists counted_vnd int,
  add column if not exists topup_vnd int not null default 0,
  add column if not exists expected_vnd int,
  add column if not exists known_short_vnd int not null default 0,
  add column if not exists short_reason text;
alter table public.cash_handovers drop constraint if exists cash_handovers_topup_ck;
alter table public.cash_handovers add constraint cash_handovers_topup_ck
  check (topup_vnd >= 0 and known_short_vnd >= 0 and (topup_vnd = 0 or counted_vnd is not null) and (counted_vnd is null or box_vnd = counted_vnd + topup_vnd));
comment on column public.cash_handovers.counted_vnd is 'Tiền mặt nhân viên đếm được khi bàn giao (0205). null = bản ghi trước 0205 hoặc lần giao chỉ ghi số tiền.';
comment on column public.cash_handovers.topup_vnd is 'Tiền nhân viên bù khi bàn giao (0205). box_vnd = counted_vnd + topup_vnd. Hủy lần bàn giao thì khoản bù hủy theo.';
comment on column public.cash_handovers.expected_vnd is 'Tiền lẽ ra trong két lúc bàn giao theo app (0205); null khi chưa có căn cứ (chưa ghi két đầu ca, hoặc cuối ngày không đếm tiền).';
comment on column public.cash_handovers.known_short_vnd is 'Phần thiếu đã biết từ lúc Kiểm tiền và chưa bù (0205). Thiếu quá phần này mà không bù thì bắt buộc lý do.';

-- Tổng tiền bù ở các lần bàn giao còn hiệu lực. p_in_shift: true = trước khi ghi cuối ngày, false = sau, null = tất cả
create or replace function public._handover_topup(p_outlet uuid, p_date date, p_in_shift boolean default null) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(h.topup_vnd), 0)::int from cash_handovers h
   where h.outlet_id = p_outlet and h.business_date = p_date and h.topup_vnd > 0
     and (p_in_shift is null or h.in_shift = p_in_shift) and public._cash_handover_state(h.id) <> 'cancelled'
$$;

-- Tiền đã bù cho phần thiếu lúc Kiểm tiền: bù ngay lúc đếm + bù khi bàn giao sau đó, không quá số thiếu lúc đếm
-- (phần thiếu thêm phát sinh sau lúc đếm mà bù thì không làm két lúc đếm thành thừa)
create or replace function public._cash_bu(p_day_end uuid) returns int
language sql stable security definer set search_path = public as $$
  select d.cash_topup_vnd + least(public._handover_topup(d.outlet_id, d.business_date, false),
           greatest(-(coalesce(public._cash_diff_count(d.outlet_id, d.business_date, d.cash_counted_vnd), 0) + d.cash_topup_vnd), 0))
    from day_ends d where d.id = p_day_end
$$;
revoke all on function public._handover_topup(uuid, date, boolean) from public, anon, authenticated;
revoke all on function public._cash_bu(uuid) from public, anon, authenticated;

-- Vá một đoạn trong hàm đang chạy; không thấy đúng số chỗ cần vá thì dừng cả migration (p_times null: vá mọi chỗ, ít nhất một)
create or replace function pg_temp.patch(p_fn text, p_old text, p_new text, p_times int default 1) returns void language plpgsql as $f$
declare v_def text := pg_get_functiondef(p_fn::regprocedure); n int;
begin
  n := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if n = 0 or n <> coalesce(p_times, n) then raise exception 'không vá được %: thấy % chỗ, cần % (%)', p_fn, n, coalesce(p_times::text, 'ít nhất 1'), left(p_old, 60); end if;
  execute replace(v_def, p_old, p_new);
end $f$;

do $$
begin
  -- 1. Bàn giao: nhận counted_vnd + topup_vnd (app mới); give_vnd (app cũ) giữ nguyên cách cũ
  perform pg_temp.patch('public.fn_declare_cash_handover(jsonb)', $o$v_self boolean; v_shift boolean; v_avail int;$o$, $n$v_self boolean; v_shift boolean; v_avail int;
  v_cnt int := nullif(p->>'counted_vnd', '')::int; v_topup int := coalesce(nullif(p->>'topup_vnd', '')::int, 0);
  v_expected int; v_known int := 0; v_lack int; v_diff int; v_reason text := nullif(btrim(coalesce(p->>'short_reason', '')), '');$n$);
  -- tiền bù của lần trước nằm trong declared_vnd nhưng không lấy từ két
  perform pg_temp.patch('public.fn_declare_cash_handover(jsonb)', $o$coalesce((select sum(h.declared_vnd) from cash_handovers h$o$, $n$coalesce((select sum(h.declared_vnd - h.topup_vnd) from cash_handovers h$n$);
  perform pg_temp.patch('public.fn_declare_cash_handover(jsonb)', $o$  if v_give is not null then
$o$, $n$  if v_cnt is not null then
    if v_cnt < 0 or v_topup < 0 then raise exception 'Số tiền không được âm' using errcode = 'P0001'; end if;
    -- G1: lẽ ra trong két. Đã ghi cuối ngày: tiền còn theo sổ + phần thiếu lúc đếm chưa bù; chưa ghi: như bước Kiểm tiền
    if not v_shift then
      if v_counted is not null then
        v_diff := (public._cash_after_count(v_outlet, v_date)->>'diff_at_count_vnd')::int;
        v_known := greatest(-(v_diff + (select cash_topup_vnd from day_ends where id = v_end) + public._handover_topup(v_outlet, v_date, false)), 0);
        v_expected := v_avail + v_known;
      end if;
    elsif exists (select 1 from cash_opens where outlet_id = v_outlet and business_date = v_date) then
      v_expected := greatest((public._cash_live(v_outlet, v_date)->>'box_vnd')::int, 0);
    end if;
    v_lack := v_expected - v_cnt;
    if v_topup > 0 and coalesce(v_lack, 0) <= public._cash_ignore(v_outlet) then
      raise exception 'Két không còn thiếu nên không cần bù. Số trên app vừa đổi, mở lại màn Bàn giao để xem.' using errcode = 'P0001';
    end if;
    if v_topup > v_lack then
      raise exception 'Số bù (%) nhiều hơn số đang thiếu (%). Sửa lại số bù.', public._vnd(v_topup), public._vnd(v_lack) using errcode = 'P0001';
    end if;
    -- G4: thiếu thêm so với lúc kiểm tiền mà không bù thì phải có lý do; chưa ghi cuối ngày thì để bước Kiểm tiền hỏi
    if not v_shift and v_lack - v_topup - v_known > public._cash_ignore(v_outlet) and v_reason is null then
      raise exception 'Thiếu thêm % so với lúc kiểm tiền. Chọn lý do rồi bàn giao lại.', public._vnd(v_lack - v_topup - v_known) using errcode = 'P0001';
    end if;
    v_give := v_cnt + v_topup;
    v_avail := v_expected;
  end if;
  if v_give is not null then
$n$);
  perform pg_temp.patch('public.fn_declare_cash_handover(jsonb)', $o$recorded_late, handback, box_avail_vnd)$o$, $n$recorded_late, handback, box_avail_vnd, counted_vnd, topup_vnd, expected_vnd, known_short_vnd, short_reason)$n$);
  perform pg_temp.patch('public.fn_declare_cash_handover(jsonb)', $o$case when v_give is not null and not v_shift then v_avail end)$o$, $n$case when v_give is not null and not v_shift then v_avail end,
          v_cnt, case when v_cnt is null then 0 else v_topup end, v_expected, v_known, case when coalesce(v_lack, 0) > public._cash_ignore(v_outlet) then v_reason end)$n$);
  perform pg_temp.patch('public._handover_avail(uuid)', $o$greatest(coalesce(d.cash_counted_vnd, 0)$o$, $n$case when h.counted_vnd is not null then h.known_short_vnd else 0 end + greatest(coalesce(d.cash_counted_vnd, 0)$n$);
  perform pg_temp.patch('public._handover_avail(uuid)', $o$sum(x.declared_vnd)$o$, $n$sum(x.declared_vnd - x.topup_vnd)$n$);

  -- 2. Chủ sửa lần bàn giao: giữ phần bù, số đếm được theo số mới
  perform pg_temp.patch('public.fn_edit_cash_handover(jsonb)', $o$in_shift, recorded_late, handback, box_avail_vnd, edit_of)$o$, $n$in_shift, recorded_late, handback, box_avail_vnd, edit_of,
                              counted_vnd, topup_vnd, expected_vnd, known_short_vnd, short_reason)$n$);
  perform pg_temp.patch('public.fn_edit_cash_handover(jsonb)', $o$h.in_shift, h.recorded_late, h.handback, h.box_avail_vnd, h.id)$o$, $n$h.in_shift, h.recorded_late, h.handback, h.box_avail_vnd, h.id,
          case when h.counted_vnd is not null then v_box - least(h.topup_vnd, v_box) end, least(h.topup_vnd, v_box), h.expected_vnd, h.known_short_vnd, h.short_reason)$n$);

  -- 3. Ghi lại cuối ngày sau khi đã bù lúc bàn giao: không đòi bù hay lý do lần nữa cho phần đã bù
  perform pg_temp.patch('public.fn_post_day_end(jsonb)', $o$'')::int, 0); v_lack int;$o$, $n$'')::int, 0); v_lack int; v_bg int;$n$);
  perform pg_temp.patch('public.fn_post_day_end(jsonb)', $o$  -- 0201: tiền nhân viên bù (Tùng 23/12 10:04)$o$, $n$  -- 0205: phần đã bù ở lần bàn giao sau lúc kiểm tiền, không quá số thiếu
  v_bg := least(public._handover_topup(v_outlet, v_date, false),
    greatest(coalesce(v_open, 0) + public._cash_given(v_outlet, v_date, true) - public._cash_taken(v_outlet, v_date) - public._shift_expense(v_outlet, v_date) + v_ecash - coalesce(v_cash, 0), 0));
  -- 0201: tiền nhân viên bù (Tùng 23/12 10:04)$n$);
  perform pg_temp.patch('public.fn_post_day_end(jsonb)', $o$ + v_ecash - coalesce(v_cash, 0);$o$, $n$ + v_ecash - coalesce(v_cash, 0) - v_bg;$n$);
  perform pg_temp.patch('public.fn_post_day_end(jsonb)', $o$abs(v_cash + v_topup - $o$, $n$abs(v_cash + v_topup + v_bg - $n$, 2);

  -- 4. Lệch két sau khi bù ở mọi chỗ tổng hợp (G6)
  perform pg_temp.patch('public.fn_attention(date)', 'd.cash_topup_vnd', 'public._cash_bu(d.id)', 4);
  perform pg_temp.patch('public.fn_shrinkage(date, date, uuid, uuid)', 'd.cash_topup_vnd', 'public._cash_bu(d.id)');
  perform pg_temp.patch('public.fn_chain_overview(date, date, uuid)', 'd.cash_topup_vnd', 'public._cash_bu(d.id)');
  -- Báo cáo nhân viên: lệch lúc đếm gồm cả phần thiếu phát hiện và bù ngay lúc bàn giao; Đã bù là tổng mọi lần bù
  perform pg_temp.patch('public.fn_staff_month(uuid, uuid, date, date)', $o$coalesce(public._cash_diff_count(de.outlet_id, de.business_date, de.cash_counted_vnd), 0) as diff$o$,
    $n$coalesce(public._cash_diff_count(de.outlet_id, de.business_date, de.cash_counted_vnd), 0)
                 - (public._handover_topup(de.outlet_id, de.business_date) - (public._cash_bu(de.id) - de.cash_topup_vnd)) as diff$n$);
  perform pg_temp.patch('public.fn_staff_month(uuid, uuid, date, date)', $o$(select sum(cash_topup_vnd) from de)$o$, $n$(select sum(cash_topup_vnd + public._handover_topup(outlet_id, business_date)) from de)$n$);

  -- 5. Cần xử lý: thiếu thêm lúc bàn giao mà chưa bù (G4), xét lần bàn giao mới nhất của ngày
  perform pg_temp.patch('public.fn_attention(date)', $o$    -- 0171: tiền mặt đổi sau lúc đếm, chưa có lần bàn giao nào sau đó$o$, $n$    -- 0205: lúc bàn giao thiếu thêm so với lúc kiểm tiền, chưa bù (Tùng 23/12 14:11)
    select 'tien', 3, m.id, m.name,
           m.name || ': bàn giao thiếu ' || case when h.known_short_vnd > 0 then 'thêm ' else '' end || public._vnd(h.expected_vnd - h.box_vnd - h.known_short_vnd),
           'Lẽ ra ' || public._vnd(h.expected_vnd) || ', đếm được ' || public._vnd(h.counted_vnd) || case when h.topup_vnd > 0 then ', bù ' || public._vnd(h.topup_vnd) else '' end
             || coalesce(' · lý do: ' || h.short_reason, '') || coalesce(' · "' || h.note || '"', '') || ' · ' || public._person_label(h.created_by),
           '/bao-cao-ngay?o=' || m.id || '&d=' || h.business_date, h.created_at
      from mine m cross join lateral (select x.* from cash_handovers x where x.outlet_id = m.id and x.business_date = v_date and not x.in_shift and x.counted_vnd is not null
             and public._cash_handover_state(x.id) <> 'cancelled' order by x.created_at desc limit 1) h
     where h.expected_vnd - h.box_vnd - h.known_short_vnd > public._cash_ignore(m.id)
    union all
    -- 0171: tiền mặt đổi sau lúc đếm, chưa có lần bàn giao nào sau đó$n$);
  perform pg_temp.patch('public.fn_attention(date)', $o$' · đưa bạn ' || public._vnd(h.box_vnd) || $o$, $n$' · đưa bạn ' || public._vnd(h.box_vnd) || case when h.topup_vnd > 0 then ' (gồm bù ' || public._vnd(h.topup_vnd) || ')' else '' end || $n$, null);

  -- 6. Đọc: danh sách, chi tiết, lịch sử, thông báo cho chủ
  perform pg_temp.patch('public.fn_cash_handovers(uuid, date, date)', $o$'handback', h.handback, 'box_avail_vnd', h.box_avail_vnd,$o$, $n$'handback', h.handback, 'box_avail_vnd', h.box_avail_vnd,
      'counted_vnd', h.counted_vnd, 'topup_vnd', h.topup_vnd, 'expected_vnd', h.expected_vnd, 'known_short_vnd', h.known_short_vnd, 'short_reason', h.short_reason,$n$);
  perform pg_temp.patch('public.fn_cash_record(text, uuid)', $o$'edited', h.edit_of is not null)$o$, $n$'edited', h.edit_of is not null,
      'short_counted_vnd', h.counted_vnd, 'topup_vnd', h.topup_vnd, 'short_expected_vnd', h.expected_vnd, 'short_reason', h.short_reason)$n$);
  perform pg_temp.patch('public.fn_history(uuid, date, date)', $o$      h.note, h.declared_vnd,$o$, $n$      concat_ws(' · ', case when h.topup_vnd > 0 then 'gồm nhân viên bù ' || public._vnd(h.topup_vnd) end, h.short_reason, h.note), h.declared_vnd,$n$);
  perform pg_temp.patch('public.trg_cash_handover_notify()', $o$ || ' · bấm để nhận'$o$, $n$ || case when new.expected_vnd - new.counted_vnd > public._cash_ignore(new.outlet_id)
             then ' · két thiếu ' || public._vnd(new.expected_vnd - new.counted_vnd)
               || case when new.topup_vnd = 0 then ', chưa bù' when new.box_vnd >= new.expected_vnd then ', nhân viên đã bù đủ' else ', nhân viên bù ' || public._vnd(new.topup_vnd) end
               || coalesce(' · lý do: ' || new.short_reason, '') else '' end || ' · bấm để nhận'$n$);
end $$;
