-- Báo cáo cuối ngày chỉ sinh một lần (0091): nhân viên không tự sửa, hoàn tác; chủ cho sửa trong 3 ngày; mỗi lần cho sửa dùng một lần;
-- ghi lại được cả ngày đã qua; bản cũ còn trong sổ; chủ cơ sở tự sửa như trước
begin;
do $$
declare f jsonb := t.fixture(); a uuid := (f->>'a')::uuid; r jsonb; r2 jsonb; y jsonb; g jsonb;
begin
  perform t.login((f->>'staff')::uuid);
  r := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_diff_reason', 'Không rõ', 'cash_counted_vnd', 431000));
  -- Đã gửi chủ: nhân viên không sửa, không hoàn tác, kể cả trong ngày
  perform t.throws(format($q$select fn_edit_day_end('%s', '{"client_id":"%s","lines":[]}')$q$, r->>'id', gen_random_uuid()), 'nhân viên không tự sửa báo cáo đã gửi', 'Cho sửa báo cáo');
  perform t.throws(format('select fn_reverse_day_end(%L)', r->>'id'), 'nhân viên không tự hoàn tác báo cáo đã gửi', 'Cho sửa báo cáo');
  perform t.throws(format($q$select fn_grant_day_end_edit('{"outlet_id":"%s","business_date":"%s"}')$q$, a, vn_today()), 'nhân viên không tự cho mình sửa', 'chủ cơ sở');

  -- Chủ cho sửa: một lần cho, một lần dùng
  perform t.login((f->>'owner')::uuid);
  g := fn_grant_day_end_edit(jsonb_build_object('outlet_id', a, 'business_date', vn_today(), 'reason', 'cân nhầm hộp', 'client_id', gen_random_uuid()));
  perform t.ok((g->>'id') is not null, 'chủ cho sửa');
  perform t.throws(format($q$select fn_grant_day_end_edit('{"outlet_id":"%s","business_date":"%s"}')$q$, a, vn_today()), 'đang cho sửa thì không cho thêm lần nữa', 'đã được cho sửa');
  perform t.login((f->>'staff')::uuid);
  r2 := fn_edit_day_end((r->>'id')::uuid, jsonb_build_object('client_id', gen_random_uuid(), 'lines', '[]'::jsonb, 'cash_diff_reason', 'Không rõ', 'cash_counted_vnd', 421000));
  perform t.eq((select status from day_ends where id = (r->>'id')::uuid), 'reversed', 'bản 1 còn trong sổ, trạng thái đã thay');
  perform t.eq((select cash_counted_vnd from day_ends where id = (r2->>'id')::uuid), 421000, 'bản 2 có số mới');
  perform t.eq((select count(*)::int from day_ends where outlet_id = a and business_date = vn_today()), 2, 'ngày này có 2 bản');
  perform t.eq((select used_day_end_id from day_end_edit_grants where id = (g->>'id')::uuid), (r->>'id')::uuid, 'lần cho sửa đã dùng, ghi rõ dùng cho bản nào');
  perform t.throws(format($q$select fn_edit_day_end('%s', '{"client_id":"%s","lines":[]}')$q$, r2->>'id', gen_random_uuid()), 'dùng rồi thì phải xin lại', 'Cho sửa báo cáo');

  -- Ngày hôm qua: chủ ghi, cho sửa; nhân viên hoàn tác rồi ghi lại được đúng ngày đó
  perform t.login((f->>'owner')::uuid);
  y := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 1, 'lines', '[]'::jsonb));
  perform fn_grant_day_end_edit(jsonb_build_object('outlet_id', a, 'business_date', vn_today() - 1));
  perform t.login((f->>'staff')::uuid);
  perform fn_reverse_day_end((y->>'id')::uuid);
  y := fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 1, 'lines', '[]'::jsonb));
  perform t.eq((select status from day_ends where id = (y->>'id')::uuid), 'active', 'nhân viên ghi lại được ngày hôm qua sau khi được cho sửa');
  perform t.throws(format($q$select fn_post_day_end('{"outlet_id":"%s","client_id":"%s","business_date":"%s","lines":[]}')$q$, a, gen_random_uuid(), vn_today() - 2), 'ngày khác vẫn không ghi được', 'chủ cơ sở');

  -- Quá 3 ngày thì không cho sửa được nữa; ngày chưa có báo cáo cũng không
  perform t.login((f->>'owner')::uuid);
  perform fn_post_day_end(jsonb_build_object('outlet_id', a, 'client_id', gen_random_uuid(), 'business_date', vn_today() - 4, 'lines', '[]'::jsonb));
  perform t.throws(format($q$select fn_grant_day_end_edit('{"outlet_id":"%s","business_date":"%s"}')$q$, a, vn_today() - 4), 'quá 3 ngày không cho sửa', '3 ngày');
  perform t.throws(format($q$select fn_grant_day_end_edit('{"outlet_id":"%s","business_date":"%s"}')$q$, a, vn_today() - 3), 'ngày chưa có báo cáo không cho sửa', 'chưa có báo cáo');
  -- Chủ cơ sở tự sửa như trước, không cần cho sửa
  perform fn_edit_day_end((r2->>'id')::uuid, jsonb_build_object('client_id', gen_random_uuid(), 'lines', '[]'::jsonb));
  perform t.eq((select count(*)::int from day_ends where outlet_id = a and business_date = vn_today()), 3, 'chủ tự sửa: thêm bản 3');

  perform t.login((f->>'other')::uuid);
  set local role authenticated;
  perform t.eq((select count(*)::int from day_end_edit_grants), 0, 'RLS: người ngoài không đọc được');
  reset role;
end $$;
rollback;
