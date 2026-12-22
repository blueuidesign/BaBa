import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { fetchStock, useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnToday } from '../lib/format';
import { Empty, Header, Icon, Loading, Nav, reasonDialog, useToast } from '../components/ui';
import { supabase } from '../lib/supabase';
import { fetchBoxes, type Box } from '../lib/settings';
import {
  buildLines, fetchTransfers, fetchTransferTargets, groupLines, KIND_COLOR, lineDiff, qtyLabel, rpcTransfer, stateLabel, totalGrams, unitLabel,
  waitingToResolve, type Transfer, type TransferEvent, type TransferLine
} from '../lib/transfers';

const errMsg = (e: unknown) => (e as Error).message || 'lỗi không rõ';
const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const CHIP: Record<string, string> = { 'Chờ nhận': 'info', 'Chờ chốt': 'warn', 'Đã nhận': 'ok', 'Đã cấp đông': 'ok', 'Đã hủy': 'danger' };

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
  const n = `${t.lines.length} dòng`;
  const grams = totalGrams(t.lines);
  const reweighed = t.lines.filter((l) => l.reweighed != null && l.reweighed !== l.qty).length;
  if (t.kind !== 'deliver') {
    if (t.kind === 'return_other') return `Trả về${t.note ? `: ${t.note}` : ''} · ${n} · không phải vì hết hạn`;
    return `Trả về vì hết hạn · ${n}${grams ? ` · ${g(grams)} g` : ''}`;
  }
  if (t.received_at) return `${n} · nhận ${timeHM(t.received_at)} ${ddmm(t.received_at.slice(0, 10))}${reweighed ? ` · ${reweighed} dòng cân lại khác` : ''}`;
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
        right={<Link to="/giao-hang/moi" className="btn secondary" style={{ minHeight: 34, padding: '0 12px', fontSize: 14, textDecoration: 'none' }}>+ Phiếu giao</Link>} />
      <main className={kitchen ? 'main' : 'main no-nav'}>
        {loading && !data ? <Loading /> : !list.length ? (
          <Empty icon="truck" title="Chưa có phiếu nào trong 30 ngày" text="Phiếu giao chuyển hàng từ kho này sang kho cơ sở khác. Nơi nhận xác nhận thì hàng mới vào kho bên đó.">
            <Link to="/giao-hang/moi" className="btn">Lập phiếu giao</Link>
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
            <span className="xs muted">Mũi tên xanh dương: giao đi. Đỏ: trả về vì hết hạn. Xanh lá: trả về vì lý do khác.</span>
          </>
        )}
      </main>
      {kitchen && <Nav />}
    </div>
  );
}

/**
 * Tab của phiếu lập tay (thiết kế BC08). Tùng 09/12 18:07, 18:1x: "Nguyên liệu tươi" là các hạt đã nấu (cả bí đỏ, bắp);
 * thêm tab Cấp đông, lấy từ kho cấp đông của bếp (0128). Chi nhánh nhận thì coi như đồ đã nấu, hạn bán = ngày nhận (0129, Tùng 18:34).
 */
type Tab = 'cooked' | 'soaked' | 'frozen' | 'cups' | 'raw' | 'additive' | 'packaging';
// 0181 (PG01, PG02, Tùng 17/12 09:41): thêm Đã ngâm (chi nhánh tự nấu tiếp) và Theo ly (phần bếp đã đong đủ cho từng ly)
const TABS: [Tab, string][] = [['raw', 'Gốc'], ['soaked', 'Sơ chế'], ['cooked', 'Sẵn dùng'], ['frozen', 'Cấp đông'], ['cups', 'Theo ly'], ['additive', 'Bột, syrup'], ['packaging', 'Vật tư']];
const CUP_LINES: [string, string][] = [['xanh', 'Mầm Xanh'], ['sang', 'Mầm Sáng'], ['lanh', 'Mầm Lành'], ['tre', 'Mầm Trẻ']];

/** Lập phiếu giao tay (thiết kế BC08): một phiếu chứa được mọi loại hàng. Gửi là kho nơi gửi trừ ngay. */
export function TransferNew() {
  const { outlet, catalog } = useApp();
  const nav = useNavigate();
  const [cups, setCups] = useState<Record<string, { fresh: number; frozen: number }>>({});
  const pre = (useLocation().state || null) as { to?: string; qty?: Record<string, string>; cookedOn?: string } | null;
  const [to, setTo] = useState(pre?.to || '');
  const [qty, setQty] = useState<Record<string, string>>(pre?.qty || {});
  const [cooked, setCooked] = useState<Record<string, string>>(pre?.qty && pre.cookedOn ? Object.fromEntries(Object.keys(pre.qty).map((k) => [k, pre.cookedOn!])) : {});
  const [tab, setTab] = useState<Tab | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId] = useState(() => uuid());
  const { data, loading } = useLoad(async (oid) => {
    const [targets, stock, links] = await Promise.all([fetchTransferTargets(oid), fetchStock(oid), supabase.from('ingredients').select('id,cooked_of,frozen_of,soaked_of')]);
    const kind: Record<string, 'cooked' | 'frozen' | 'soaked'> = {};
    for (const r of (links.data || []) as { id: string; cooked_of: string | null; frozen_of: string | null; soaked_of: string | null }[]) {
      if (r.frozen_of) kind[r.id] = 'frozen'; else if (r.cooked_of) kind[r.id] = 'cooked'; else if (r.soaked_of) kind[r.id] = 'soaked';
    }
    return { targets, kind, stock: stock.filter((s) => s.enabled && (kind[s.ingredient_id] !== 'frozen' || s.qty_on_hand > 0)) };
  }, []);
  if (!outlet) return null;
  const targets = data?.targets || [];
  const dest = to || (targets.length === 1 ? targets[0].id : '');
  const tabOf = (s: { ingredient_id: string; grp: string }): Tab =>
    data?.kind[s.ingredient_id] === 'cooked' ? 'cooked' : data?.kind[s.ingredient_id] === 'frozen' ? 'frozen' : data?.kind[s.ingredient_id] === 'soaked' ? 'soaked' : s.grp === 'packaging' ? 'packaging' : s.grp === 'main' ? 'raw' : 'additive';
  const stock = data?.stock || [];
  const cur: Tab = tab || (stock.some((s) => tabOf(s) === 'cooked') ? 'cooked' : 'raw');
  const rows = stock.filter((s) => tabOf(s) === cur);
  const picked = stock.filter((s) => (qty[s.ingredient_id] || '').trim() !== '');
  const destName = targets.find((t) => t.id === dest)?.name;
  const cupProducts = (catalog?.allProducts || []).filter((p) => p.status !== 'retired' && !p.is_custom && p.recipe.length > 0);
  const nCups = Object.values(cups).reduce((a, c) => a + c.fresh + c.frozen, 0);
  const ingName = (id: string) => (catalog?.ingredientById?.[id]?.name || '').toLowerCase();

  async function send() {
    if (!dest) return setErr('Chưa gửi: chưa chọn nơi nhận. Chọn ở ô "Giao cho".');
    const miss = picked.find((s) => tabOf(s) === 'cooked' && !cooked[s.ingredient_id]);
    if (miss) return setErr(`Chưa gửi: ${miss.name} là đồ đã nấu nên cần ngày nấu, để chi nhánh biết bán tới ngày nào.`);
    const hasRows = picked.length > 0;
    const built = !hasRows && nCups ? { lines: [] as { ingredient_id: string; qty: number; cooked_on: string | null }[], error: null } : buildLines(picked.map((s) => ({ ingredient_id: s.ingredient_id, qty: qty[s.ingredient_id], cooked_on: tabOf(s) === 'cooked' ? cooked[s.ingredient_id] : undefined })));
    if (built.error) return setErr(`Chưa gửi: ${built.error}`);
    setBusy(true); setErr(null);
    try {
      // Phần theo ly: máy chủ tách ra từng nguyên liệu theo công thức; ly tươi là đồ đã nấu hôm nay, ly cấp đông vào đồ cấp đông
      let lines = built.lines;
      let n2 = note;
      if (nCups) {
        const cl = await supabase.rpc('fn_transfer_cup_lines', { p: { from_outlet: outlet!.id, cups: Object.entries(cups).filter(([, c]) => c.fresh + c.frozen > 0).map(([product_id, c]) => ({ product_id, ...c })) } });
        if (cl.error) throw cl.error;
        const extra = ((cl.data || []) as { ingredient_id: string; qty: number; frozen: boolean }[]).map((l) => ({ ingredient_id: l.ingredient_id, qty: Number(l.qty), cooked_on: l.frozen ? null : vnToday() }));
        for (const e of extra) {
          const same = lines.find((l) => l.ingredient_id === e.ingredient_id && l.cooked_on === e.cooked_on);
          if (same) same.qty += e.qty; else lines = [...lines, e];
        }
        const label = Object.entries(cups).filter(([, c]) => c.fresh + c.frozen > 0).map(([pid, c]) => `${cupProducts.find((p) => p.id === pid)?.short_name || ''} ${[c.fresh ? `${c.fresh} sẵn dùng` : '', c.frozen ? `${c.frozen} cấp đông` : ''].filter(Boolean).join(' + ')}`).join(', ');
        n2 = [note.trim(), `Theo ly: ${label}`].filter(Boolean).join(' · ').slice(0, 200);
      }
      const r = await rpcTransfer('fn_send_transfer', { from_outlet: outlet!.id, to_outlet: dest, client_id: clientId, note: n2, lines });
      nav(`/giao-hang/${r.id}`, { replace: true });
    } catch (e) {
      setErr(`Chưa gửi được phiếu: ${errMsg(e)}. Kiểm tra lại rồi bấm Gửi lần nữa.`);
    } finally { setBusy(false); }
  }

  return (
    <div className="screen">
      <Header title="Phiếu giao mới" sub={outlet.name} back="/giao-hang" />
      <main className="main no-nav with-bar">
        {loading && !data ? <Loading /> : !targets.length ? (
          <Empty icon="truck" title="Chưa có cơ sở nào để giao" text="Phiếu giao cần một cơ sở khác trong chuỗi làm nơi nhận. Admin tạo thêm cơ sở ở mục Cơ sở." />
        ) : (
          <>
            <section className="card" style={{ display: 'grid', gap: 8 }}>
              <label className="row between" style={{ gap: 8 }}>
                <span className="strong">Giao cho</span>
                <select className="input sm" style={{ maxWidth: 200 }} value={dest} onChange={(e) => { setTo(e.target.value); setErr(null); }}>
                  <option value="">Chọn nơi nhận</option>
                  {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
              <input className="input sm" placeholder="Ghi chú cho phiếu (không bắt buộc)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
            </section>
            {pre?.qty && <div className="alert warn small" role="note"><span>Số lượng điền sẵn. Cân từng túi rồi sửa thành số cân thật trước khi gửi.</span></div>}
            <div className="chips">
              {TABS.filter(([k]) => (k !== 'frozen' || outlet.model === 'KITCHEN' || stock.some((s) => tabOf(s) === 'frozen')) && (k !== 'soaked' || stock.some((s) => tabOf(s) === 'soaked')) && (k !== 'cups' || outlet.model === 'KITCHEN')).map(([k, label]) => {
                const n = k === 'cups' ? nCups : stock.filter((s) => tabOf(s) === k && (qty[s.ingredient_id] || '').trim() !== '').length;
                return <button key={k} type="button" className={`chip ${cur === k ? 'on' : ''}`} onClick={() => setTab(k)}>{label}{n ? ` · ${n}${k === 'cups' ? ' ly' : ''}` : ''}</button>;
              })}
            </div>
            {cur === 'cups' ? (
              <>
                <span className="xs muted">Phần bếp đã đong đủ cho từng ly. Chỉ ghi món, số ly, sẵn dùng hay cấp đông. Gửi xong kho bếp trừ từng nguyên liệu theo công thức; chi nhánh nhận thì kho cộng đúng các số đó. Ly sẵn dùng tính là làm hôm nay.</span>
                {CUP_LINES.map(([id, name]) => { const ps = cupProducts.filter((p) => p.line === id); if (!ps.length) return null; return (
                  <section key={id} className="card tight">
                    <div className="h2" style={{ padding: '12px 0 2px' }}>{name}</div>
                    {ps.map((p) => { const c = cups[p.id] || { fresh: 0, frozen: 0 }; return (
                      <div key={p.id} className="row" style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                        <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                          <span className="strong small">{p.short_name}</span>
                          <span className="xs muted">1 ly = {p.recipe.map((r) => `${r.qty} g ${ingName(r.ingredient_id)}`).join(' · ')}</span>
                        </span>
                        <label className="xs muted" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>Sẵn dùng
                          <input className="input sm num" inputMode="numeric" style={{ width: 56, textAlign: 'center' }} value={c.fresh || ''} placeholder="0" onChange={(e) => { setCups({ ...cups, [p.id]: { ...c, fresh: Number(e.target.value.replace(/\D/g, '')) || 0 } }); setErr(null); }} /></label>
                        <label className="xs muted" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>Cấp đông
                          <input className="input sm num" inputMode="numeric" style={{ width: 56, textAlign: 'center' }} value={c.frozen || ''} placeholder="0" onChange={(e) => { setCups({ ...cups, [p.id]: { ...c, frozen: Number(e.target.value.replace(/\D/g, '')) || 0 } }); setErr(null); }} /></label>
                      </div>
                    ); })}
                  </section>
                ); })}
              </>
            ) : (<>
            <section className="card tight">
              {rows.map((s) => {
                const on = (qty[s.ingredient_id] || '').trim() !== '';
                return (
                  <div key={s.ingredient_id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                    <div className="row" style={{ gap: 8 }}>
                      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                        <span className={on ? 'strong' : undefined}>{s.name.replace(' (đã nấu)', '')}</span>
                        <span className="xs muted" style={s.qty_on_hand < 0 ? { color: 'var(--danger)' } : undefined}>{outlet.model === 'KITCHEN' ? 'Bếp' : 'Kho'} còn {g(s.qty_on_hand)}{s.unit === 'cai' ? '' : ` ${unitLabel(s.unit)}`}</span>
                      </span>
                      <input className="input sm num" inputMode="decimal" aria-label={`Số lượng ${s.name}`} placeholder="Nhập số" style={{ width: 104, textAlign: 'right' }}
                        value={qty[s.ingredient_id] || ''} onChange={(e) => { setQty({ ...qty, [s.ingredient_id]: e.target.value }); setErr(null); }} />
                      <span className="small muted" style={{ width: 26 }}>{unitLabel(s.unit)}</span>
                    </div>
                    {on && cur === 'cooked' && (
                      <label className="xs muted row" style={{ gap: 8, marginTop: 6 }}>Ngày nấu
                        <input type="date" className="input sm" style={{ width: 160, minHeight: 36 }} max={vnToday()} value={cooked[s.ingredient_id] || ''} onChange={(e) => { setCooked({ ...cooked, [s.ingredient_id]: e.target.value }); setErr(null); }} />
                      </label>
                    )}
                  </div>
                );
              })}
              {!rows.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>{cur === 'cooked' ? 'Kho chưa có hàng sẵn dùng. Hàng có sau khi ghi xong ở Chế biến.' : cur === 'frozen' ? 'Kho cấp đông đang trống. Đồ cấp đông có khi bếp nhận hàng chi nhánh trả về vì hết hạn.' : 'Không có mặt hàng nào ở nhóm này.'}</span>}
            </section>
            <span className="small muted">{cur === 'frozen' ? 'Lấy từ kho cấp đông của bếp. Chi nhánh nhận thì vào đồ đã nấu như thường, hạn bán là ngày nhận; hết hạn thì tự trả về bếp lúc ghi cuối ngày.' : cur === 'packaging' ? 'Vật tư giao số lượng lớn. Chi nhánh xác nhận khi nhận, rồi kiểm kho vào cuối tháng.' : cur === 'cooked' ? 'Tab Sẵn dùng để giao bù ngoài kế hoạch. Giao theo kế hoạch thì lập ở màn Chia hàng.' : cur === 'soaked' ? 'Hạt đã ngâm, chưa nấu, chưa rang: chi nhánh tự nấu tiếp. Ghi số gam cân được lúc giao.' : 'Gửi xong thì kho nơi gửi trừ ngay. Hàng vào kho nơi nhận khi bên đó bấm xác nhận.'}</span>
            </>)}
          </>
        )}
      </main>
      {targets.length > 0 && (
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <div className="bar-row">
            <div className="bar-total"><span className="strong small">{picked.length} dòng{nCups ? ` + ${nCups} ly` : ''}</span>{destName && <span className="label">Giao cho {destName}</span>}</div>
            <button className="btn lg" disabled={busy || (!picked.length && !nCups)} onClick={send}>{outlet.model === 'KITCHEN' ? 'Gửi cho chi nhánh' : 'Gửi phiếu'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

const EVENT_TEXT = (e: TransferEvent, t: Transfer) =>
  e.kind === 'sent' ? (t.plan ? `lập phiếu từ kế hoạch ${planRange(t.plan)} và gửi cho ${t.to_name}` : `lập phiếu và gửi cho ${t.to_name}`)
  : e.kind === 'received' ? 'xác nhận nhận hàng'
  : e.kind === 'reweighed' ? `cân lại ${e.line}: ${g(Number(e.qty))}`
  : e.kind === 'resolved' ? `chốt ${e.line}: lấy số ${e.chosen === 'receiver' ? 'nơi nhận cân' : 'trên phiếu'} (${g(Number(e.qty))})`
  : e.kind === 'reminded' ? `nhắc ${t.to_name} nhận hàng`
  : 'hủy phiếu';
function planRange(p: NonNullable<Transfer['plan']>) {
  const d = (n: number) => { const x = new Date(`${p.date}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  return `${d(1).slice(8, 10)}–${ddmm(d(p.days))}`;
}

/** Ô cân lại một dòng lúc nhận (thiết kế CN03): túi thì không trừ bì, hộp thì trừ khối lượng hộp. */
function ReweighSheet({ line, value, from, boxes, onSave, onKeep, onClose }: { line: TransferLine; value: string; from: string; boxes: Box[]; onSave: (v: string) => void; onKeep: () => void; onClose: () => void }) {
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
        <strong style={{ fontSize: 17 }}>Cân lại: {line.name}{line.cooked ? ' đã nấu' : ''}</strong>
        <span className="small muted">{from} ghi {qtyLabel(line.qty, line.unit)}{line.cooked_on ? ` · nấu ${ddmm(line.cooked_on)}` : ''}</span>
        <span className="strong small">Đựng trong</span>
        <div className="seg">
          <button type="button" className={!box ? 'on' : ''} onClick={() => setBox(false)}>Túi · không trừ bì</button>
          <button type="button" className={box ? 'on' : ''} onClick={() => setBox(true)}>Hộp · trừ hộp</button>
        </div>
        <label className="row between small" style={{ gap: 8 }}><span className="strong">Cân được</span>
          <span className="row" style={{ gap: 4 }}><input className="input sm num" inputMode="decimal" autoFocus style={{ width: 110, textAlign: 'right' }} value={gross} onChange={(e) => setGross(e.target.value)} /><span className="xs muted">{unitLabel(line.unit)}</span></span></label>
        {box && boxes.length > 0 && (
          <div className="chips wrap">{boxes.map((b) => <button key={b.id} type="button" className={`chip ${tare === String(b.tare_g) ? 'on' : ''}`} onClick={() => setTare(String(b.tare_g))}>{b.name} · {b.tare_g} g</button>)}</div>
        )}
        {box && <label className="row between small" style={{ gap: 8 }}><span>Khối lượng hộp</span>
          <span className="row" style={{ gap: 4 }}><input className="input sm num" inputMode="decimal" style={{ width: 110, textAlign: 'right' }} value={tare} onChange={(e) => setTare(e.target.value)} /><span className="xs muted">{unitLabel(line.unit)}</span></span></label>}
        {box && <label className="row between small" style={{ gap: 8 }}><span>Số hộp cân cùng lúc</span>
          <input className="input sm num" inputMode="numeric" aria-label="Số hộp" style={{ width: 110, textAlign: 'right' }} value={count} onChange={(e) => setCount(e.target.value.replace(/[^0-9]/g, ''))} /></label>}
        {ok && <div className="row between small"><span>Lệch so với {from.toLowerCase()}</span><strong className="num" style={diff ? { color: 'var(--warn)' } : undefined}>{diff > 0 ? '+' : ''}{g(diff)} {unitLabel(line.unit)}{line.qty ? ` · ${diff > 0 ? '+' : ''}${(Math.round((diff / line.qty) * 1000) / 10).toLocaleString('vi-VN')}%` : ''}</strong></div>}
        <span className="xs muted">Số cân lại sẽ gửi chủ. Chủ chọn lấy số nào làm chuẩn.</span>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={onKeep}>Giữ số của {from.toLowerCase()}</button>
          <button type="button" className="btn lg" style={{ flex: 1 }} disabled={!ok} onClick={() => { if (box) { try { localStorage.setItem('baba-box-tare', tare); } catch { /* máy không cho lưu */ } } onSave(String(Math.round(net! * 10) / 10)); }}>Lưu số cân lại</button>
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
  const { outlet } = useApp();
  const toast = useToast();
  const [weigh, setWeigh] = useState<Record<string, string>>({});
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
      if (!Number.isFinite(n) || n < 0) return setErr(`Chưa xác nhận: số cân của ${l.name} phải là số dương. Sửa lại ô đó.`);
      checks.push({ line_id: l.id, qty: n });
    }
    const diff = checks.filter((c) => c.qty !== t.lines.find((l) => l.id === c.line_id)!.qty).length;
    await run('fn_receive_transfer', { transfer_id: t.id, checks }, diff ? `Đã nhận. ${diff} dòng cân lại khác, chờ chủ chốt.` : frozen ? 'Đã nhận, hàng đã vào Đồ cấp đông.' : 'Đã nhận hàng vào kho.');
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
  const frozen = !!t && t.kind === 'return_expired' && t.to_model === 'KITCHEN';
  const disputedLines = t ? t.lines.filter((l) => l.reweighed != null && !l.chosen) : [];
  const resolving = !!t && t.state === 'disputed' && t.can_resolve && disputedLines.length > 0;
  const groups = t ? groupLines(t.lines, data?.sellDays ?? 2) : [];
  const shortOfPlan = t?.plan ? t.lines.filter((l) => (t.plan!.lines[l.ingredient_id] || 0) > l.qty) : [];
  const nChanged = receiving ? t!.lines.filter((l) => (weigh[l.id] || '') !== '' && Number(weigh[l.id]) !== l.qty).length : 0;

  // Bếp nhận đồ trả về (BC10): mỗi dòng có sẵn ô số cân, điền sẵn số chi nhánh cân, bếp sửa nếu cân ra khác
  const frozenRow = (l: TransferLine) => (
    <div key={l.id} className="row" style={{ gap: 8, padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
        <span>{l.name} đã nấu</span>
        <span className="xs muted">{l.cooked_on ? `Nấu ${ddmm(l.cooked_on)} · ` : ''}{t!.from_name} cân {qtyLabel(l.qty, l.unit)}</span>
      </span>
      {weigh[l.id] && Number(weigh[l.id]) !== l.qty && <span className="badge warn">{Number(weigh[l.id]) > l.qty ? '+' : ''}{g(Number(weigh[l.id]) - l.qty)} g</span>}
      <input className="input sm num" inputMode="decimal" aria-label={`Bếp cân ${l.name}`} style={{ width: 92, textAlign: 'right' }} value={weigh[l.id] ?? String(l.qty)}
        onChange={(e) => { setErr(null); setWeigh({ ...weigh, [l.id]: e.target.value }); }} />
      <span className="xs muted">{unitLabel(l.unit)}</span>
    </div>
  );
  const lineRow = (l: TransferLine) => {
    if (receiving && frozen) return frozenRow(l);
    const typed = weigh[l.id];
    const shownQty = receiving && typed ? Number(typed) : l.chosen ? l.final_qty : l.qty;
    const d = receiving && typed ? Number(typed) - l.qty : lineDiff(l);
    const changed = receiving ? !!typed && Number(typed) !== l.qty : l.reweighed != null && l.reweighed !== l.qty;
    return (
      <button key={l.id} type="button" disabled={!receiving} onClick={() => setOpenLine(l.id)} className="list-row"
        style={{ all: 'unset', display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '10px 0', borderBottom: '1px solid var(--border)', cursor: receiving ? 'pointer' : 'default', boxSizing: 'border-box' }}>
        <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
          <span>{l.name}</span>
          <span className="xs muted">
            {l.unit === 'ml' ? 'Bình có vạch' : l.grp === 'packaging' ? 'Số lượng' : l.grp === 'additive' ? 'Hũ' : 'Túi'}
            {changed && ` · bên gửi ghi ${qtyLabel(l.qty, l.unit)}`}
            {l.chosen && ` · chủ lấy số ${l.chosen === 'receiver' ? 'nơi nhận cân' : 'bên gửi'}`}
            {!receiving && l.reweighed != null && !l.chosen && ' · chờ chủ chốt'}
          </span>
        </span>
        {changed && <span className="badge warn">{d > 0 ? '+' : ''}{g(d)} {unitLabel(l.unit)}</span>}
        <strong className="num" style={changed ? { color: 'var(--warn)' } : undefined}>{qtyLabel(Math.round((changed && !receiving && !l.chosen ? l.reweighed! : shownQty) * 10) / 10, l.unit)}</strong>
        {receiving && <Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} />}
      </button>
    );
  };

  // ===== Chốt khối lượng (BC09) =====
  if (t && resolving) {
    const rest = t.lines.length - disputedLines.length;
    return (
      <div className="screen">
        <Header title="Chốt khối lượng" sub={`${t.code} · ${t.to_name} nhận ${t.received_at ? `${timeHM(t.received_at)} ${ddmm(t.received_at.slice(0, 10))}` : ''}`} back="/giao-hang" />
        {toast.node}
        <main className="main no-nav with-bar">
          <div className="alert warn small" role="note"><Icon name="warn" size={18} sw={2} />
            <span><b>{t.to_name} cân lại khác {disputedLines.length} dòng.</b> Kho {t.to_name} đang ghi theo số của {t.from_name} cho tới khi chủ chốt.</span></div>
          {disputedLines.map((l) => {
            const d = l.reweighed! - l.qty;
            return (
              <section key={l.id} className="card" style={{ display: 'grid', gap: 6 }}>
                <span className="strong">{l.name}{l.cooked ? ' đã nấu' : ''}</span>
                <div className="row between small"><span>{t.from_name} giao</span><span className="num">{qtyLabel(l.qty, l.unit)}</span></div>
                <div className="row between small"><span>{t.to_name} cân</span><span className="num">{qtyLabel(l.reweighed!, l.unit)}</span></div>
                <div className="row between small strong" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}><span>Lệch</span>
                  <span className="num" style={{ color: 'var(--danger)' }}>{d > 0 ? '+' : ''}{g(d)} {unitLabel(l.unit)} · {d > 0 ? '+' : ''}{(Math.round((d / l.qty) * 1000) / 10).toLocaleString('vi-VN')}%</span></div>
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
      <Header title={t ? (receiving ? (frozen ? 'Nhận hàng trả về' : 'Nhận hàng') : `${t.kind === 'deliver' ? 'Phiếu giao' : 'Phiếu trả'} ${t.code}`) : 'Phiếu giao'}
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
            {receiving && <span className="small muted">{frozen ? 'Đồ đã nấu hết hạn dùng ở chi nhánh. Cân lại rồi cho vào ngăn đá.' : 'Kiểm từng túi. Đúng thì để nguyên. Muốn cân lại thì bấm vào dòng.'}</span>}
            {t.note && !receiving && <span className="small muted">Ghi chú: "{t.note}"</span>}
            {groups.map((gr) => (
              <section key={gr.key} className="card tight">
                <div className="strong" style={{ padding: '12px 0 2px' }}>{gr.title.split(' · ')[0]}{gr.title.includes(' · ') && <span className="small muted" style={{ fontWeight: 400 }}> · {gr.title.split(' · ').slice(1).join(' · ')}</span>}</div>
                {gr.lines.map(lineRow)}
              </section>
            ))}
            {frozen && (
              <section className="card">
                <div className="strong" style={{ marginBottom: 4 }}>{receiving ? 'Sau khi nhận' : 'Đã nhận'}</div>
                <div className="row between small"><span>Vào Đồ cấp đông</span><strong className="num">{g(t.lines.filter((l) => l.cooked).reduce((s, l) => s + (receiving && weigh[l.id] ? Number(weigh[l.id]) : l.chosen ? l.final_qty : l.qty), 0))} g</strong></div>
                <span className="xs muted">Đồ cấp đông để được khoảng một tháng. Nó đứng riêng một nhóm và không tính vào lượng có thể giao.</span>
              </section>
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
                    <span className="small muted">{t.state === 'sent' ? `Chờ ${t.to_name} xác nhận` : 'Chờ chủ cơ sở chốt khối lượng'}</span>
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
            <div className="bar-total"><span className="strong small">{t.lines.length} dòng{nChanged ? ` · ${nChanged} dòng cân lại khác` : ''}</span>{nChanged > 0 && <span className="label">gửi chủ chốt</span>}</div>
            <button className="btn lg" disabled={busy} onClick={receive}>{frozen ? 'Nhận và cấp đông' : 'Xác nhận đã nhận'}</button>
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
        return <ReweighSheet line={l} value={weigh[l.id] || ''} from={t.from_model === 'KITCHEN' ? 'Bếp' : t.from_name} boxes={data?.boxes || []} onClose={() => setOpenLine(null)}
          onKeep={() => { const w = { ...weigh }; delete w[l.id]; setWeigh(w); setOpenLine(null); }}
          onSave={(v) => { setWeigh({ ...weigh, [l.id]: v }); setOpenLine(null); setErr(null); }} />;
      })()}
    </div>
  );
}

