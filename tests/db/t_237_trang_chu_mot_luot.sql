-- 0237: Trang chủ, mở app, danh mục lấy trong một lượt. Số và quyền phải y như từng lệnh riêng trước đây.
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; adm uuid := '2e8b7277-123f-4b66-8475-eb01a5266e0d';
  d date := public.vn_today(); u record; o record; h jsonb; c jsonb; m jsonb; j jsonb; full_j jsonb; ok boolean; n1 int; n2 int;
begin
  for u in select * from (values ('admin', adm, true), ('chủ', (f->>'owner')::uuid, true), ('nhân viên', (f->>'staff')::uuid, false)) v(ten, id, ql) loop
    perform t.login(u.id);
    -- fn_home: từng phần bằng đúng lệnh riêng
    -- Chạy bằng vai trò của app để RLS có tác dụng thật
    set local role authenticated;
    h := public.fn_home(a, d, u.ql); m := public.fn_boot(); c := public.fn_catalog(a); n1 := public.fn_unread(a, now() - interval '30 days', u.id);
    select count(*) into n2 from notifications n where n.outlet_id = a and n.created_at >= now() - interval '30 days' and n.id not in (select r.notification_id from notification_reads r where r.user_id = u.id);
    reset role;
    perform t.eq(n1, n2, 'số thông báo chưa đọc: ' || u.ten);
    perform t.eq(h->'err', '{}'::jsonb, 'không phần nào lỗi: ' || u.ten);
    perform t.eq(h->'handovers', public.fn_cash_handovers(case when u.ql then null else a end, d - 45, null), 'bàn giao: ' || u.ten);
    perform t.eq(h->'attendance', public.fn_attendance(a, d, d), 'chấm công: ' || u.ten);
    perform t.eq(h->'transfers', public.fn_stock_transfers(a, null, null), 'phiếu chuyển kho: ' || u.ten);
    perform t.eq((h->'att_settings') - 'server_ms' - 'server_now', public.fn_attendance_settings(a) - 'server_ms' - 'server_now', 'mốc giờ: ' || u.ten);
    perform t.eq(h->'syrup', public.fn_syrup_state(a), 'nước đường: ' || u.ten);
    perform t.eq(h->'tasks', public.fn_stock_tasks(a), 'việc nhờ: ' || u.ten);
    perform t.eq(h->'gives', public.fn_cash_gives(a, d - 7, d), 'chủ giao: ' || u.ten);
    perform t.ok(h ? 'flow' and h ? 'sales' and h ? 'shift' and h ? 'pays' and h ? 'people' and not h ? 'cook', 'chi nhánh đủ phần, không có phần của bếp: ' || u.ten);
    -- Cần xử lý lọc theo cơ sở = lấy hết rồi bỏ bớt
    full_j := public.fn_attention(d);
    perform t.eq(public.fn_attention_in(d, null), full_j, 'không lọc thì như cũ: ' || u.ten);
    for o in select id from outlets where public.can_access_outlet(id) loop
      perform t.eq(public.fn_attention_in(d, array[o.id])->'items', coalesce((select jsonb_agg(x order by n) from jsonb_array_elements(full_j->'items') with ordinality z(x, n) where x->>'outlet_id' = o.id::text), '[]'::jsonb), 'lọc đúng một cơ sở: ' || u.ten);
    end loop;
    -- fn_boot, fn_catalog
    perform t.eq(m->'profile'->>'id', u.id::text, 'hồ sơ: ' || u.ten);
    perform t.eq(jsonb_array_length(m->'outlets'), (select count(*)::int from outlets x where x.status <> 'closed' and public.can_access_outlet(x.id)), 'đủ cơ sở: ' || u.ten);
    perform t.eq(jsonb_array_length(c->'products'), (select count(*)::int from products), 'đủ món: ' || u.ten);
    perform t.eq(jsonb_array_length(c->'ingredients'), (select count(*)::int from ingredients where status = 'active' or cup_of is not null), 'đủ nguyên liệu: ' || u.ten);
    perform t.eq((select sum(jsonb_array_length(x->'recipe_items'))::int from jsonb_array_elements(c->'recipes') x), (select count(*)::int from recipe_items i join recipes r on r.id = i.recipe_id where r.status = 'approved'), 'đủ dòng công thức: ' || u.ten);
  end loop;

  -- Bếp: không có phần của chi nhánh
  perform t.login(adm);
  for o in select id from outlets where model = 'KITCHEN' limit 1 loop
    h := public.fn_home(o.id, d, true);
    perform t.ok(not h ? 'sales' and not h ? 'pays' and h ? 'flow' and h->'err' = '{}'::jsonb, 'bếp chỉ lấy phần của bếp');
    perform t.eq(h ? 'cook', not coalesce((h->'flow'->>'on')::boolean, false), 'phần kiểu cũ chỉ lấy khi chưa bật Kế hoạch nấu-giao');
  end loop;

  -- Quyền: người ngoài và nhân viên cơ sở khác không lấy được Trang chủ của cơ sở này
  perform t.login((f->>'other')::uuid);
  begin set local role authenticated; perform public.fn_home(a, d, true); ok := false; exception when insufficient_privilege then ok := true; end;
  reset role;
  perform t.ok(ok, 'người ngoài bị từ chối');
  perform t.eq(jsonb_array_length(public.fn_attention_in(d, array[a])->'items'), 0, 'người ngoài không thấy việc của cơ sở này');
  perform t.logout();
  begin set local role authenticated; perform public.fn_home(a, d, true); ok := false; exception when insufficient_privilege then ok := true; end;
  reset role;
  perform t.ok(ok, 'chưa đăng nhập bị từ chối');
end $$;
rollback;
