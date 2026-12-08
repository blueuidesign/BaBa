import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnToday } from '../lib/format';
import { Empty, Header, Loading, reasonDialog, useToast } from '../components/ui';
import { cookRatio, fetchCookBatches, parseWeight, ratioLabel, rpcCook, sellUntil, type CookBatch } from '../lib/cookBatch';
import { qtyLabel, unitLabel } from '../lib/transfers';

const errMsg = (e: unknown) => (e as Error).message || 'lỗi không rõ';

/** Mẻ nấu ở bếp (thiết kế BC04): chọn nguyên liệu, nhập cân trước và cân sau. Kho bếp trừ hàng gốc, cộng hàng đã nấu kèm ngày nấu. */
export default function CookBatches() {
  const { outlet } = useApp();
  const toast = useToast();
  const [pick, setPick] = useState('');
  const [raw, setRaw] = useState('');
  const [cooked, setCooked] = useState('');
  const [day, setDay] = useState(vnToday());
  const [note, setNote] = useState('');
  const [find, setFind] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId, setClientId] = useState(() => uuid());
  const { data, loading, reload } = useLoad((oid) => fetchCookBatches(oid), []);
  if (!outlet) return null;

  if (outlet.model !== 'KITCHEN')
    return (
      <div className="screen">
        <Header title="Mẻ nấu" sub={outlet.name} back="/tai-khoan" />
        <main className="main no-nav">
          <Empty icon="blender" title="Mẻ nấu chỉ ghi ở bếp chính" text={`${outlet.name} là chi nhánh. Đổi sang cơ sở bếp rồi mở lại màn này.`}>
            <Link to="/co-so" className="btn secondary">Đổi cơ sở</Link>
          </Empty>
        </main>
      </div>
    );

  const items = data?.items || [];
  const item = items.find((i) => i.ingredient_id === pick) || null;
  const q = find.trim().toLowerCase();
  const shown = items.filter((i) => !q || i.name.toLowerCase().includes(q));
  const rq = parseWeight(raw);
  const cq = parseWeight(cooked);

  async function save() {
    if (!item) return setErr('Chưa lưu: chưa chọn nguyên liệu. Bấm một dòng trong danh sách.');
    if (rq == null) return setErr('Chưa lưu: cần số cân trước khi nấu, là số dương.');
    if (cq == null) return setErr('Chưa lưu: cần số cân sau khi nấu, là số dương. Phải có số này mẻ mới xong.');
    setBusy(true); setErr(null);
    try {
      await rpcCook('fn_post_cook_batch', { outlet_id: outlet!.id, ingredient_id: item.ingredient_id, raw_qty: rq, cooked_qty: cq, cooked_on: day, note, client_id: clientId });
      toast.show(`Đã ghi mẻ ${item.name}. Kho bếp đã trừ hàng gốc và cộng hàng đã nấu.`);
      setPick(''); setRaw(''); setCooked(''); setNote(''); setClientId(uuid());
      reload();
    } catch (e) {
      setErr(`Chưa ghi được mẻ nấu: ${errMsg(e)}. Kiểm tra lại rồi bấm Lưu lần nữa.`);
    } finally { setBusy(false); }
  }
  async function reverse(b: CookBatch) {
    const why = await reasonDialog({ title: `Hoàn tác mẻ ${b.name} ngày ${ddmm(b.cooked_on)}?`, text: 'Kho bếp cộng lại hàng gốc và trừ lại hàng đã nấu của mẻ này. Mẻ vẫn nằm trong lịch sử.', ok: 'Hoàn tác', cancel: 'Thôi', danger: true, reason: { label: 'Lý do hoàn tác', required: true } });
    if (!why) return;
    try { await rpcCook('fn_reverse_cook_batch', { batch_id: b.id, reason: why }); toast.show('Đã hoàn tác mẻ nấu.'); reload(); }
    catch (e) { setErr(`Chưa hoàn tác được: ${errMsg(e)}. Tải lại màn rồi thử lần nữa.`); }
  }

  return (
    <div className="screen">
      <Header title="Mẻ nấu" sub={outlet.name} back="/tai-khoan" />
      {toast.node}
      <main className="main no-nav">
        {loading && !data ? <Loading /> : (
          <>
            {!item ? (
              <>
                <input className="input sm" placeholder="Tìm nguyên liệu để nấu" value={find} onChange={(e) => setFind(e.target.value)} />
                <section className="card tight">
                  <div className="h2" style={{ padding: '12px 0 2px' }}>Chọn nguyên liệu</div>
                  {shown.map((i) => (
                    <button key={i.ingredient_id} type="button" className="list-row" style={{ border: 0, background: 'none', width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={() => { setPick(i.ingredient_id); setErr(null); }}>
                      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                        <span className="strong">{i.name}</span>
                        <span className="xs muted">
                          Gốc còn <span style={i.raw_on_hand < 0 ? { color: 'var(--danger)' } : undefined}>{qtyLabel(Math.round(i.raw_on_hand), i.unit)}</span>
                          {i.cooked_id ? ` · đã nấu còn ${qtyLabel(Math.round(i.cooked_on_hand), i.unit)}` : ' · chưa nấu lần nào'}
                          {i.ratio != null ? ` · tỷ lệ thật ${ratioLabel(i.ratio)} (${i.batch_count} mẻ)` : ''}
                        </span>
                      </span>
                      <span className="small strong" style={{ color: 'var(--ink-brand)' }}>Nấu</span>
                    </button>
                  ))}
                  {!shown.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Không có nguyên liệu chính nào khớp. Xóa ô tìm để xem tất cả.</span>}
                </section>
              </>
            ) : (
              <section className="card" style={{ display: 'grid', gap: 10 }}>
                <div className="row between"><span className="strong">{item.name}</span><button type="button" className="btn quiet" onClick={() => setPick('')}>Đổi nguyên liệu</button></div>
                <span className="xs muted">Sổ kho bếp: gốc còn {qtyLabel(Math.round(item.raw_on_hand), item.unit)}{item.cooked_id ? `, đã nấu còn ${qtyLabel(Math.round(item.cooked_on_hand), item.unit)}` : ''}.</span>
                <div className="row" style={{ gap: 8 }}>
                  <label className="xs muted" style={{ flex: 1 }}>Cân trước khi nấu ({unitLabel(item.unit)})
                    <input className="input sm" inputMode="decimal" autoFocus placeholder="0" value={raw} onChange={(e) => { setRaw(e.target.value); setErr(null); }} /></label>
                  <label className="xs muted" style={{ flex: 1 }}>Cân sau khi nấu ({unitLabel(item.unit)})
                    <input className="input sm" inputMode="decimal" placeholder="0" value={cooked} onChange={(e) => { setCooked(e.target.value); setErr(null); }} /></label>
                </div>
                <label className="xs muted">Ngày nấu
                  <input type="date" className="input sm" max={vnToday()} min={vnToday(-6)} value={day} onChange={(e) => setDay(e.target.value)} /></label>
                <input className="input sm" placeholder="Ghi chú (không bắt buộc)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
                {rq != null && cq != null && (
                  <span className="small">Tỷ lệ mẻ này {ratioLabel(cookRatio(rq, cq))}. Bán được tới hết ngày {ddmm(sellUntil(day, data?.sell_days ?? 2))}.</span>
                )}
                {err && <span className="xs" style={{ color: 'var(--danger)', fontWeight: 700 }}>{err}</span>}
                <div className="row" style={{ gap: 8 }}>
                  <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={() => { setPick(''); setErr(null); }}>Thôi</button>
                  <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={save}>Lưu mẻ nấu</button>
                </div>
                <span className="xs muted">Lưu xong, kho bếp trừ {item.name} và cộng "{item.name} (đã nấu)". Lần đầu nấu, app tự thêm mặt hàng đã nấu vào kho.</span>
              </section>
            )}
            {!item && err && <div className="alert warn small" role="alert"><span>{err}</span></div>}
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Mẻ đã ghi trong 30 ngày</div>
              {(data?.batches || []).map((b) => (
                <div key={b.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', opacity: b.status === 'reversed' ? 0.55 : 1 }}>
                  <div className="row between"><span className="strong">{b.name} · {ddmm(b.cooked_on)}</span><span className="num strong">{qtyLabel(b.raw_qty, b.unit)} → {qtyLabel(b.cooked_qty, b.unit)}</span></div>
                  <span className="xs muted" style={{ display: 'block' }}>
                    {b.status === 'reversed' ? `Đã hoàn tác: "${b.reverse_reason}"` : `Tỷ lệ ${ratioLabel(b.ratio)}`} · {b.by} ghi {timeHM(b.at)}{b.note ? ` · "${b.note}"` : ''}
                  </span>
                  {b.can_reverse && <button type="button" className="btn quiet" style={{ paddingLeft: 0, color: 'var(--danger)' }} onClick={() => reverse(b)}>Hoàn tác</button>}
                </div>
              ))}
              {!(data?.batches || []).length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Chưa có mẻ nào. Chọn một nguyên liệu ở trên để ghi mẻ đầu tiên.</span>}
            </section>
            <Link to="/giao-hang/moi" className="btn secondary block" style={{ textDecoration: 'none' }}>Lập phiếu giao cho chi nhánh</Link>
          </>
        )}
      </main>
    </div>
  );
}
