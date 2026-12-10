-- 0140 (Tùng 10/12/2026 11:17): "chỉ cần chụp ảnh quầy và bảng hiệu là bắt buộc, ảnh thứ 3 là optional".
-- Chụp ảnh cơ sở xong (done_at) khi có ảnh quầy và ảnh bảng hiệu; ảnh card xanh, card trắng không bắt buộc.
-- Lần chụp đã có đủ hai ảnh bắt buộc mà chưa có done_at thì ghi done_at = giờ của ảnh bắt buộc chụp sau cùng.

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.proname = 'fn_add_outlet_photo' and p.pronamespace = 'public'::regnamespace;
  v_new := replace(v_def, $a$(select count(distinct kind) from outlet_photos where check_id = c.id) = 3$a$,
    $a$(select count(distinct kind) from outlet_photos where check_id = c.id and kind in ('quay', 'bang_hieu')) = 2$a$);
  if v_new = v_def then raise exception 'không vá được fn_add_outlet_photo'; end if;
  execute v_new;
end $$;

update public.outlet_photo_checks c
   set done_at = (select max(ph.created_at) from public.outlet_photos ph where ph.check_id = c.id and ph.kind in ('quay', 'bang_hieu'))
 where c.done_at is null
   and (select count(distinct ph.kind) from public.outlet_photos ph where ph.check_id = c.id and ph.kind in ('quay', 'bang_hieu')) = 2;
