-- 0150 · Buffet thêm 4 loại phổ thông; admin gắn nhóm Buffet ở Thiết lập
-- Vì sao: Tùng 11/12/2026 09:09 "đều là hạt phổ thông nhé. và thêm hết. Đồng ý với đề xuất của bạn".
--   Bảng chọn Buffet chỉ hiện nguyên liệu có ingredients.buffet_tier. Danh sách gắn ở 0066 (21/11) chưa có
--   Đậu đen, Gạo lứt, Đậu phộng, Khoai lang mật (vào công thức sau đó, 0067–0086), nên Buffet không hiện 4 loại này.
-- Thay đổi:
--   1) Gắn buffet_tier = 'regular' cho đậu đen (u_f07d2f0a), gạo lứt, đậu phộng, khoai lang mật.
--   2) fn_set_org_setting nhận khóa 'buffet_tier:<id>' với giá trị premium | regular | '' (bỏ khỏi Buffet); chỉ admin;
--      ghi org_settings_log như các mục khác.
--   3) fn_org_settings trả thêm 'buffet_items': nguyên liệu khô mua về (nhóm main, additive) còn dùng, kèm nhóm Buffet.
-- Tương thích ngược: không đổi nghĩa cột; đơn Buffet cũ giữ nguyên.
-- Kiểm thử: tests/db/t_67_buffet_nhom.sql

update public.ingredients set buffet_tier = 'regular'
 where code in ('u_f07d2f0a', 'gao_lut', 'dau_phong', 'khoai') and status = 'active' and buffet_tier is null;

do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef('public.fn_set_org_setting(jsonb)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$  if v_key like 'cook_ratio:%' then$a$,
    $a$  -- 0150: nhóm Buffet của từng nguyên liệu (premium, regular, '' = bỏ khỏi Buffet); chỉ admin
  if v_key like 'buffet_tier:%' then
    if not public.is_org_admin() then raise exception 'Chỉ admin sửa được nhóm Buffet' using errcode = '42501'; end if;
    v_target := substr(v_key, strpos(v_key, ':') + 1)::uuid;
    if not exists (select 1 from ingredients where id = v_target and org_id = v_org and grp in ('main', 'additive') and kind = 'purchased'
                     and cooked_of is null and soaked_of is null and frozen_of is null and card_for_product is null) then
      raise exception 'Chọn một nguyên liệu khô mua về';
    end if;
    if v_val not in ('premium', 'regular', '') then raise exception 'Nhóm Buffet phải là Cao cấp, Phổ thông hoặc Không dùng'; end if;
    select buffet_tier into v_old from ingredients where id = v_target;
    update ingredients set buffet_tier = nullif(v_val, '') where id = v_target;
    insert into org_settings_log (org_id, key, old_value, new_value, changed_by) values (v_org, v_key, v_old, nullif(v_val, ''), auth.uid());
    return jsonb_build_object('key', v_key, 'value', nullif(v_val, ''));
  end if;

  if v_key like 'cook_ratio:%' then$a$);
  if v_new = v_def then raise exception 'không vá được fn_set_org_setting'; end if;
  execute v_new;

  select pg_get_functiondef('public.fn_org_settings(uuid)'::regprocedure) into v_def;
  v_new := replace(v_def, $a$    'ratios', coalesce(($a$,
    $a$    'buffet_items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'tier', i.buffet_tier) order by (i.buffet_tier is null), i.grp desc, i.sort_order, i.name)
                from ingredients i where i.org_id = v_org and i.status = 'active' and i.grp in ('main', 'additive') and i.kind = 'purchased'
                 and i.cooked_of is null and i.soaked_of is null and i.frozen_of is null and i.card_for_product is null), '[]'::jsonb),
    'ratios', coalesce(($a$);
  if v_new = v_def then raise exception 'không vá được fn_org_settings'; end if;
  execute v_new;
end $$;
