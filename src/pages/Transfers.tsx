import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { fetchStock, useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnToday } from '../lib/format';
import { Empty, Header, Loading, reasonDialog, useToast } from '../components/ui';
import {
  buildLines, fetchTransfers, fetchTransferTargets, lineDiff, qtyLabel, rpcTransfer, STATE_LABEL, unitLabel, waitingToReceive, waitingToResolve,
  type Transfer, type TransferEvent
} from '../lib/transfers';

const BADGE: Record<string, string> = { sent: 'info', received: 'ok', disputed: 'warn', cancelled: 'danger' };
const GROUPS: [string, string][] = [['main', 'Nguyên liệu chính'], ['made', 'Tự nấu, tự pha'], ['additive', 'Bột, syrup, phụ liệu'], ['packaging', 'Bao bì, vật tư']];
const errMsg = (e: unknown) => (e as Error).message || 'lỗi không rõ';

/** Mũi tên theo thiết kế BC07: xanh dương sang phải là giao đi, xanh lá sang trái là nhận về. */
function Arrow({ dir }: { dir: 'in' | 'out' }) {
  return <span aria-hidden style={{ fontWeight: 700, fontSize: 18, width: 22, textAlign: 'center', color: dir === 'out' ? '#2B6CB0' : 'var(--brand)' }}>{dir === 'out' ? '→' : '←'}</span>;
}

/** Danh sách phiếu chuyển kho của cơ sở đang chọn (thiết kế BC07). */
export function TransferList() {
  const { outlet } = useApp();
  const { data, loading } = useLoad((oid) => fetchTransfers(oid), []);
  if (!outlet) return null;
  const list = data || [];
  const toReceive = waitingToReceive(list);
  const toResolve = waitingToResolve(list);
  const row = (t: Transfer) => (
    <Link key={t.id} to={`/giao-hang/${t.id}`} className="list-row">
      <Arrow dir={t.direction} />
      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
        <span className="strong">{t.direction === 'out' ? t.to_name : t.from_name}</span>
        <span className="xs muted">{t.code} · {ddmm(t.business_date)} {timeHM(t.created_at)} · {t.lines.length} dòng · {t.created_by}</span>
      </span>
      <span className={`badge ${BADGE[t.state]}`}>{STATE_LABEL[t.state]}</span>
    </Link>
  );
  return (
    <div className="screen">
      <Header title="Giao hàng" sub={outlet.name} back="/tai-khoan" />
      <main className="main no-nav">
        <Link to="/giao-hang/moi" className="btn block" style={{ textDecoration: 'none' }}>Lập phiếu giao</Link>
        {loading && !data ? <Loading /> : !list.length ? (
          <Empty icon="truck" title="Chưa có phiếu nào trong 30 ngày" text="Phiếu giao chuyển hàng từ kho này sang kho cơ sở khác. Nơi nhận xác nhận thì hàng mới vào kho bên đó." />
        ) : (
          <>
            {toReceive.length > 0 && <section className="card tight"><div className="h2" style={{ padding: '12px 0 2px' }}>Chờ nhận hàng</div>{toReceive.map(row)}</section>}
            {toResolve.length > 0 && <section className="card tight"><div className="h2" style={{ padding: '12px 0 2px' }}>Chờ chốt khối lượng</div>{toResolve.map(row)}</section>}
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Tất cả phiếu</div>
              {list.map(row)}
              <span className="xs muted" style={{ display: 'block', padding: '8px 0' }}>Mũi tên xanh dương là giao đi, xanh lá là nhận về.</span>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

/** Lập phiếu giao (thiết kế BC08): một phiếu chứa được mọi loại hàng trong kho. Gửi là kho nơi gửi trừ ngay. */
export function TransferNew() {
  const { outlet } = useApp();
  const nav = useNavigate();
  // Mở từ Kế hoạch giao thì điền sẵn nơi nhận, số lượng và ngày nấu; người lập vẫn sửa được trước khi gửi
  const pre = (useLocation().state || null) as { to?: string; qty?: Record<string, string>; cookedOn?: string } | null;
  const [to, setTo] = useState(pre?.to || '');
  const [qty, setQty] = useState<Record<string, string>>(pre?.qty || {});
  const [cooked, setCooked] = useState<Record<string, string>>(pre?.qty && pre.cookedOn ? Object.fromEntries(Object.keys(pre.qty).map((k) => [k, pre.cookedOn!])) : {});
  const [note, setNote] = useState('');
  const [find, setFind] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId] = useState(() => uuid());
  const { data, loading } = useLoad(async (oid) => {
    const [targets, stock] = await Promise.all([fetchTransferTargets(oid), fetchStock(oid)]);
    return { targets, stock: stock.filter((s) => s.enabled) };
  }, []);
  if (!outlet) return null;
  const targets = data?.targets || [];
  const dest = to || (targets.length === 1 ? targets[0].id : '');
  const q = find.trim().toLowerCase();
  const items = (data?.stock || []).filter((s) => !q || s.name.toLowerCase().includes(q));
  const picked = (data?.stock || []).filter((s) => (qty[s.ingredient_id] || '').trim() !== '');

  async function send() {
    if (!dest) return setErr('Chưa gửi: chưa chọn nơi nhận. Chọn một cơ sở ở đầu màn.');
    const built = buildLines(picked.map((s) => ({ ingredient_id: s.ingredient_id, qty: qty[s.ingredient_id], cooked_on: cooked[s.ingredient_id] })));
    if (built.error) return setErr(`Chưa gửi: ${built.error}`);
    setBusy(true); setErr(null);
    try {
      const r = await rpcTransfer('fn_send_transfer', { from_outlet: outlet!.id, to_outlet: dest, client_id: clientId, note, lines: built.lines });
      nav(`/giao-hang/${r.id}`, { replace: true });
    } catch (e) {
      setErr(`Chưa gửi được phiếu: ${errMsg(e)}. Kiểm tra lại rồi bấm Gửi lần nữa.`);
    } finally { setBusy(false); }
  }

  return (
    <div className="screen">
      <Header title="Lập phiếu giao" sub={`Từ ${outlet.name}`} back="/giao-hang" />
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !targets.length ? (
          <Empty icon="truck" title="Chưa có cơ sở nào để giao" text="Phiếu giao cần một cơ sở khác trong chuỗi làm nơi nhận. Admin tạo thêm cơ sở ở mục Cơ sở." />
        ) : (
          <>
            <section className="card" style={{ display: 'grid', gap: 8 }}>
              <span className="strong">Nơi nhận</span>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {targets.map((t) => <button key={t.id} type="button" className={`chip ${dest === t.id ? 'on' : ''}`} onClick={() => { setTo(t.id); setErr(null); }}>{t.name}</button>)}
              </div>
              <input className="input sm" placeholder="Ghi chú cho phiếu (không bắt buộc)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
            </section>
            {pre?.qty && <div className="alert warn small" role="note"><span>Số lượng điền sẵn từ Kế hoạch giao. Cân từng túi rồi sửa thành số cân thật trước khi gửi.</span></div>}
            <input className="input sm" placeholder="Tìm mặt hàng" value={find} onChange={(e) => setFind(e.target.value)} />
            {GROUPS.map(([g, label]) => {
              const rows = items.filter((s) => s.grp === g);
              if (!rows.length) return null;
              return (
                <section key={g} className="card tight">
                  <div className="h2" style={{ padding: '12px 0 2px' }}>{label}</div>
                  {rows.map((s) => {
                    const on = (qty[s.ingredient_id] || '').trim() !== '';
                    return (
                      <div key={s.ingredient_id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                        <div className="row" style={{ gap: 8 }}>
                          <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                            <span className={on ? 'strong' : undefined}>{s.name}</span>
                            <span className="xs muted" style={s.qty_on_hand < 0 ? { color: 'var(--danger)' } : undefined}>Sổ kho còn {qtyLabel(Math.round(s.qty_on_hand * 10) / 10, s.unit)}</span>
                          </span>
                          <input className="input sm" inputMode="decimal" aria-label={`Số lượng ${s.name}`} placeholder="0" style={{ width: 96, textAlign: 'right' }}
                            value={qty[s.ingredient_id] || ''} onChange={(e) => { setQty({ ...qty, [s.ingredient_id]: e.target.value }); setErr(null); }} />
                          <span className="small muted" style={{ width: 26 }}>{unitLabel(s.unit)}</span>
                        </div>
                        {on && s.grp !== 'packaging' && (
                          <label className="xs muted row" style={{ gap: 8, marginTop: 6 }}>Ngày nấu (đồ đã nấu mới cần)
                            <input type="date" className="input sm" style={{ width: 160, minHeight: 36 }} max={vnToday()} value={cooked[s.ingredient_id] || ''} onChange={(e) => setCooked({ ...cooked, [s.ingredient_id]: e.target.value })} />
                          </label>
                        )}
                      </div>
                    );
                  })}
                </section>
              );
            })}
            {err && <div className="alert warn small" role="alert"><span>{err}</span></div>}
            <button type="button" className="btn lg block" disabled={busy || !picked.length} onClick={send}>{picked.length ? `Gửi phiếu · ${picked.length} dòng` : 'Nhập số lượng để gửi'}</button>
            <span className="xs muted">Gửi xong thì kho {outlet.name} trừ ngay. Hàng vào kho nơi nhận khi bên đó bấm xác nhận. Lập nhầm thì hủy phiếu được khi bên kia chưa nhận.</span>
          </>
        )}
      </main>
    </div>
  );
}

const EVENT_TEXT = (e: TransferEvent) =>
  e.kind === 'sent' ? 'lập và gửi phiếu'
  : e.kind === 'received' ? 'xác nhận nhận hàng'
  : e.kind === 'reweighed' ? `cân lại ${e.line}: ${Number(e.qty).toLocaleString('vi-VN')}`
  : e.kind === 'resolved' ? `chốt ${e.line}: lấy số ${e.chosen === 'receiver' ? 'nơi nhận cân' : 'trên phiếu'} (${Number(e.qty).toLocaleString('vi-VN')})`
  : 'hủy phiếu';

/** Chi tiết phiếu: nơi nhận xác nhận hoặc cân lại (CN02, CN03), chủ chốt khối lượng (BC09), hủy phiếu chưa nhận, lịch sử. */
export function TransferDetail() {
  const { id } = useParams();
  const { outlet } = useApp();
  const toast = useToast();
  const [weigh, setWeigh] = useState<Record<string, string>>({});
  const [openLine, setOpenLine] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, loading, reload } = useLoad(async (oid) => (await fetchTransfers(oid, id))[0] || null, [id]);
  if (!outlet) return null;
  const t = data;

  async function run(fn: Parameters<typeof rpcTransfer>[0], p: Record<string, unknown>, done: string) {
    setBusy(true); setErr(null);
    try { await rpcTransfer(fn, p); toast.show(done); reload(); }
    catch (e) { setErr(`Chưa làm được: ${errMsg(e)}. Tải lại màn rồi thử lần nữa.`); }
    finally { setBusy(false); }
  }
  async function receive() {
    if (!t) return;
    const checks: { line_id: string; qty: number }[] = [];
    for (const l of t.lines) {
      const raw = (weigh[l.id] || '').trim();
      if (raw === '') continue;
      const n = Number(raw.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) return setErr(`Chưa xác nhận: số cân lại của ${l.name} phải là số dương. Sửa lại hoặc xóa ô đó.`);
      checks.push({ line_id: l.id, qty: n });
    }
    const diff = checks.filter((c) => c.qty !== t.lines.find((l) => l.id === c.line_id)!.qty).length;
    await run('fn_receive_transfer', { transfer_id: t.id, checks }, diff ? `Đã nhận. ${diff} dòng cân lại khác, chờ chủ chốt.` : 'Đã nhận hàng vào kho.');
  }
  async function cancel() {
    if (!t) return;
    const why = await reasonDialog({ title: `Hủy phiếu ${t.code}?`, text: `Kho ${t.from_name} được cộng lại đủ số trên phiếu.`, ok: 'Hủy phiếu', cancel: 'Thôi', danger: true, reason: { label: 'Lý do hủy', required: true } });
    if (why) await run('fn_cancel_transfer', { transfer_id: t.id, note: why }, 'Đã hủy phiếu, kho nơi gửi đã cộng lại.');
  }

  const receiving = !!t && t.state === 'sent' && t.direction === 'in';
  return (
    <div className="screen">
      <Header title={t ? t.code : 'Phiếu giao'} sub={t ? `${t.from_name} → ${t.to_name}` : outlet.name} back="/giao-hang" />
      {toast.node}
      <main className="main no-nav">
        {loading && !data ? <Loading /> : !t ? (
          <Empty icon="truck" title="Không thấy phiếu này ở cơ sở đang chọn" text="Phiếu chỉ hiện ở nơi gửi và nơi nhận. Đổi sang đúng cơ sở rồi mở lại.">
            <Link to="/giao-hang" className="btn secondary">Về danh sách phiếu</Link>
          </Empty>
        ) : (
          <>
            <section className="card" style={{ display: 'grid', gap: 4 }}>
              <div className="row between"><span className="strong">{t.direction === 'out' ? `Giao cho ${t.to_name}` : `Nhận từ ${t.from_name}`}</span><span className={`badge ${BADGE[t.state]}`}>{STATE_LABEL[t.state]}</span></div>
              <span className="xs muted">{t.created_by} lập {timeHM(t.created_at)} ngày {ddmm(t.business_date)}{t.note ? ` · "${t.note}"` : ''}</span>
              {receiving && <span className="small">Kiểm từng dòng. Đúng thì để nguyên. Muốn cân lại thì bấm vào dòng và nhập số cân được.</span>}
              {t.state === 'sent' && t.direction === 'out' && <span className="small muted">Kho {t.from_name} đã trừ. Hàng đang giao, chờ {t.to_name} xác nhận.</span>}
            </section>
            <section className="card tight">
              {t.lines.map((l) => {
                const d = lineDiff(l);
                const waiting = l.reweighed != null && !l.chosen;
                return (
                  <div key={l.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                    <button type="button" disabled={!receiving} onClick={() => setOpenLine(openLine === l.id ? null : l.id)} style={{ all: 'unset', display: 'block', width: '100%', cursor: receiving ? 'pointer' : 'default' }}>
                      <div className="row between">
                        <span className="strong">{l.name}</span>
                        <span className="num strong">{qtyLabel(l.chosen ? l.final_qty : l.qty, l.unit)}</span>
                      </div>
                      <span className="xs muted" style={{ display: 'block' }}>
                        {l.cooked_on ? `Nấu ${ddmm(l.cooked_on)}` : 'Không ghi ngày nấu'}
                        {l.reweighed != null && <> · nơi nhận cân <b style={{ color: 'var(--danger)' }}>{qtyLabel(l.reweighed, l.unit)}</b> ({d > 0 ? '+' : ''}{d.toLocaleString('vi-VN')})</>}
                        {l.chosen && <> · chủ lấy số {l.chosen === 'receiver' ? 'nơi nhận cân' : 'trên phiếu'}</>}
                        {receiving && (weigh[l.id] || '').trim() !== '' && <> · sẽ ghi cân lại {weigh[l.id]}</>}
                      </span>
                    </button>
                    {receiving && openLine === l.id && (
                      <div className="row" style={{ gap: 8, marginTop: 8 }}>
                        <input className="input sm" inputMode="decimal" autoFocus placeholder={`Số cân lại (${unitLabel(l.unit)})`} value={weigh[l.id] || ''} onChange={(e) => { setWeigh({ ...weigh, [l.id]: e.target.value }); setErr(null); }} style={{ flex: 1 }} />
                        <button type="button" className="btn secondary" style={{ minHeight: 44 }} onClick={() => { const w = { ...weigh }; delete w[l.id]; setWeigh(w); setOpenLine(null); }}>Để nguyên</button>
                      </div>
                    )}
                    {waiting && t.can_resolve && (
                      <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                        <span className="xs muted">Chọn số nào là chuẩn. Lấy số nơi nhận thì phần lệch tính cho {t.from_name}; giữ số phiếu thì phần lệch nằm ở kho {t.to_name}.</span>
                        <div className="row" style={{ gap: 8 }}>
                          <button type="button" className="btn secondary" style={{ flex: 1 }} disabled={busy} onClick={() => run('fn_resolve_transfer_line', { line_id: l.id, chosen: 'sender' }, 'Đã chốt: giữ số trên phiếu.')}>Số phiếu {qtyLabel(l.qty, l.unit)}</button>
                          <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => run('fn_resolve_transfer_line', { line_id: l.id, chosen: 'receiver' }, 'Đã chốt: lấy số nơi nhận cân.')}>Số cân {qtyLabel(l.reweighed!, l.unit)}</button>
                        </div>
                      </div>
                    )}
                    {waiting && !t.can_resolve && <span className="xs" style={{ display: 'block', marginTop: 4, color: 'var(--warn)' }}>Chờ chủ cơ sở chốt số nào là chuẩn. Trong lúc chờ, kho ghi theo số trên phiếu.</span>}
                  </div>
                );
              })}
            </section>
            {err && <div className="alert warn small" role="alert"><span>{err}</span></div>}
            {receiving && <button type="button" className="btn lg block" disabled={busy} onClick={receive}>Xác nhận đã nhận {t.lines.length} dòng</button>}
            {t.state === 'sent' && t.can_cancel && <button type="button" className="btn danger block" disabled={busy} onClick={cancel}>Hủy phiếu</button>}
            <section className="card">
              <div className="strong" style={{ marginBottom: 6 }}>Lịch sử</div>
              {t.events.map((e, i) => <span key={i} className="xs muted" style={{ display: 'block', padding: '2px 0' }}>{timeHM(e.at)} {ddmm(e.at.slice(0, 10))} · {e.by} {EVENT_TEXT(e)}{e.note ? ` · "${e.note}"` : ''}</span>)}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
