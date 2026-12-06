-- 0070 · Tách "Điện nước, internet" thành 2 loại và thêm loại "AI" (Tùng 06/12/2026, áp dụng từ tháng 11)
-- Thay đổi:
--   1) Loại dien_nuoc đổi tên hiển thị thành "Điện nước" (mã giữ nguyên, các khoản điện nước cũ vẫn đúng nghĩa).
--   2) Thêm loại "Internet" (internet) và "AI" (ai, vd: tài khoản Claude, ChatGPT) trong nhóm Vận hành, hiệu lực từ 01/11/2026.
--   3) Khoản chi từ 01/11 đang ở "Điện nước, internet" mà tên là AI hoặc internet: chuyển sang loại mới theo cách
--      sổ cái nối thêm (đảo khoản cũ với lý do, ghi khoản mới trỏ replaces_id), giữ ngày chi, số tiền, kỳ phân bổ, người ghi.
-- Báo cáo lãi ròng đọc loại vận hành từ bảng, nên 2 loại mới tự hiện thành dòng riêng.

update public.expense_categories set name = 'Điện nước'
 where code = 'dien_nuoc' and valid_to is null and name = 'Điện nước, internet';

insert into public.expense_categories (org_id, code, name, group_code, example_text, counts_in_period_pnl, legacy_category, sort_order, valid_from)
select g.id, v.code, v.name, 'van_hanh', v.ex, true, v.legacy, v.ord, date '2026-11-01'
  from public.orgs g
 cross join (values ('internet', 'Internet', 'vd: wifi, 4G', 'dien_nuoc', 81), ('ai', 'AI', 'vd: tài khoản Claude, ChatGPT', 'khac', 82)) v(code, name, ex, legacy, ord)
 where not exists (select 1 from public.expense_categories c where c.org_id = g.id and c.code = v.code and c.valid_to is null);

do $$
declare r record; v_to uuid; v_lbl text;
begin
  for r in select e.*, c.org_id from public.expenses e join public.expense_categories c on c.id = e.category_id
            where c.code = 'dien_nuoc' and e.status = 'active' and e.spent_on >= date '2026-11-01'
              and (e.item_name ~* '(claude|chatgpt|gpt|gemini|openai|\mai\M)' or e.item_name ~* '(internet|wifi|wi-fi|4g|5g|cáp quang|mạng)') loop
    if r.item_name ~* '(claude|chatgpt|gpt|gemini|openai|\mai\M)' then v_lbl := 'ai'; else v_lbl := 'internet'; end if;
    select id into v_to from public.expense_categories where org_id = r.org_id and code = v_lbl and valid_to is null;
    perform public.fn_reverse_expense_inner(r.id, 'Đổi loại chi: ' || case v_lbl when 'ai' then 'AI' else 'Internet' end);
    insert into public.expenses (outlet_id, spent_on, category, amount_vnd, note, source, category_id, item_name, period_from, period_to, replaces_id, created_by)
    values (r.outlet_id, r.spent_on, case v_lbl when 'ai' then 'khac' else 'dien_nuoc' end, r.amount_vnd, r.note, r.source, v_to, r.item_name,
            r.period_from, r.period_to, r.id, r.created_by);
  end loop;
end $$;
