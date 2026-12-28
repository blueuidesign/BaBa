import { Link } from 'react-router-dom';
import { useState } from 'react';
import { kitchenOf, useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, vnd, vnDay } from '../lib/format';
import { rpcFlow } from '../lib/flow';
import { Header, Loading, confirmDialog, useToast } from '../components/ui';
import GiftSetup from '../components/GiftSetup';
import { fetchOrgSettings, saveBox, setOrgSetting, settingLabel, type Box } from '../lib/settings';

const errMsg = (e: unknown) => (e as Error).message || 'lỗi không rõ';

/**
 * Thiết lập bếp và chi nhánh (thiết kế BK12): các số đã chốt nằm ở đây, không viết cứng trong code.
 * Bấm một dòng để sửa. Mỗi lần sửa ghi vào lịch sử thay đổi; bản ghi cũ giữ số lúc ghi.
 */
export default function Settings() {
  const { outlet, bump } = useApp();
  const toast = useToast();
  const [edit, setEdit] = useState<{ key: string; label: string; value: string; hint?: string; kind: 'num' | 'time' } | null>(null);
  const [box, setBox] = useState<{ id?: string; name: string; tare: string; outlet?: string | null; where?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: s, loading, reload } = useLoad((oid) => fetchOrgSettings(oid), []);
  if (!outlet) return null;

  async function save() {
    if (!edit) return;
    setBusy(true); setErr(null);
    try { await setOrgSetting(outlet!.id, edit.key, edit.value); toast.show(`Đã đổi ${edit.label.toLowerCase()}. Áp dụng từ bây giờ, bản ghi cũ giữ nguyên.`); setEdit(null); reload(); }
    catch (e) { setErr(`Chưa lưu: ${errMsg(e)}.`); }
    finally { setBusy(false); }
  }
  async function toggle(id: string, on: boolean, name: string) {
    try { await setOrgSetting(outlet!.id, `sells_cooked:${id}`, on ? 'true' : 'false'); toast.show(on ? `${name} dùng bếp: bán sẽ trừ đồ đã nấu.` : `${name} thôi dùng bếp: bán trừ hàng khô như trước.`); reload(); }
    catch (e) { toast.show(`Chưa đổi được: ${errMsg(e)}`); }
  }
  // 0136: loại cần ngâm (chỉ admin)
  async function soak(id: string, on: boolean, name: string) {
    try { await setOrgSetting(outlet!.id, `needs_soak:${id}`, on ? 'true' : 'false'); toast.show(on ? `${name} cần ngâm: Mẻ nấu lấy từ kho đã ngâm.` : `${name} không ngâm: Mẻ nấu lấy từ kho khô.`); reload(); }
    catch (e) { toast.show(`Chưa đổi được: ${errMsg(e)}`); }
  }
  // 0224: bật, tắt Kế hoạch nấu-giao kiểu mới theo từng bếp (chỉ admin)
  async function flowSet(id: string, on: boolean, name: string) {
    if (!(await confirmDialog({ title: on ? `Bật Kế hoạch nấu-giao mới ở ${name}?` : `Tắt ở ${name}?`, tone: 'info', ok: on ? 'Bật' : 'Tắt', text: on ? 'Bếp này và các chi nhánh nhận hàng từ bếp dùng màn mới. Phiếu giao không gửi được nhiều hơn kho, nên hãy kiểm kho bếp trước. Bật xong phải vào Thiết lập → Tự nấu hay nhận từ bếp để chọn loại cho từng chi nhánh, nếu không kế hoạch chưa có gì để tính.' : 'Quay lại màn cũ. Số trong kho giữ nguyên.' }))) return;
    try { await rpcFlow('fn_set_cook_flow', { kitchen_id: id, on }); toast.show(on ? `Đã bật ở ${name}. Tiếp theo: mở Tự nấu hay nhận từ bếp để chọn loại cho từng chi nhánh.` : `Đã tắt ở ${name}.`); bump(); reload(); }
    catch (e) { toast.show(`Chưa đổi được: ${errMsg(e)}`); }
  }
  // 0143: chuỗi chế biến từng loại: bước cuối (Nấu, Rang, Tách hạt), luộc trước (chỉ admin)
  async function prepSet(key: 'prep_final' | 'needs_boil', id: string, v: string, name: string) {
    try { await setOrgSetting(outlet!.id, `${key}:${id}`, v); toast.show(`Đã đổi chuỗi chế biến của ${name}.`); reload(); }
    catch (e) { toast.show(`Chưa đổi được: ${errMsg(e)}`); }
  }
  // 0151: nhóm Buffet của từng nguyên liệu (chỉ admin)
  async function buffetSet(id: string, v: string, name: string) {
    try { await setOrgSetting(outlet!.id, `buffet_tier:${id}`, v); toast.show(v ? `${name} vào Buffet, nhóm ${v === 'premium' ? 'cao cấp' : 'phổ thông'}.` : `${name} không còn trong Buffet.`); reload(); }
    catch (e) { toast.show(`Chưa đổi được: ${errMsg(e)}`); }
  }
  // 0189: chương trình trừ tiền theo card (chủ cơ sở, admin)
  async function cardToggle(on: boolean) {
    try { await setOrgSetting(outlet!.id, 'cash.card_off_enabled', on ? 'true' : 'false'); toast.show(on ? 'Đã bật: màn Giảm giá có ô Số card.' : 'Đã tắt: màn Giảm giá ẩn ô Số card.'); reload(); }
    catch (e) { toast.show(`Chưa đổi được: ${errMsg(e)}`); }
  }
  // 0117: chi nhánh thuộc bếp nào (chỉ admin)
  async function link(id: string, kitchen: string, name: string) {
    try { await setOrgSetting(outlet!.id, `kitchen_of:${id}`, kitchen); toast.show(kitchen ? `${name} nhận hàng từ ${kitchenName(kitchen)}.` : `${name} chưa gắn bếp nào.`); reload(); }
    catch (e) { toast.show(`Chưa đổi được: ${errMsg(e)}`); }
  }
  async function saveBoxNow(retire = false) {
    if (!box) return;
    setBusy(true); setErr(null);
    try { await saveBox(outlet!.id, { id: box.id, name: box.name, tare_g: box.tare, retire, box_outlet: box.outlet || null }); toast.show(retire ? `Đã bỏ ${box.name}.` : `Đã lưu ${box.name}.`); setBox(null); reload(); }
    catch (e) { setErr(`Chưa lưu: ${errMsg(e)}.`); }
    finally { setBusy(false); }
  }

  const row = (key: string, label: string, value: string, shown: string, sub?: string, kind: 'num' | 'time' = 'num', adminOnly = false) => {
    const can = !!s?.can_edit && (!adminOnly || !!s?.is_admin);
    return (
      <button key={key} type="button" disabled={!can} onClick={() => { setErr(null); setEdit({ key, label, value, hint: sub, kind }); }}
        className="row between" style={{ all: 'unset', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, width: '100%', minHeight: 44, padding: '6px 0', borderBottom: '1px solid var(--border)', cursor: can ? 'pointer' : 'default', boxSizing: 'border-box' }}>
        <span style={{ display: 'flex', flexDirection: 'column' }}><span className="small">{label}</span>{sub && <span className="xs muted">{sub}</span>}</span>
        <strong className="small num" style={{ whiteSpace: 'nowrap' }}>{shown}{can ? ' ›' : ''}</strong>
      </button>
    );
  };
  const branches = (s?.outlets || []).filter((o) => o.model !== 'KITCHEN');
  const kitchens = (s?.outlets || []).filter((o) => o.model === 'KITCHEN');
  const kitchenName = (id?: string | null) => kitchens.find((k) => k.id === id)?.name || 'Chưa gắn bếp';

  return (
    <div className="screen">
      <Header title="Bếp và chi nhánh" sub={s?.can_edit ? 'Thiết lập · admin và chủ cơ sở' : 'Thiết lập · chỉ xem'} back="/tai-khoan" />
      {toast.node}
      <main className="main no-nav">
        {loading && !s ? <Loading /> : !s ? null : (
          <>
            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 2px' }}>Chi nhánh nào dùng bếp</div>
              {branches.map((o) => (
                <div key={o.id} className="row between" style={{ minHeight: 48, borderBottom: '1px solid var(--border)' }}>
                  <span style={{ display: 'flex', flexDirection: 'column' }}><span className="small">{o.name}</span>
                    {s.is_admin && kitchens.length > 0 ? (
                      <select className="input sm" style={{ marginTop: 4, maxWidth: 200 }} aria-label={`Bếp cấp hàng cho ${o.name}`} value={o.kitchen_id || ''} onChange={(e) => link(o.id, e.target.value, o.name)}>
                        <option value="">Chưa gắn bếp</option>
                        {kitchens.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                      </select>
                    ) : <span className="xs muted">{o.sells_cooked ? kitchenName(o.kitchen_id) : 'Chưa dùng bếp, chạy như hiện nay'}</span>}</span>
                  <button type="button" role="switch" aria-checked={o.sells_cooked} aria-label={`${o.name} dùng bếp`} disabled={!s.is_admin}
                    onClick={() => toggle(o.id, !o.sells_cooked, o.name)}
                    style={{ width: 44, height: 26, borderRadius: 13, border: 0, padding: 3, background: o.sells_cooked ? 'var(--brand)' : 'var(--border)', cursor: s.is_admin ? 'pointer' : 'default', opacity: s.is_admin ? 1 : 0.6 }}>
                    <span style={{ display: 'block', width: 20, height: 20, borderRadius: 10, background: '#fff', transform: o.sells_cooked ? 'translateX(18px)' : 'none', transition: 'transform .15s' }} />
                  </button>
                </div>
              ))}
              {!s.is_admin && <span className="xs muted" style={{ display: 'block', padding: '6px 0' }}>Chỉ admin bật, tắt được, vì việc này đổi cách trừ kho lúc bán.</span>}
            </section>

            {s.kitchen.cook_start && kitchens.length > 0 && (
              <section className="card tight">
                <div className="strong" style={{ padding: '12px 0 2px' }}>Kế hoạch nấu-giao</div>
                {kitchens.map((k) => (
                  <div key={k.id} className="row between" style={{ minHeight: 48, borderBottom: '1px solid var(--border)' }}>
                    <span style={{ display: 'flex', flexDirection: 'column' }}><span className="small">{k.name}</span><span className="xs muted">{k.flow ? 'Đang dùng kế hoạch, chế biến, phiếu giao kiểu mới' : 'Đang dùng màn cũ'}</span></span>
                    <button type="button" role="switch" aria-checked={!!k.flow} aria-label={`${k.name} dùng Kế hoạch nấu-giao mới`} disabled={!s.is_admin} onClick={() => flowSet(k.id, !k.flow, k.name)}
                      style={{ width: 44, height: 26, borderRadius: 13, border: 0, padding: 3, flexShrink: 0, background: k.flow ? 'var(--brand)' : 'var(--border)', cursor: s.is_admin ? 'pointer' : 'default', opacity: s.is_admin ? 1 : 0.6 }}>
                      <span style={{ display: 'block', width: 20, height: 20, borderRadius: 10, background: '#fff', transform: k.flow ? 'translateX(18px)' : 'none', transition: 'transform .15s' }} />
                    </button>
                  </div>
                ))}
                {row('kitchen.low_days', 'Báo sắp hết khi còn', String(s.kitchen.low_days), `${s.kitchen.low_days} ngày bán`, 'Cacao, matcha, vật tư ở chi nhánh')}
                {row('kitchen.weigh_warn_pct', 'Cân lệch ước lượng thì hỏi lại', String(s.kitchen.weigh_warn_pct), `trên ${s.kitchen.weigh_warn_pct}%`)}
                {kitchens.some((k) => k.flow && k.id === kitchenOf(outlet)) && <Link to="/thiet-lap/nguon" className="row between small strong" style={{ minHeight: 44, color: 'var(--ink-brand)', textDecoration: 'none' }}>Tự nấu hay nhận từ bếp ›</Link>}
              </section>
            )}

            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 2px' }}>Giao hàng và hạn dùng</div>
              {row('kitchen.plan_days', 'Giao mấy ngày một lần', String(s.kitchen.plan_days), `${s.kitchen.plan_days} ngày`)}
              {row('kitchen.plan_cups_per_day', 'Số ly mỗi món mỗi ngày', String(s.kitchen.plan_cups_per_day), `${s.kitchen.plan_cups_per_day} ly`)}
              {row('kitchen.cooked_sell_days', 'Đồ đã nấu bán trong', String(s.kitchen.cooked_sell_days), `${s.kitchen.cooked_sell_days} ngày`, 'Tính sau ngày nấu: 2 là nấu hôm nay bán hết ngày kia')}
              {row('kitchen.low_cups', 'Mốc sắp hết ở màn Bán', String(s.kitchen.low_cups), `${s.kitchen.low_cups} ly`)}
              {s.kitchen.frozen_alert_days != null && row('kitchen.frozen_alert_days', 'Báo đồ cấp đông để quá', String(s.kitchen.frozen_alert_days), `${s.kitchen.frozen_alert_days} ngày`, 'Báo chủ bếp, hiện ở Cần xử lý')}
            </section>

            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 2px' }}>Đối chiếu</div>
              {s.kitchen.weigh_every_days != null && row('kitchen.weigh_every_days', 'Kiểm nguyên liệu tồn', String(s.kitchen.weigh_every_days), s.kitchen.weigh_every_days === 1 ? 'mỗi ngày' : `${s.kitchen.weigh_every_days} ngày một lần`, 'Ít nhất bấy nhiêu ngày kiểm một lần. Ngày không bắt buộc vẫn kiểm được')}
              {row('kitchen.diff_pct', 'Ngưỡng lệch', String(s.kitchen.diff_pct), `${s.kitchen.diff_pct}%`, 'Kiểm nguyên liệu tồn: trên lượng dùng từ lần kiểm trước. Nấu nước đường: trên lượng dùng từ lần nấu trước')}
              {row('kitchen.diff_min_g', 'Mức gam tối thiểu', String(s.kitchen.diff_min_g), `${s.kitchen.diff_min_g} g`, 'Lệch dưới mức này thì cho qua')}
              {/* Đếm nước đường còn dư khi nấu (0138, 0141, 0193; Tùng 10/12 10:38, 13:48): chai đầy 360 ml = 400 g, vỏ 19,9 g */}
              {row('kitchen.syrup_bottle_ml', 'Một chai nước đường', String(s.kitchen.syrup_bottle_ml ?? 360), `${(s.kitchen.syrup_bottle_ml ?? 360).toLocaleString('vi-VN')} ml`, 'Chai nguyên tính bằng số này')}
              {row('kitchen.syrup_bottle_tare_g', 'Vỏ chai nước đường', String(s.kitchen.syrup_bottle_tare_g ?? 19.9), `${(s.kitchen.syrup_bottle_tare_g ?? 19.9).toLocaleString('vi-VN')} g`, 'Chai dở cân lên trừ vỏ')}
              {row('kitchen.syrup_bottle_net_g', 'Nước đường trong chai đầy', String(s.kitchen.syrup_bottle_net_g ?? 400), `${(s.kitchen.syrup_bottle_net_g ?? 400).toLocaleString('vi-VN')} g`, 'Không tính vỏ; chai dở quy ra ml theo tỷ lệ này (Tùng 10/12 13:48)')}
            </section>

            {s.cash.card_off_vnd != null && (
              <section className="card tight">
                <div className="strong" style={{ padding: '12px 0 2px' }}>Chương trình card</div>
                <div className="row between" style={{ minHeight: 52, borderBottom: '1px solid var(--border)' }}>
                  <span style={{ display: 'flex', flexDirection: 'column' }}><span className="small">Trừ tiền khi khách đưa card</span><span className="xs muted">Tắt thì màn Giảm giá ẩn ô Số card</span></span>
                  <button type="button" role="switch" aria-checked={!!s.cash.card_off_enabled} aria-label="Trừ tiền khi khách đưa card" disabled={!s.can_edit}
                    className={`switch ${s.cash.card_off_enabled ? 'on' : ''}`} onClick={() => cardToggle(!s.cash.card_off_enabled)} />
                </div>
                {row('cash.card_off_vnd', 'Số tiền trừ mỗi card', String(s.cash.card_off_vnd), vnd(s.cash.card_off_vnd), 'Đơn đã ghi giữ số cũ')}
                <span className="xs muted" style={{ display: 'block', padding: '8px 0 10px' }}>Áp dụng cho mọi chi nhánh, mọi món kể cả Buffet. Dùng được cùng lúc với giảm giá khác.</span>
              </section>
            )}

            {s.cash.gift_from !== undefined && (
              <GiftSetup outletId={outlet.id} from={s.cash.gift_from} to={s.cash.gift_to ?? null} canEdit={s.can_edit} onSaved={(m) => { toast.show(m); reload(); }} />
            )}

            <Link to="/thiet-lap/thong-bao" className="card list-row" style={{ textDecoration: 'none', color: 'inherit' }}><span className="grow small">Thông báo: ai nhận gì, lúc nào</span><span className="small strong" style={{ color: 'var(--ink-brand)' }}>Xem ›</span></Link>
            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 2px' }}>Chấm công</div>
              {s.attendance.checkin_earliest && row('attendance.checkin_earliest', 'Chấm vào sớm nhất', s.attendance.checkin_earliest, s.attendance.checkin_earliest, 'Sớm hơn thì chờ chủ duyệt', 'time')}
              {s.attendance.photo_from && row('attendance.photo_from', 'Chụp ảnh cơ sở từ', s.attendance.photo_from, s.attendance.photo_from, 'Quầy, bảng hiệu, card', 'time')}
              {s.attendance.photo_until && row('attendance.photo_until', 'Chụp ảnh cơ sở trước', s.attendance.photo_until, s.attendance.photo_until, 'Trễ hơn thì báo chủ', 'time')}
              {row('attendance.checkin_deadline', 'Chấm vào trước', s.attendance.checkin_deadline, s.attendance.checkin_deadline, `Tính công từ ${s.attendance.work_start}`, 'time')}
              {s.attendance.late_cutoff && row('attendance.late_cutoff', 'Chấm vào sau giờ này không tính công', s.attendance.late_cutoff, s.attendance.late_cutoff, 'Chờ chủ duyệt ở Bảng công', 'time')}
              {s.attendance.late_penalty_vnd != null && row('attendance.late_penalty_vnd', 'Trừ tiền khi chấm vào muộn', String(s.attendance.late_penalty_vnd), vnd(s.attendance.late_penalty_vnd), `Chấm sau ${s.attendance.checkin_deadline}`)}
              {s.attendance.hourly_wage_vnd != null && row('attendance.hourly_wage_vnd', 'Lương một giờ', String(s.attendance.hourly_wage_vnd), vnd(s.attendance.hourly_wage_vnd), 'Bảng công tính lương = giờ công × số này − tiền trừ')}
              {row('attendance.work_start', 'Tính công từ', s.attendance.work_start, s.attendance.work_start, undefined, 'time')}
              {row('attendance.work_end', 'Bán đến', s.attendance.work_end, s.attendance.work_end, undefined, 'time')}
              {row('attendance.checkout_open', 'Mở chấm công cuối ngày từ', s.attendance.checkout_open || '10:00', s.attendance.checkout_open || '10:00', 'Chấm sớm thì công tính tới giờ chấm ra', 'time')}
              {row('attendance.day_end_open', 'Mở ghi cuối ngày từ', s.attendance.day_end_open || '10:40', s.attendance.day_end_open || '10:40', 'Ghi bù ngày trước không bị chặn giờ', 'time')}
              {row('attendance.day_end_target', 'Giờ ghi cuối ngày', s.attendance.day_end_target || '10:20', s.attendance.day_end_target || '10:20', 'Ghi sớm hơn giờ này thì hiện ở Cần xử lý', 'time')}
              {row('attendance.checkout_deadline', 'Chấm ra trước', s.attendance.checkout_deadline, s.attendance.checkout_deadline, `Sau giờ này vẫn tính công tới ${s.attendance.work_end}; về sớm thì tính tới giờ chấm ra`, 'time')}
              {row('attendance.checkout_last', 'Hạn chấm công cuối cùng', s.attendance.checkout_last, s.attendance.checkout_last, 'Sau giờ này không chấm ra được nữa; ngày đó chờ chủ duyệt', 'time')}
              {row('attendance.day_end_deadline', 'Ghi cuối ngày trước', s.attendance.day_end_deadline, s.attendance.day_end_deadline, undefined, 'time')}
              {row('attendance.owner_alert_time', 'Báo chủ nếu chưa ghi cuối ngày lúc', s.attendance.owner_alert_time, s.attendance.owner_alert_time, undefined, 'time')}
              {/* 0187 (Tùng 21/12 11:13, 11:18): số này là công tắc chụp ảnh khi chấm công cuối ngày; 0 = không chụp; chỉ admin sửa */}
              {row('attendance.photos_per_check', 'Ảnh khi chấm công cuối ngày', String(s.attendance.photos_per_check),
                s.attendance.photos_per_check ? `${s.attendance.photos_per_check} ảnh` : 'Không chụp',
                `${s.attendance.photos_per_check ? `Chụp quầy đã dọn sau khi chấm ra. Ảnh giữ ${s.attendance.photo_keep_days} ngày.` : 'Bấm Chấm ra là xong.'} 0 là không chụp. Chỉ admin sửa.`, 'num', true)}
            </section>

            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 2px' }}>Tiền mặt</div>
              {row('cash.keep_vnd', 'Tiền để lại trong két cho hôm sau', String(s.cash.keep_vnd), vnd(s.cash.keep_vnd), 'Dùng chung mọi cơ sở')}
              {row('cash.diff_ignore_vnd', 'Tiền mặt lệch không quá mức này thì bỏ qua', String(s.cash.diff_ignore_vnd ?? 1000), vnd(s.cash.diff_ignore_vnd ?? 1000), 'Vẫn cảnh báo, không bắt ghi lý do (Tùng 10/12)')}
            </section>

            {/* Hộp theo từng chi nhánh (0135, Tùng 10/12 08:56): ở bếp chính thấy và đặt hộp cho từng chi nhánh của bếp; ở chi nhánh chỉ thấy hộp của mình */}
            {(() => {
              const groups = (outlet.model === 'KITCHEN' ? branches.filter((b) => b.kitchen_id === outlet.id) : branches.filter((b) => b.id === outlet.id))
                .map((b) => ({ id: b.id as string | null, name: b.name, boxes: s.boxes.filter((x: Box) => x.outlet_id === b.id) }));
              const shared = s.boxes.filter((x: Box) => !x.outlet_id);
              if (shared.length) groups.push({ id: null, name: 'Hộp chung mọi chi nhánh', boxes: shared });
              return (
                <section className="card tight">
                  <div className="strong" style={{ padding: '12px 0 2px' }}>Danh sách hộp</div>
                  {!groups.length && <span className="small muted" style={{ display: 'block', padding: '8px 0' }}>{outlet.model === 'KITCHEN' ? 'Bếp này chưa cấp hàng cho chi nhánh nào. Gắn chi nhánh vào bếp ở mục Chi nhánh thuộc bếp nào.' : 'Chưa có hộp nào.'}</span>}
                  {groups.map((gr) => (
                    <div key={gr.id || 'chung'} style={{ paddingTop: 8 }}>
                      <div className="row between"><span className="small strong">{gr.name}</span>
                        {s.can_edit && <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer' }} onClick={() => { setErr(null); setBox({ name: '', tare: '', outlet: gr.id, where: gr.name }); }}>+ Thêm hộp</button>}</div>
                      {gr.boxes.map((b: Box) => (
                        <button key={b.id} type="button" disabled={!s.can_edit} onClick={() => { setErr(null); setBox({ id: b.id, name: b.name, tare: String(b.tare_g), outlet: gr.id, where: gr.name }); }}
                          style={{ all: 'unset', display: 'flex', justifyContent: 'space-between', width: '100%', minHeight: 40, alignItems: 'center', borderBottom: '1px solid var(--border)', cursor: s.can_edit ? 'pointer' : 'default', boxSizing: 'border-box' }}>
                          <span className="small">{b.name}</span><strong className="small num">{b.tare_g.toLocaleString('vi-VN')} g{s.can_edit ? ' ›' : ''}</strong>
                        </button>
                      ))}
                      {!gr.boxes.length && <span className="xs muted" style={{ display: 'block', padding: '6px 0' }}>Chưa có hộp. Nhân viên đang gõ khối lượng hộp bằng tay.</span>}
                    </div>
                  ))}
                  <span className="xs muted" style={{ display: 'block', padding: '6px 0' }}>Khối lượng hộp rỗng, không có nguyên liệu. Nhân viên mỗi chi nhánh chỉ thấy hộp của chi nhánh mình, chọn hộp lúc cân cuối ngày và lúc cân lại hàng nhận.</span>
                </section>
              );
            })()}

            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 2px' }}>Tỷ lệ sẵn dùng/gốc</div>
              {/* Tỷ lệ từng loại hạt (0122, Tùng 09/12 16:11): gam đã nấu ra từ 1 g gốc; Kế hoạch nấu-giao và Mẻ nấu dùng số này */}
              {(s.cook_items || []).map((c) => {
                const real = s.ratios.find((r) => r.name === c.name);
                const from = c.needs_soak ? 'đã ngâm' : 'khô';
                return row(`cook_ratio:${c.id}`, c.name, String(c.cook_ratio), `1 g gốc ra ${c.cook_ratio.toLocaleString('vi-VN')} g sẵn dùng`, real ? `Tỷ lệ thật ${real.batches} mẻ: 100 g ${from} ra ${Math.round(real.ratio * 100)} g` : 'Chưa có mẻ cân trước, cân sau', 'num', true);
              })}
              {/* 0174 (Tùng 14/12): hàng tươi không qua bếp (thanh long…) cũng có tỷ lệ: ruột dùng được từ 1 g trái */}
              {(s.fresh_items || []).map((c) => row(`cook_ratio:${c.id}`, c.name, String(c.cook_ratio), `1 g mua về ra ${c.cook_ratio.toLocaleString('vi-VN')} g dùng được`, 'Mua về dùng ngay, không qua bếp', 'num', true))}
              <span className="xs muted" style={{ display: 'block', padding: '6px 0' }}>Chỉ admin sửa tỷ lệ. Tỷ lệ là gam sẵn dùng ra từ 1 g gốc lúc mua (Tùng 14/12), bước ngâm để 1. Công thức món ghi gam sẵn dùng, nên giá vốn = gam × giá gốc ÷ tỷ lệ; đồ đã nấu trong kho cũng tính giá như vậy. Kế hoạch nấu-giao tính gốc cần lấy = cần ÷ tỷ lệ; Mẻ nấu điền sẵn theo tỷ lệ, số cân sau để trống cho bếp cân thật. Đổi tỷ lệ chỉ áp cho đơn mới, đơn đã bán giữ giá vốn đã lưu.</span>
            </section>

            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 2px' }}>Chuỗi chế biến từng loại</div>
              {/* 0136 (KH09) và 0143 (VB07, VB08; Tùng 10/12 13:57, 14:46): cần ngâm, luộc trước, bước cuối Nấu · Rang · Tách hạt; chỉ admin sửa */}
              {(s.cook_items || []).map((c) => {
                const fin = c.prep_final || 'nau';
                const verb = fin === 'rang' ? 'Rang' : fin === 'tach' ? 'Tách hạt' : 'Nấu';
                const chain = [c.needs_soak ? 'Gốc → Ngâm → Sơ chế' : c.needs_boil ? 'Gốc → Luộc → Sơ chế' : 'Gốc', `${verb} → Sẵn dùng`].join(' → ');
                return (
                  <div key={c.id} style={{ borderBottom: '1px solid var(--border)', padding: '6px 0' }}>
                    <span className="small strong" style={{ display: 'block' }}>{c.name}</span>
                    <span className="xs muted" style={{ display: 'block' }}>{chain}</span>
                    <div className="row between" style={{ minHeight: 40, gap: 8 }}>
                      <span className="small">Cần ngâm (bước 1)</span>
                      <button type="button" role="switch" aria-checked={!!c.needs_soak} aria-label={`${c.name} cần ngâm`} disabled={!s.is_admin}
                        className={`switch ${c.needs_soak ? 'on' : ''}`} onClick={() => soak(c.id, !c.needs_soak, c.name)} />
                    </div>
                    {!c.needs_soak && (
                      <div className="row between" style={{ minHeight: 40, gap: 8 }}>
                        <span className="small">Luộc trước (bước 2, ra Sơ chế)</span>
                        <button type="button" role="switch" aria-checked={!!c.needs_boil} aria-label={`${c.name} luộc trước`} disabled={!s.is_admin}
                          className={`switch ${c.needs_boil ? 'on' : ''}`} onClick={() => prepSet('needs_boil', c.id, c.needs_boil ? 'false' : 'true', c.name)} />
                      </div>
                    )}
                    <label className="row between small" style={{ minHeight: 40, gap: 8 }}>Bước cuối
                      <select className="input sm" style={{ width: 150 }} value={fin} disabled={!s.is_admin} onChange={(e) => prepSet('prep_final', c.id, e.target.value, c.name)}>
                        <option value="nau">Nấu (bước 2)</option><option value="rang">Rang (bước 3)</option><option value="tach">Tách hạt (bước 3)</option>
                      </select>
                    </label>
                    {c.needs_soak && row(`soak_ratio:${c.id}`, `Tỷ lệ ngâm ${c.name}`, String(c.soak_ratio ?? 1), `1 g khô ra ${(c.soak_ratio ?? 1).toLocaleString('vi-VN')} g`, 'Gam đã ngâm từ 1 g khô; tạm 1, Tùng báo số thật sau', 'num', true)}
                  </div>
                );
              })}
              <span className="xs muted" style={{ display: 'block', padding: '6px 0' }}>Màn Chế biến xếp việc theo chuỗi này: Ngâm ở bước 1; Nấu, Luộc ở bước 2; Rang, Tách hạt ở bước 3. Chỉ admin sửa.</span>
            </section>

            <section className="card tight">
              <div className="strong" style={{ padding: '12px 0 2px' }}>Nhóm Buffet</div>
              {/* 0151 (Tùng 11/12 09:09): nguyên liệu hiện trong bảng chọn Buffet và nhóm của nó; combo đếm số hạt theo nhóm */}
              {(s.buffet_items || []).map((b) => (
                <label key={b.id} className="row between small" style={{ minHeight: 40, gap: 8, borderBottom: '1px solid var(--border)' }}>{b.name}
                  <select className="input sm" style={{ width: 150 }} value={b.tier || ''} disabled={!s.is_admin} aria-label={`Nhóm Buffet của ${b.name}`}
                    onChange={(e) => buffetSet(b.id, e.target.value, b.name)}>
                    <option value="">Không dùng</option><option value="regular">Phổ thông</option><option value="premium">Cao cấp</option>
                  </select>
                </label>
              ))}
              <span className="xs muted" style={{ display: 'block', padding: '6px 0' }}>Nguyên liệu có nhóm mới hiện trong bảng chọn Buffet. Combo đếm số loại cao cấp và phổ thông theo nhóm này. Đơn đã ghi giữ nguyên. Chỉ admin sửa.</span>
            </section>

            {s.log.length > 0 && (
              <section className="card">
                <div className="strong" style={{ marginBottom: 4 }}>Lịch sử thay đổi</div>
                {s.log.map((l, i) => (
                  <span key={i} className="xs muted" style={{ display: 'block', padding: '2px 0' }}>
                    {timeHM(l.at)} {ddmm(vnDay(l.at))} · {l.by}: {settingLabel(l.key, s.outlets)} {l.old ?? '—'} → {l.new ?? 'bỏ'}
                  </span>
                ))}
              </section>
            )}
          </>
        )}
      </main>

      {edit && (
        <>
          <div className="sheet-back" onClick={() => setEdit(null)} />
          <div className="sheet" role="dialog" aria-label={edit.label}>
            <strong style={{ fontSize: 17 }}>{edit.label}</strong>
            {edit.hint && <span className="small muted">{edit.hint}</span>}
            <input className="input" autoFocus type={edit.kind === 'time' ? 'time' : 'text'} inputMode={edit.kind === 'time' ? undefined : 'decimal'} value={edit.value}
              onChange={(e) => { setErr(null); setEdit({ ...edit, value: e.target.value }); }} />
            <span className="xs muted">Áp dụng từ bây giờ. Những gì đã ghi trước đó giữ số cũ.</span>
            {err && <span className="err">{err}</span>}
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={() => setEdit(null)}>Thôi</button>
              <button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={save}>Lưu</button>
            </div>
          </div>
        </>
      )}
      {box && (
        <>
          <div className="sheet-back" onClick={() => setBox(null)} />
          <div className="sheet" role="dialog" aria-label="Hộp">
            <strong style={{ fontSize: 17 }}>{box.id ? 'Sửa hộp' : 'Thêm hộp'}</strong>
            {box.where && <span className="small muted">{box.where}</span>}
            <label className="small">Tên hộp<input className="input" autoFocus placeholder="Ví dụ: Hộp vuông lớn" maxLength={60} value={box.name} onChange={(e) => { setErr(null); setBox({ ...box, name: e.target.value }); }} /></label>
            <label className="small">Khối lượng hộp rỗng (g)<input className="input num" inputMode="decimal" placeholder="Ví dụ: 110" value={box.tare} onChange={(e) => { setErr(null); setBox({ ...box, tare: e.target.value }); }} /></label>
            {err && <span className="err">{err}</span>}
            <div className="row" style={{ gap: 8 }}>
              {box.id ? <button type="button" className="btn secondary lg" style={{ flex: 1 }} disabled={busy} onClick={() => saveBoxNow(true)}>Bỏ hộp này</button>
                : <button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={() => setBox(null)}>Thôi</button>}
              <button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={() => saveBoxNow(false)}>Lưu</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
