-- 0152 · Bảng chọn Buffet: hạt trước, nguyên liệu khác sau, mỗi nhóm theo ABC tiếng Việt
-- Vì sao: Tùng 11/12/2026 09:18 "các loại hạt hiển thị theo hướng hạt trước và các loại nguyên liệu khác sau nhé.
--   Và trong 2 nhóm đó thì mỗi nhóm sẽ hiển thị theo dạng alphabeta". 09:24 chọn "Chỉ hạt, đậu, ngũ cốc thật":
--   hạt = đậu đỏ, đậu đen, đậu phộng, mè đen, gạo lứt, bắp (phổ thông) và hạt điều, hạnh nhân, óc chó (cao cấp);
--   khác = bí đỏ, thanh long, khoai lang, bột lá dứa, cacao, matcha.
-- Thay đổi:
--   1) ingredients.is_seed boolean (mặc định false): nguyên liệu là hạt, đậu, ngũ cốc; dùng để xếp thứ tự.
--   2) fn_buffet_options trả thêm 'seed'. App xếp trong mỗi nhóm cao cấp, phổ thông: hạt trước, rồi theo tên
--      (localeCompare 'vi', Đ đứng sau D); thôi xếp theo số lần chọn.
-- Tương thích ngược: cột mới, khóa mới; app cũ bỏ qua.
-- Kiểm thử: tests/db/t_67_buffet_nhom.sql
alter table public.ingredients add column if not exists is_seed boolean not null default false;
comment on column public.ingredients.is_seed is 'Hạt, đậu, ngũ cốc (Tùng 11/12/2026): Buffet xếp nhóm này trước';
update public.ingredients set is_seed = true
 where code in ('dau_do', 'u_f07d2f0a', 'dau_phong', 'me', 'gao_lut', 'bap', 'dieu', 'hanh_nhan', 'oc_cho') and not is_seed;

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_buffet_options(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$'tier', x.buffet_tier)$a$, $a$'tier', x.buffet_tier, 'seed', x.is_seed)$a$);
  v_new := replace(v_new, $a$select i.id, i.name, i.unit, i.buffet_tier, i.sort_order,$a$, $a$select i.id, i.name, i.unit, i.buffet_tier, i.sort_order, i.is_seed,$a$);
  if v_new = v_def or position('i.is_seed,' in v_new) = 0 then raise exception 'không vá được fn_buffet_options'; end if;
  execute v_new;
end $$;
