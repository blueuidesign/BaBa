import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM } from '../lib/format';
import { Empty, Header, Icon, Loading, Nav, reasonDialog, useToast } from '../components/ui';
import { supabase } from '../lib/supabase';
import { fetchBoxes, type Box } from '../lib/settings';
import TransferBody from '../components/TransferBody';
import { MiniStep } from '../components/WeighParts';
import {
  cupCount, fetchTransfers, KIND_COLOR, qtyLabel, rpcTransfer, sizeText, stateLabel, totalGrams, unitLabel,
  waitingToResolve, type Transfer, type TransferEvent, type TransferLine
} from '../lib/transfers';

const errMsg = (e: unknown) => (e as Error).message || 'lỗi không rõ';
const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const CHIP: Record<string, string> = { 'Chờ nhận': 'info', 'Chờ chốt': 'warn', 'Đã nhận': 'ok', 'Đã hủy': 'danger' };

/** Số ngày bán được của đồ đã nấu sau ngày nấu (org_kitchen_settings, tạm 2). */
async function fetchSellDays(): Promise<number> {
  const { data } = await supabase.from('org_kitchen_settings').select('cooked_sell_days').limit(1);
  return Number((data || [])[0]?.cooked_sell_days ?? 2);
}

/** Mũi tên theo biên bản 08/12 mục 21: hướng theo giao đi hay nhận về, màu theo loại phiếu. */
function Arrow({ t }: { t: Transfer }) {
  return <span aria-hidden style={{ fontWeight: 700, fontSize: 17, marginRight: 6, color: KIND_COLOR[t.kind] }}>{t.direction === 'out' ? '→' : '←'}</span>;
}

/** Dòng mô tả của một phiếu trong danh sách (thiết kế BC07). */
function rowText(t: Transfer) {
  const n = sizeText(t.lines);
  const grams = cupCount(t.lines) ? 0 : totalGrams(t.lines);
  const reweighed = t.lines.filter((l) => l.reweighed != null && l.reweighed !== l.qty).length;
  if (t.kind !== 'deliver') {
    if (t.kind === 'return_other') return `Trả về${t.note ? `: ${t.note}` : ''} · ${n} · không phải vì hết hạn`;
    return `Trả về vì sắp hết hạn · ${n}${grams ? ` · ${g(grams)} g` : ''}`;
  }
  if (t.received_at) return `${n} · nhận ${timeHM(t.received_at)} ${ddmm(t.received_at.slice(0, 10))}${reweighed ? ` · ${reweighed} dòng đếm lại khác` : ''}`;
  return `${n} · gửi ${timeHM(t.created_at)} ${ddmm(t.business_date)}`;
}

/** Danh sách phiếu (thiết kế BC07): tên cơ sở bên kia đứng đầu, mã phiếu chữ nhỏ, lọc theo trạng thái. */
export function TransferList() {
  const { outlet } = useApp();
  // Chờ nhận đứng đầu và được chọn sẵn (Tùng 09/12 18:01)
  const [f, setF] = useState<'all' | 'recv' | 'resolve' | 'return'>('recv');
  const { data, loading } = useLoad((oid) => fetchTransfers(oid), []);
  if (!outlet) return null;
  const kitchen = outlet.model === 'KITCHEN';
  const list = data || [];
  const toReceive = list.filter((t) => t.state === 'sent');
  const toResolve = waitingToResolve(list);
  const returns = list.filter((t) => t.kind !== 'deliver');
  const shown = f === 'recv' ? toReceive : f === 'resolve' ? toResolve : f === 'return' ? returns : list;
  const chips: [typeof f, string, number | null][] = [['recv', 'Chờ nhận', toReceive.length], ['resolve', 'Chờ chốt', toResolve.length], ['return', 'Trả về', returns.length], ['all', 'Tất cả', null]];
  return (
    <div className="screen">
      <Header title="Giao hàng" sub={outlet.name} back={kitchen ? undefined : '/tai-khoan'}
        right={<Link to="/giao-hang/moi" className="btn secondary" style={{ minHeight: 34, padding: '0 12px', fontSize: 14, textDecoration: 'none' }}>{kitchen ? '+ Phiếu giao' : '+ Phiếu trả'}</Link>} />
      <main className={kitchen ? 'main' : 'main no-nav'}>
        {loading && !data ? <Loading /> : !list.length ? (
          <Empty icon="truck" title="Chưa có phiếu nào trong 30 ngày" text="Phiếu giao chuyển hàng từ kho này sang kho cơ sở khác. Nơi nhận xác nhận thì hàng mới vào kho bên đó.">
            <Link to="/giao-hang/moi" className="btn">{kitchen ? 'Lập phiếu giao' : 'Lập phiếu trả về bếp'}</Link>
          </Empty>
        ) : (
          <>
            <div className="chips">
              {chips.map(([k, label, n]) => (
                <button key={k} type="button" className={`chip ${f === k ? 'on' : ''}`} onClick={() => setF(k)}>{label}{n ? ` ${n}` : ''}</button>
              ))}
            </div>
            <section className="card tight">
              {shown.map((t) => {
                const st = stateLabel(t);
                return (
                  <Link key={t.id} to={`/giao-hang/${t.id}`} style={{ display: 'block', padding: '10px 0', borderBottom: '1px solid var(--border)', textDecoration: 'none', color: 'inherit' }}>
                    <div className="row between" style={{ gap: 8 }}>
                      <span className="strong"><Arrow t={t} />{t.direction === 'out' ? t.to_name : t.from_name}</span>
                      <span className={`badge ${CHIP[st]}`}>{st}</span>
                    </div>
                    <span className="small" style={{ display: 'block' }}>{rowText(t)}</span>
                    <span className="xs muted" style={{ display: 'block' }}>
                      {t.code}{t.kind !== 'deliver' && t.received_at ? ` · ${t.to_model === 'KITCHEN' ? 'bếp' : t.to_name} nhận ${timeHM(t.received_at)} ${ddmm(t.received_at.slice(0, 10))}` : ''}
                    </span>
                  </Link>
                );
              })}
              {!shown.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Không có phiếu nào ở mục này.</span>}
            </section>
            <span className="xs muted">Mũi tên xanh dương: giao đi. Đỏ: trả về vì sắp hết hạn. Xanh lá: trả về vì lý do khác.</span>
          </>
        )}
      </main>
      {kitchen && <Nav />}
    </div>
  );
}

const EVENT_TEXT = (e: TransferEvent, t: Transfer) =>
  e.kind === 'sent' ? (t.plan ? `lập phiếu từ kế hoạch ${planRange(t.plan)} và gửi cho ${t.to_name}` : `lập phiếu và gửi cho ${t.to_name}`)
  : e.kind === 'received' ? 'xác nhận nhận hàng'
  : e.kind === 'reweighed' ? `đếm lại ${e.line}: ${g(Number(e.qty))}`
  : e.kind === 'resolved' ? `chốt ${e.line}: lấy số ${e.chosen === 'receiver' ? 'nơi nhận đếm' : 'trên phiếu'} (${g(Number(e.qty))})`
  : e.kind === 'reminded' ? `nhắc ${t.to_name} nhận hàng`
  : 'hủy phiếu';
function planRange(p: NonNullable<Transfer['plan']>) {
  const d = (n: number) => { const x = new Date(`${p.date}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  return `${d(1).slice(8, 10)}–${ddmm(d(p.days))}`;
}

/** Đếm lại số ly (thiết kế PG10). */
function RecountSheet({ line, value, from, to, onSave, onKeep, onClose }: { line: TransferLine; value: string; from: string; to: string; onSave: (v: string) => void; onKeep: () => void; onClose: () => void }) {
  const [n, setN] = useState(value === '' ? line.qty : Number(value));
  const d = n - line.qty;
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label={`Đếm lại ${line.name}`}>
        <strong style={{ fontSize: 17 }}>Đếm lại: {line.name}</strong>
        <span className="small muted">{from} ghi {line.qty} ly {line.cup_state === 'frozen' ? 'cấp đông' : 'sẵn dùng'}{line.cooked_on ? `, làm ${ddmm(line.cooked_on)}` : ''}</span>
        <div className="row between" style={{ minHeight: 48 }}><span className="strong">Đếm được</span><MiniStep v={n} set={setN} /></div>
        {d !== 0 && <div className="alert warn small" style={{ display: 'grid', gap: 2 }}><b>{d < 0 ? 'Thiếu' : 'Thừa'} {Math.abs(d)} ly</b><span>Chủ chọn số của bạn thì kho {to} cộng {n} ly.</span></div>}
        <span className="xs muted">Số đếm lại gửi cho chủ. Chủ chọn lấy số của {from.toLowerCase()} hay số bạn đếm.</span>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn secondary lg" style={{ flex: 1, padding: '0 8px' }} onClick={onKeep}>Giữ số của {from.toLowerCase()}</button>
          <button type="button" className="btn lg" style={{ flex: 1, padding: '0 8px' }} onClick={() => (d ? onSave(String(n)) : onKeep())}>Lưu số đếm</button>
        </div>
      </div>
    </>
  );
}

/** Ô cân lại một dòng lúc nhận (thiết kế CN03): túi thì không trừ bì, hộp thì trừ khối lượng hộp. */
function ReweighSheet({ line, value, from, boxes, onSave, onKeep, onClose }: { line: TransferLine; value: string; from: string; boxes: Box[]; onSave: (v: string) => void; onKeep: () => void; onClose: () => void }) {
  const counted = line.unit === 'cai' || line.unit === 'm'; // vật tư đếm, không cân theo hộp
  const [box, setBox] = useState(false);
  const [gross, setGross] = useState(value);
  const [tare, setTare] = useState(() => { try { return localStorage.getItem('baba-box-tare') || ''; } catch { return ''; } });
  const [count, setCount] = useState('1');
  const num = (s: string) => Number(s.trim().replace(',', '.'));
  // Cân nhiều hộp cùng lúc (Tùng 10/12 08:56): trừ bì = khối lượng hộp × số hộp
  const k = /^\d+$/.test(count.trim()) && Number(count) >= 1 ? Number(count) : NaN;
  const net = gross.trim() === '' ? null : Math.round((num(gross) - (box ? num(tare || '0') * k : 0)) * 10) / 10;
  const ok = net != null && Number.isFinite(net) && net >= 0;
  const diff = ok ? net! - line.qty : 0;
  return (
    <>
      <div className="sheet-back" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label={`Cân lại ${line.name}`}>
        <strong style={{ fontSize: 17 }}>{counted ? 'Đếm' : 'Cân'} lại: {line.name}{line.label ? ` ${line.label}` : ''}</strong>
        <span className="small muted">{from} ghi {qtyLabel(line.qty, line.unit)}{line.cooked_on ? ` · làm ${ddmm(line.cooked_on)}` : ''}</span>
        {!counted && <><span className="strong small">Đựng trong</span>
        <div className="seg">
          <button type="button" className={!box ? 'on' : ''} onClick={() => setBox(false)}>Túi · không trừ bì</button>
          <button type="button" className={box ? 'on' : ''} onClick={() => setBox(true)}>Hộp · trừ hộp</button>
        </div></>}
        <label className="row between small" style={{ gap: 8 }}><span className="strong">{counted ? 'Đếm được' : 'Cân được'}</span>
          <span className="row" style={{ gap: 4 }}><input className="input sm num" inputMode="decimal" autoFocus style={{ width: 110, textAlign: 'right' }} value={gross} onChange={(e) => setGross(e.target.value)} /><span className="xs muted">{unitLabel(line.unit)}</span></span></label>
        {box && boxes.length > 0 && (
          <div className="chips wrap">{boxes.map((b) => <button key={b.id} type="button" className={`chip ${tare === String(b.tare_g) ? 'on' : ''}`} onClick={() => setTare(String(b.tare_g))}>{b.name} · {b.tare_g} g</button>)}</div>
        )}
        {box && <label className="row between small" style={{ gap: 8 }}><span>Khối lượng hộp</span>
          <span className="row" style={{ gap: 4 }}><input className="input sm num" inputMode="decimal" style={{ width: 110, textAlign: 'right' }} value={tare} onChange={(e) => setTare(e.target.value)} /><span className="xs muted">{unitLabel(line.unit)}</span></span></label>}
        {box && <label className="row between small" style={{ gap: 8 }}><span>Số hộp cân cùng lúc</span>
          <input className="input sm num" inputMode="numeric" aria-label="Số hộp" style={{ width: 110, textAlign: 'right' }} value={count} onChange={(e) => setCount(e.target.value.replace(/[^0-9]/g, ''))} /></label>}
        {ok && <div className="row between small"><span>Lệch so với {from.toLowerCase()}</span><strong className="num" style={diff ? { color: 'var(--warn)' } : undefined}>{diff > 0 ? '+' : ''}{g(diff)} {unitLabel(line.unit)}{line.qty ? ` · ${diff > 0 ? '+' : ''}${(Math.round((diff / line.qty) * 1000) / 10).toLocaleString('vi-VN')}%` : ''}</strong></div>}
        <span className="xs muted">Số {counted ? 'đếm' : 'cân'} lại sẽ gửi chủ. Chủ chọn lấy số nào làm chuẩn.</span>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={onKeep}>Giữ số của {from.toLowerCase()}</button>
          <button type="button" className="btn lg" style={{ flex: 1 }} disabled={!ok} onClick={() => { if (box) { try { localStorage.setItem('baba-box-tare', tare); } catch { /* máy không cho lưu */ } } onSave(String(Math.round(net! * 10) / 10)); }}>{counted ? 'Lưu số đếm' : 'Lưu số cân lại'}</button>
        </div>
      </div>
    </>
  );
}

/**
 * Chi tiết phiếu.
 * Nơi gửi (BC06): dòng hàng theo nhóm, "Đủ cho" theo kế hoạch, lịch sử, Hủy phiếu và Nhắc nhận hàng.
 * Nơi nhận (CN02, CN03; bếp nhận đồ trả về: BC10): kiểm từng dòng, cân lại dòng nào khác, xác nhận.
 * Chủ cơ sở khi có dòng cân lại khác (BC09): chọn số nào làm chuẩn cho từng dòng.
 */
export function TransferDetail() {
  const { id } = useParams();
  // Mở từ Lịch sử bản ghi thì quay lại đúng chỗ (giữ tab lọc)
  const fromHist = new URLSearchParams(useLocation().search).get('from') === 'lich-su';
  const { outlet, catalog } = useApp();
  const toast = useToast();
  const [weigh, setWeigh] = useState<Record<string, string>>({});
  const [dest, setDest] = useState<Record<string, 'ready' | 'frozen'>>({});
  const [openLine, setOpenLine] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<string, 'sender' | 'receiver'>>({});
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, loading, reload } = useLoad(async (oid) => {
    const [list, sellDays, boxes] = await Promise.all([fetchTransfers(oid, id), fetchSellDays(), fetchBoxes(oid).catch(() => [] as Box[])]);
    return { t: list[0] || null, sellDays, boxes };
  }, [id]);
  if (!outlet) return null;
  const t = data?.t || null;

  async function run(fn: Parameters<typeof rpcTransfer>[0], p: Record<string, unknown>, done: string) {
    setBusy(true); setErr(null);
    try { await rpcTransfer(fn, p); toast.show(done); reload(); return true; }
    catch (e) { setErr(`Chưa làm được: ${errMsg(e)}. Tải lại màn rồi thử lần nữa.`); return false; }
    finally { setBusy(false); }
  }
  async function receive() {
    if (!t) return;
    const checks: { line_id: string; qty: number }[] = [];
    for (const l of t.lines) {
      const raw = (weigh[l.id] || '').trim();
      if (raw === '') continue;
      const n = Number(raw.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) return setErr(`Chưa xác nhận: số của ${l.name} phải là số dương. Sửa lại ô đó.`);
      checks.push({ line_id: l.id, qty: n });
    }
    const diff = checks.filter((c) => c.qty !== t.lines.find((l) => l.id === c.line_id)!.qty).length;
    await run('fn_receive_transfer', { transfer_id: t.id, checks, ...(toKitchen ? { dests: t.lines.filter((l) => l.state === 'san').map((l) => ({ line_id: l.id, dest: dest[l.id] || 'frozen' })) } : {}) }, diff ? `Đã nhận. ${diff} dòng đếm lại khác, chờ chủ chốt.` : 'Đã nhận hàng vào kho.');
  }
  async function cancel() {
    if (!t) return;
    const why = await reasonDialog({ title: `Hủy phiếu ${t.code}?`, text: `Kho ${t.from_name} được cộng lại đủ số trên phiếu.`, ok: 'Hủy phiếu', cancel: 'Thôi', danger: true, reason: { label: 'Lý do hủy', required: true } });
    if (why) await run('fn_cancel_transfer', { transfer_id: t.id, note: why }, 'Đã hủy phiếu, kho nơi gửi đã cộng lại.');
  }
  async function resolveAll(lines: TransferLine[]) {
    const miss = lines.find((l) => !pick[l.id]);
    if (miss) return setErr(`Chưa chốt: chọn số làm chuẩn cho ${miss.name}.`);
    for (const l of lines) {
      const ok = await run('fn_resolve_transfer_line', { line_id: l.id, chosen: pick[l.id], note }, 'Đã chốt khối lượng.');
      if (!ok) return;
    }
  }

  const st = t ? stateLabel(t) : '';
  const receiving = !!t && t.state === 'sent' && t.direction === 'in';
  const toKitchen = !!t && t.kind !== 'deliver' && t.to_model === 'KITCHEN';
  const disputedLines = t ? t.lines.filter((l) => l.reweighed != null && !l.chosen) : [];
  const resolving = !!t && t.state === 'disputed' && t.can_resolve && disputedLines.length > 0;
  const shortOfPlan = t?.plan ? t.lines.filter((l) => (t.plan!.lines[l.ingredient_id] || 0) > l.qty) : [];
  const nChanged = receiving ? t!.lines.filter((l) => (weigh[l.id] || '') !== '' && Number(weigh[l.id]) !== l.qty).length : 0;

  const checks = Object.fromEntries(Object.entries(weigh).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v.replace(',', '.'))]));
  const nameOf = (x: string) => catalog?.ingredientById?.[x]?.name || '';

  // ===== Chốt số (BC09) =====
  if (t && resolving) {
    const rest = t.lines.length - disputedLines.length;
    return (
      <div className="screen">
        <Header title="Chốt số" sub={`${t.code} · ${t.to_name} nhận ${t.received_at ? `${timeHM(t.received_at)} ${ddmm(t.received_at.slice(0, 10))}` : ''}`} back="/giao-hang" />
        {toast.node}
        <main className="main no-nav with-bar">
          <div className="alert warn small" role="note"><Icon name="warn" size={18} sw={2} />
            <span><b>{t.to_name} đếm lại khác {disputedLines.length} dòng.</b> Kho {t.to_name} đang ghi theo số của {t.from_name} cho tới khi chủ chốt.</span></div>
          {disputedLines.map((l) => {
            const d = l.reweighed! - l.qty;
            return (
              <section key={l.id} className="card" style={{ display: 'grid', gap: 6 }}>
                <span className="strong">{l.name}{l.product_id ? (l.cup_state === 'frozen' ? ' · ly cấp đông' : ' · ly sẵn dùng') : l.label ? ` ${l.label}` : ''}</span>
                <div className="row between small"><span>{t.from_name} giao</span><span className="num">{qtyLabel(l.qty, l.unit)}</span></div>
                <div className="row between small"><span>{t.to_name} {l.unit === 'g' || l.unit === 'ml' ? 'cân' : 'đếm'}</span><span className="num">{qtyLabel(l.reweighed!, l.unit)}</span></div>
                <div className="row between small strong" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}><span>Lệch</span>
                  <span className="num" style={{ color: 'var(--danger)' }}>{d > 0 ? '+' : ''}{g(d)} {unitLabel(l.unit)}{l.product_id ? '' : ` · ${d > 0 ? '+' : ''}${(Math.round((d / l.qty) * 1000) / 10).toLocaleString('vi-VN')}%`}</span></div>
                <span className="strong small" style={{ marginTop: 6 }}>Lấy số nào làm chuẩn?</span>
                {([['receiver', `Lấy số ${t.to_name}: ${qtyLabel(l.reweighed!, l.unit)}`, `${g(Math.abs(d))} ${unitLabel(l.unit)} ${d < 0 ? 'thiếu' : 'thừa'} tính vào Hao hụt chênh lệch của ${t.from_name}`],
                   ['sender', `Giữ số ${t.from_name}: ${qtyLabel(l.qty, l.unit)}`, `Kho ${t.to_name} ghi ${qtyLabel(l.qty, l.unit)}. Nếu thiếu thật, phần thiếu sẽ hiện ở đối chiếu cuối ngày của ${t.to_name}`]] as const).map(([k, title, sub]) => (
                  <button key={k} type="button" onClick={() => { setPick({ ...pick, [l.id]: k }); setErr(null); }} className="card tight"
                    style={{ textAlign: 'left', border: `1.5px solid ${pick[l.id] === k ? 'var(--brand)' : 'var(--border)'}`, padding: '10px 12px', cursor: 'pointer', background: 'var(--bg-100)' }}>
                    <span className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
                      <span aria-hidden style={{ width: 18, height: 18, borderRadius: 9, border: `2px solid ${pick[l.id] === k ? 'var(--brand)' : 'var(--border)'}`, background: pick[l.id] === k ? 'radial-gradient(var(--brand) 45%, transparent 50%)' : 'none', flexShrink: 0, marginTop: 2 }} />
                      <span style={{ display: 'flex', flexDirection: 'column' }}><span className="strong small">{title}</span><span className="xs muted">{sub}</span></span>
                    </span>
                  </button>
                ))}
              </section>
            );
          })}
          <input className="input sm" placeholder="Ghi chú (không bắt buộc)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          {rest > 0 && <section className="card tight"><div className="list-row"><span className="grow" style={{ display: 'flex', flexDirection: 'column' }}><span>{rest} dòng còn lại</span><span className="xs muted">{t.to_name} nhận đúng số của {t.from_name}</span></span><span className="badge ok">Khớp</span></div></section>}
        </main>
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <button className="btn lg block" disabled={busy} onClick={() => resolveAll(disputedLines)}>Chốt</button>
        </div>
      </div>
    );
  }

  return (
    <div className="screen">
      <Header title={t ? (receiving ? (toKitchen ? 'Nhận hàng trả' : 'Nhận hàng') : `${t.kind === 'deliver' ? 'Phiếu giao' : 'Phiếu trả'} ${t.code}`) : 'Phiếu giao'}
        sub={t ? (receiving ? `${t.code} · ${t.from_name} gửi ${timeHM(t.created_at)} ${ddmm(t.business_date)}` : `${t.from_name} → ${t.to_name}`) : outlet.name}
        back={fromHist ? true : '/giao-hang'} right={t && !receiving ? <span className={`badge ${CHIP[st]}`}>{st === 'Chờ nhận' ? 'Đã gửi, chờ nhận' : st}</span> : undefined} />
      {toast.node}
      <main className={`main no-nav ${t && (receiving || (t.state === 'sent' && t.direction === 'out')) ? 'with-bar' : ''}`}>
        {loading && !data ? <Loading /> : !t ? (
          <Empty icon="truck" title="Không thấy phiếu này ở cơ sở đang chọn" text="Phiếu chỉ hiện ở nơi gửi và nơi nhận. Đổi sang đúng cơ sở rồi mở lại.">
            <Link to="/giao-hang" className="btn secondary">Về danh sách phiếu</Link>
          </Empty>
        ) : (
          <>
            {receiving && <span className="small muted">{toKitchen ? 'Đếm ly, cân lại từng túi. Khác thì bấm vào dòng đó.' : 'Đếm ly, đếm vật tư, xem từng túi. Đúng thì để nguyên. Khác thì bấm vào dòng đó.'}</span>}
            {t.note && !receiving && <span className="small muted">Ghi chú: "{t.note}"</span>}
            <TransferBody t={t} lines={t.lines} products={catalog?.allProducts || []} nameOf={nameOf} sellDays={data?.sellDays ?? 2}
              {...(receiving ? { onLine: (l) => setOpenLine(l.id), checks, ...(toKitchen ? { dest, onDest: (x, d) => setDest({ ...dest, [x]: d }) } : {}) } : {})} />
            {toKitchen && !receiving && t.received_at && t.lines.some((l) => l.dest) && (
              <span className="small muted">Bếp đã cất: {(['frozen', 'ready'] as const).filter((k) => t.lines.some((l) => l.dest === k)).map((k) => `${sizeText(t.lines.filter((l) => l.dest === k))} vào kho ${k === 'frozen' ? 'cấp đông' : 'sẵn dùng'}`).join(', ')}.</span>
            )}
            {t.plan && (
              <section className="card">
                <div className="strong" style={{ marginBottom: 4 }}>Đủ cho</div>
                <span className="small">Phần hạt, bột theo kế hoạch {planRange(t.plan)}: {t.plan.products.length} món, {t.plan.products.reduce((s, p) => s + p.cups, 0)} ly.</span>
                <span className="xs muted" style={{ display: 'block', marginTop: 4 }}>{t.plan.products.map((p) => `${p.name} ${p.cups}`).join(' · ')}</span>
                {shortOfPlan.length > 0 && <span className="xs" style={{ display: 'block', marginTop: 4, color: 'var(--warn)' }}>Giao thiếu so với kế hoạch: {shortOfPlan.map((l) => `${l.name} ${g(t.plan!.lines[l.ingredient_id] - l.qty)} ${unitLabel(l.unit)}`).join(', ')}</span>}
              </section>
            )}
            {!receiving && (
              <section className="card">
                <div className="strong" style={{ marginBottom: 6 }}>Lịch sử phiếu</div>
                {t.events.map((e, i) => (
                  <div key={i} className="row" style={{ gap: 8, alignItems: 'flex-start', padding: '3px 0' }}>
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--brand)', marginTop: 6, flexShrink: 0 }} />
                    <span className="small">{timeHM(e.at)} {ddmm(e.at.slice(0, 10))} · {e.by} {EVENT_TEXT(e, t)}{e.note && e.kind !== 'sent' ? ` · "${e.note}"` : ''}</span>
                  </div>
                ))}
                {(t.state === 'sent' || t.state === 'disputed') && (
                  <div className="row" style={{ gap: 8, alignItems: 'flex-start', padding: '3px 0' }}>
                    <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, border: '2px solid var(--warn)', marginTop: 5, flexShrink: 0 }} />
                    <span className="small muted">{t.state === 'sent' ? `Chờ ${t.to_name} xác nhận` : 'Chờ chủ cơ sở chốt số'}</span>
                  </div>
                )}
              </section>
            )}
            {err && !receiving && <div className="alert warn small" role="alert"><span>{err}</span></div>}
          </>
        )}
      </main>
      {t && receiving && (
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <div className="bar-row">
            <div className="bar-total"><span className="strong small">{nChanged ? `${nChanged} dòng đếm lại khác` : sizeText(t.lines)}</span><span className="label">{nChanged ? 'gửi chủ chốt số nào đúng' : 'đúng hết thì bấm nhận'}</span></div>
            <button className="btn lg" disabled={busy} onClick={receive}>Xác nhận đã nhận</button>
          </div>
        </div>
      )}
      {t && t.state === 'sent' && t.direction === 'out' && (
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}>
            {t.can_cancel && <button className="btn secondary lg" style={{ flex: 1 }} disabled={busy} onClick={cancel}>Hủy phiếu</button>}
            <button className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={() => run('fn_remind_transfer', { transfer_id: t.id }, `Đã nhắc ${t.to_name} nhận hàng.`)}>Nhắc nhận hàng</button>
          </div>
        </div>
      )}
      {t && receiving && openLine && (() => {
        const l = t.lines.find((x) => x.id === openLine)!;
        const from = t.from_model === 'KITCHEN' ? 'Bếp' : t.from_name;
        const act = { line: l, value: weigh[l.id] || '', from, onClose: () => setOpenLine(null), onKeep: () => { const w = { ...weigh }; delete w[l.id]; setWeigh(w); setOpenLine(null); }, onSave: (v: string) => { setWeigh({ ...weigh, [l.id]: v }); setOpenLine(null); setErr(null); } };
        return l.product_id ? <RecountSheet {...act} to={t.to_name} /> : <ReweighSheet {...act} boxes={data?.boxes || []} />;
      })()}
    </div>
  );
}

