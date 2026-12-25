-- 0226: Chia ly ghi rõ mỗi chi nhánh bao nhiêu ly (Tùng 25/12/2026 16:21).
-- shares: {chi nhánh: số ly}. Chỉ là phần để dành, kho bếp vẫn chung một số ly cho mỗi món; trống là chia chung như trước.
alter table public.cup_batches add column if not exists shares jsonb;
comment on column public.cup_batches.shares is 'Số ly để dành cho từng chi nhánh trong lần chia này; null là không ghi riêng cho ai';

create or replace function public._patch_once(src text, a text, b text) returns text language plpgsql immutable set search_path = public as $$
declare n int := (length(src) - length(replace(src, a, ''))) / length(a);
begin
  if n <> 1 then raise exception 'Chỗ cần vá khớp % lần: %', n, left(a, 80); end if;
  return replace(src, a, b);
end $$;
revoke all on function public._patch_once(text, text, text) from public, anon, authenticated;

-- Vá bằng thay chuỗi: mỗi chỗ phải khớp đúng một lần, không thì dừng, không đổi gì
do $patch$
declare d text;
begin
  d := pg_get_functiondef('public.fn_flow_split(jsonb)'::regprocedure);
  if position('shares' in d) = 0 then
    d := public._patch_once(d, $a$if v_n = 0 then raise exception 'Chưa nhập số ly nào'; end if;$a$,
      $b$if v_n = 0 then raise exception 'Chưa nhập số ly nào'; end if;
  if exists (select 1 from jsonb_array_elements(p->'lines') l where nullif(l->>'outlet_id', '') is not null and not exists (select 1 from outlets o where o.id = (l->>'outlet_id')::uuid and o.kitchen_id = v_o)) then raise exception 'Có chi nhánh không nhận hàng từ bếp này' using hint = 'RELOAD'; end if;$b$);
    d := public._patch_once(d, $a$insert into cup_batches (outlet_id, product_id, cup_item_id, cups, made_at, plan_id, client_id, created_by) values (v_o, x.product_id, v_item, x.cups, at, v_plan, v_client, auth.uid())$a$,
      $b$insert into cup_batches (outlet_id, product_id, cup_item_id, cups, made_at, plan_id, client_id, created_by, shares) values (v_o, x.product_id, v_item, x.cups, at, v_plan, v_client, auth.uid(),
      (select jsonb_object_agg(z.o, z.n) from (select l->>'outlet_id' o, sum((l->>'cups')::int) n from jsonb_array_elements(p->'lines') l where (l->>'product_id')::uuid = x.product_id and nullif(l->>'outlet_id', '') is not null group by 1) z))$b$);
    execute d;
  end if;
  d := pg_get_functiondef('public.fn_flow(uuid)'::regprocedure);
  if position('split_out' in d) = 0 then
    d := public._patch_once(d, $a$'plan_id', b.plan_id) order by b.created_at desc) from cup_batches b$a$, $b$'plan_id', b.plan_id, 'shares', b.shares) order by b.created_at desc) from cup_batches b$b$);
    d := public._patch_once(d, $a$'sent', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', z.to_outlet$a$,
      $b$'split_out', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', z.o, 'product_id', z.product_id, 'cups', z.n)) from (select s.key o, b.product_id, sum(s.value::int) n from cup_batches b cross join lateral jsonb_each_text(b.shares) s where b.plan_id = pl.id and b.status = 'active' group by 1, 2) z), '[]'::jsonb),
          'sent', coalesce((select jsonb_agg(jsonb_build_object('outlet_id', z.to_outlet$b$);
    execute d;
  end if;
end $patch$;
