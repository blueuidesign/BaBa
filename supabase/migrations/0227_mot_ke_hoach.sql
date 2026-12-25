-- 0227: Mỗi lúc một kế hoạch nấu-giao (Tùng 25/12/2026 17:58, 18:02).
-- Kế hoạch không còn gắn với hôm nay hay ngày mai: chốt xong thì chạy tới khi người dùng bấm Hoàn thành. for_date từ nay là ngày lập, chỉ để gọi tên.
alter table public.delivery_plans add column if not exists done_at timestamptz;
alter table public.delivery_plans add column if not exists done_by uuid references public.profiles(id);
alter table public.delivery_plans drop constraint if exists delivery_plans_status_check;
alter table public.delivery_plans add constraint delivery_plans_status_check check (status in ('active', 'replaced', 'deleted', 'open', 'done'));
comment on column public.delivery_plans.for_date is 'Ngày lập kế hoạch (từ 0227); trước đó là ngày giao';

-- Kế hoạch cũ: ngày giao đã qua thì coi như xong; còn nhiều bản cùng mở thì giữ bản chốt sau cùng
update public.delivery_plans p set status = 'done', done_at = now()
 where p.status = 'open' and (p.for_date < public.vn_today() or exists (select 1 from public.delivery_plans q where q.kitchen_id = p.kitchen_id and q.status = 'open' and q.for_date >= public.vn_today() and (q.created_at, q.id) > (p.created_at, p.id)));
update public.delivery_plans set for_date = (created_at at time zone 'Asia/Ho_Chi_Minh')::date where status = 'open';
create unique index if not exists delivery_plans_one_open on public.delivery_plans (kitchen_id) where status = 'open';

-- Hoàn thành kế hoạch: không đụng kho. Phần chưa giao hết vẫn hoàn thành được, hàng còn lại nằm trong kho bếp.
create or replace function public.fn_finish_flow_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v delivery_plans;
begin
  select * into v from delivery_plans where id = nullif(p->>'plan_id', '')::uuid for update;
  if v.id is null or auth.uid() is null or not public.can_access_outlet(v.kitchen_id) then raise exception 'Bạn không có quyền ở cơ sở này' using errcode = '42501'; end if;
  if v.status = 'done' then return jsonb_build_object('id', v.id, 'duplicate', true); end if;
  if v.status <> 'open' then raise exception 'Kế hoạch này vừa được máy khác sửa hoặc xóa. Mở lại để xem bản mới.' using hint = 'RELOAD'; end if;
  update delivery_plans set status = 'done', done_at = now(), done_by = auth.uid() where id = v.id;
  return jsonb_build_object('id', v.id);
end $$;
revoke all on function public.fn_finish_flow_plan(jsonb) from public, anon;
grant execute on function public.fn_finish_flow_plan(jsonb) to authenticated;

do $patch$
declare d text;
begin
  d := pg_get_functiondef('public.fn_flow_lock_plan(jsonb)'::regprocedure);
  if position('chưa hoàn thành' in d) = 0 then
    d := public._patch_once(d, $a$if v_day is null or v_day < d or v_day > d + 7 then raise exception 'Chọn ngày từ hôm nay tới 7 ngày sau'; end if;$a$, '');
    d := public._patch_once(d, $a$select id into v_old from delivery_plans where kitchen_id = v_k and for_date = v_day and status = 'open';$a$,
      $b$select id, for_date into v_old, v_day from delivery_plans where kitchen_id = v_k and status = 'open';
  v_day := coalesce(v_day, d);
  if v_old is not null and v_seen is null then raise exception 'Đang có kế hoạch lập ngày % chưa hoàn thành. Sửa kế hoạch đó, hoặc bấm Hoàn thành rồi lập kế hoạch mới.', to_char(v_day, 'DD/MM') using hint = 'RELOAD'; end if;$b$);
    d := public._patch_once(d, $a$raise exception 'Kế hoạch ngày % vừa được máy khác chốt. Mở lại để xem bản mới rồi sửa tiếp.', to_char(v_day, 'DD/MM') using hint = 'RELOAD';$a$,
      $b$raise exception 'Kế hoạch vừa được máy khác sửa hoặc hoàn thành. Mở lại để xem bản mới.' using hint = 'RELOAD';$b$);
    execute d;
  end if;

  d := pg_get_functiondef('public.fn_flow(uuid)'::regprocedure);
  if position('pl.for_date >= d' in d) > 0 then
    d := public._patch_once(d, $a$ and pl.for_date >= d - 1)$a$, ')');
    d := public._patch_once(d, $a$ and pl.status = 'open' and pl.for_date >= d$a$, $b$ and pl.status = 'open'$b$);
    -- Đối chiếu lúc giao cần biết chi nhánh còn bao nhiêu thanh long, đậu phộng, không chỉ cacao, matcha
    d := public._patch_once(d, $a$(a.grp = 'packaging' or a.code in ('cacao', 'matcha'))$a$,
      $b$(a.grp = 'packaging' or a.code in ('cacao', 'matcha') or (a.unit = 'g' and not a.cooked_at_kitchen and a.cooked_of is null and a.soaked_of is null and a.frozen_of is null and a.cup_of is null))$b$);
    execute d;
  end if;

  d := pg_get_functiondef('public._flow_open_plan(uuid, uuid, jsonb)'::regprocedure);
  if position('pl.for_date >=' in d) > 0 then execute public._patch_once(d, $a$ and pl.for_date >= public.vn_today()$a$, ''); end if;

  -- Giao độc lập (solo): phiếu không tính vào kế hoạch
  d := pg_get_functiondef('public.fn_send_transfer(jsonb)'::regprocedure);
  if position('solo' in d) = 0 then execute public._patch_once(d, $a$if nullif(p->>'plan_id', '') is null then p := p || jsonb_build_object('plan_id', public._flow_open_plan$a$,
      $b$if nullif(p->>'plan_id', '') is null and not coalesce((p->>'solo')::boolean, false) then p := p || jsonb_build_object('plan_id', public._flow_open_plan$b$); end if;

  -- Phiếu giao: số ngày bán tính từ ngày giao phiếu, vì kế hoạch không còn ngày giao
  d := pg_get_functiondef('public.fn_stock_transfers(uuid, date, uuid)'::regprocedure);
  if position('dp.for_date - 1' in d) > 0 then execute public._patch_once(d, $a$coalesce(dp.for_date - 1, (dp.created_at$a$, $b$coalesce(case when dp.for_date is not null then t.business_date - 1 end, (dp.created_at$b$); end if;

  d := pg_get_functiondef('public.fn_delivery_plans(uuid)'::regprocedure);
  if position('done_at' in d) = 0 then execute public._patch_once(d, $a$'for_date', p.for_date,$a$, $b$'for_date', p.for_date, 'done_at', p.done_at, 'done_by', public._person_label(p.done_by),$b$); end if;
end $patch$;
