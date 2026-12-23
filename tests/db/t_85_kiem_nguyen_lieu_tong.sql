-- 0181: hộp dùng chung cả chuỗi, trạng thái cân của từng hạt
begin;
do $$
declare
  f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; b uuid := (f->>'b')::uuid; st uuid := (f->>'staff')::uuid; ow uuid := (f->>'owner')::uuid;
  bx uuid;
begin
  -- Hộp riêng của cơ sở B vẫn hiện cho nhân viên cơ sở A lúc cân (Tùng 17/12 09:41 "Gò Dầu dùng hộp PVH")
  insert into org_boxes (org_id, name, tare_g, status, outlet_id) values ((f->>'org')::uuid, 'B1 · Hộp thử', 42, 'active', b) returning id into bx;
  perform t.login(st);
  perform t.ok(exists (select 1 from jsonb_array_elements(fn_weigh_boxes(a)) e where (e->>'id')::uuid = bx), 'hộp của cơ sở khác trong chuỗi vẫn chọn được');
  perform t.logout();
  perform t.login((f->>'other')::uuid);
  perform t.throws(format($q$select fn_weigh_boxes(%L)$q$, a), 'người ngoài không xem được hộp', 'quyền');
  perform t.logout();

  -- Phiếu giao theo ly: xem t_206_phieu_giao_theo_ly.sql

  -- Trạng thái cân theo Tùng 16/12, 17/12: đậu phộng chỉ gốc, điều có sẵn dùng = đã ngâm
  perform t.ok((select weigh_states is null from ingredients where code = 'dau_phong' and org_id = (f->>'org')::uuid limit 1), 'đậu phộng chỉ cân gốc');
  perform t.ok((select 'san' = any (weigh_states) and ready_label = 'đã ngâm' from ingredients where code = 'dieu' and org_id = (f->>'org')::uuid limit 1), 'hạt điều: sẵn dùng là đã ngâm');
end $$;
rollback;
