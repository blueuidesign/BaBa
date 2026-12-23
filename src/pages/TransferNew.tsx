import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { fetchStock, useLoad } from '../lib/data';
import { ddmm, uuid, vnToday } from '../lib/format';
import { Empty, Header, Icon, Loading } from '../components/ui';
import { supabase } from '../lib/supabase';
import { MiniStep } from '../components/WeighParts';
import TransferBody, { brand, col, line, linkBtn, LyHead, muted, recipeText, warnC } from '../components/TransferBody';
import { fetchStockOverview, supplyRows, type OverviewItem, type SupplyRow } from '../lib/stockOverview';
import { DUE_COLOR, dueOf, dueText } from '../lib/dueStock';
import { fetchTransferTargets, GROUP_TITLE, previewTransfer, rpcTransfer, shortRaw, typed, unitLabel, type GroupKey, type SendLine, type SendPayload, type Transfer } from '../lib/transfers';

/**
 * Lập phiếu (Tùng 23/12/2026 10:22, 15:30, 16:39; thiết kế PG03–PG07, PG17; 0207).
 * Bếp giao chi nhánh: bốn nhóm Đã chia theo ly, Đã chế biến, Gốc bột syrup, Vật tư. Chi nhánh trả về bếp: cùng khung, chỉ hiện hàng đang còn, theo từng đợt giao.
 * Ngày làm không điền sẵn (Tùng 15:30). Bấm Xem lại phiếu thì máy chủ tính thử bếp sẽ trừ kho nào, chưa ghi gì.
 */
const errMsg = (e: unknown) => ((e as Error).message || 'lỗi không rõ').replace(/\.$/, '');
const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
const CUP_LINES: [string, string][] = [['xanh', 'Mầm Xanh'], ['sang', 'Mầm Sáng'], ['lanh', 'Mầm Lành'], ['tre', 'Mầm Trẻ']];
const GROUPS: GroupKey[] = ['cups', 'done', 'raw', 'pack'];
const REASONS = ['Sắp hết hạn', 'Giao dư', 'Giao nhầm', 'Khác'] as const;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

async function fetchSellDays(): Promise<number> {
  const { data } = await supabase.from('org_kitchen_settings').select('cooked_sell_days').limit(1);
  return Number((data || [])[0]?.cooked_sell_days ?? 2);
}

/** Bốn nhóm luôn hiện đủ, mỗi ô ghi đã chọn bao nhiêu. */
function Tiles({ on, n, set }: { on: GroupKey; n: Record<GroupKey, string>; set: (g: GroupKey) => void }) {
  return (
    <div className="grid2">{GROUPS.map((g) => (
      <button key={g} type="button" aria-pressed={g === on} onClick={() => set(g)} style={{ ...col, alignItems: 'flex-start', gap: 1, textAlign: 'left', padding: '9px 12px', minHeight: 56, borderRadius: 'var(--radius-md)', background: 'var(--bg-100)', border: g === on ? '2px solid var(--brand)' : '1.5px solid var(--border)', color: 'var(--ink)', fontFamily: 'inherit', cursor: 'pointer' }}>
        <span className="strong" style={{ fontSize: 14.5, ...(g === on ? brand : {}) }}>{GROUP_TITLE[g]}</span><span className="xs num" style={n[g] ? { ...brand, fontWeight: 600 } : muted}>{n[g] || 'chưa chọn'}</span></button>))}</div>
  );
}
/** Bếp làm hôm nào: không chọn sẵn. */
function Made({ v, set, sellDays, need }: { v: string; set: (d: string) => void; sellDays: number; need: boolean }) {
  const [other, setOther] = useState(false);
  const t = vnToday(), y = vnToday(-1);
  const isOther = other || (!!v && v !== t && v !== y);
  const b = (on: boolean): CSSProperties => ({ minHeight: 42, padding: '0 4px', borderRadius: 'var(--radius-md)', fontFamily: 'inherit', fontSize: 13, whiteSpace: 'nowrap', cursor: 'pointer', fontWeight: on ? 700 : 500, background: 'var(--bg-100)', border: on ? '2px solid var(--brand)' : `1.5px solid ${need && !v ? 'var(--warn)' : 'var(--border)'}`, color: on ? 'var(--ink-brand)' : 'var(--ink)' });
  return (
    <div style={{ ...col, gap: 8, padding: '10px 0 12px', borderBottom: line }}>
      <span className="row between small"><span className="strong">Bếp làm hôm nào?</span>{v ? <span className="xs muted">Bán đến hết {ddmm(addDays(v, sellDays))}</span> : <span className="xs strong" style={need ? warnC : muted}>Chưa chọn</span>}</span>
      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1.15fr 1fr', gap: 6 }}>
        <button type="button" style={b(v === t && !isOther)} onClick={() => { setOther(false); set(t); }}>Hôm nay {ddmm(t)}</button>
        <button type="button" style={b(v === y && !isOther)} onClick={() => { setOther(false); set(y); }}>Hôm qua {ddmm(y)}</button>
        <button type="button" style={b(isOther)} onClick={() => { setOther(true); if (v === t || v === y) set(''); }}>Ngày khác</button>
      </div>
      {isOther && <input type="date" className="input sm" aria-label="Ngày bếp làm" max={t} min={addDays(t, -30)} value={v} onChange={(e) => set(e.target.value)} />}
    </div>
  );
}
function Sub({ l, on, set }: { l: [string, number][]; on: number; set: (i: number) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${l.length}, 1fr)`, borderBottom: line, margin: '0 -16px', padding: '0 16px' }}>{l.map(([a, n], i) => (
      <button key={a} type="button" className="row" onClick={() => set(i)} style={{ justifyContent: 'center', gap: 6, minHeight: 46, border: 0, background: 'none', cursor: 'pointer', fontFamily: 'inherit', borderBottom: `2px solid ${i === on ? 'var(--brand)' : 'transparent'}`, color: i === on ? 'var(--ink-brand)' : 'var(--ink-muted)', fontWeight: i === on ? 700 : 500, fontSize: 14 }}>{a}{n > 0 && <span className="xs num" style={{ fontWeight: 600 }}>{n}</span>}</button>))}</div>
  );
}
function QtyRow({ name, note, sub, subColor, unit, v, set, warn }: { name: string; note?: string | null; sub?: ReactNode; subColor?: string; unit: string; v: string; set: (v: string) => void; warn?: string | null }) {
  const bad = Number.isNaN(typed(v));
  return (
    <div style={{ padding: '8px 0', borderTop: line }}>
      <div className="row" style={{ gap: 8 }}>
        <span className="grow" style={col}><span><strong>{name}</strong>{note && <span className="small muted"> {note}</span>}</span>{sub && <span className="xs" style={{ color: subColor || 'var(--ink-muted)' }}>{sub}</span>}</span>
        <input className="input sm num" inputMode={unit === 'cai' ? 'numeric' : 'decimal'} aria-label={`Số lượng ${name}${note ? ` ${note}` : ''}`} placeholder="0" value={v} onChange={(e) => set(e.target.value.replace(unit === 'cai' ? /[^0-9]/g : /[^0-9.,]/g, ''))}
          style={{ width: 92, textAlign: 'right', fontWeight: v ? 600 : 400, ...(warn || bad ? { borderColor: 'var(--warn)' } : {}) }} />
        <span className="small muted" style={{ width: 26 }}>{unitLabel(unit)}</span>
      </div>
      {warn && <span className="xs" style={{ ...warnC, display: 'block', paddingTop: 4 }}>{warn}</span>}
    </div>
  );
}

/** Một dòng hàng chi nhánh đang còn, để lập phiếu trả. send: chia ra mặt hàng nào khi gửi. */
type Have = { key: string; g: GroupKey; sub: 0 | 1; name: string; note?: string | null; unit: string; left: number; until: string | null; cooked: string | null; info: string; send: (q: number) => SendLine[]; item?: string; cup?: boolean };

export function TransferNew() {
  const { outlet, catalog } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const today = vnToday();
  const kitchen = outlet?.model === 'KITCHEN';
  const [to, setTo] = useState('');
  const [grp, setGrp] = useState<GroupKey>('cups');
  const [sub, setSub] = useState<Record<string, number>>({});
  const [cups, setCups] = useState<Record<string, { fresh: number; frozen: number }>>({});
  const [madeCup, setMadeCup] = useState('');
  const [madeItem, setMadeItem] = useState('');
  /** Khóa: san|<gốc>, dong|<gốc>, ngam|<gốc>, i|<mặt hàng>; phiếu trả dùng khóa của Have */
  const [qty, setQtyMap] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<(typeof REASONS)[number] | null>(null);
  const [other, setOther] = useState('');
  const [note, setNote] = useState('');
  const [more, setMore] = useState(false);
  const [view, setView] = useState<Transfer | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId] = useState(() => uuid());
  const [there, setThere] = useState<{ id: string; rows: SupplyRow[] } | null>(null);
  const { data, loading, error, reload } = useLoad(async (oid) => {
    const [targets, stock, o, sellDays] = await Promise.all([fetchTransferTargets(oid), fetchStock(oid), fetchStockOverview(oid), fetchSellDays()]);
    return { targets, stock, o, sellDays };
  }, []);
  const targets = data?.targets || [];
  // Bếp chỉ có một nơi nhận thì chọn sẵn; chi nhánh chọn sẵn bếp cấp hàng cho mình
  const dest = to || (targets.length === 1 ? targets[0].id : !kitchen ? targets.find((t) => t.id === outlet?.kitchen_id)?.id || targets.find((t) => t.model === 'KITCHEN')?.id || '' : '');
  const destT = targets.find((t) => t.id === dest);
  const back = !kitchen; // hàng ra khỏi chi nhánh: chỉ gửi được thứ đang còn
  const isReturn = back && destT?.model === 'KITCHEN';

  // Vật tư: nơi nhận còn bao nhiêu. Người lập không xem được kho bên đó thì bỏ qua dòng này
  useEffect(() => {
    if (!dest || back) return;
    let live = true;
    Promise.all([fetchStock(dest), fetchStockOverview(dest)]).then(([s, o]) => { if (live) setThere({ id: dest, rows: supplyRows(s, o, 'packaging') }); }).catch(() => { if (live) setThere(null); });
    return () => { live = false; };
  }, [dest, back]);

  const nameOf = (id: string) => catalog?.ingredientById?.[id]?.name || '';
  const products = catalog?.allProducts || [];
  const other_ = data ? supplyRows(data.stock, data.o, 'other') : [];
  const pack = data ? supplyRows(data.stock, data.o, 'packaging') : [];
  const items = data?.o.items || [];

  const have = useMemo<Have[]>(() => {
    if (!data || !back) return [];
    const bal = new Map(data.stock.map((s) => [s.ingredient_id, s.qty_on_hand]));
    const out: Have[] = [];
    const where = (l: { received_on: string | null; cooked_on: string | null }) => (l.received_on ? `Giao ${ddmm(l.received_on)}` : 'Không rõ đợt giao');
    for (const c of data.o.cups) {
      for (const l of c.lots) out.push({ key: `${c.fresh_id}|${l.cooked_on || ''}|${l.code || ''}`, g: 'cups', sub: 0, cup: true, name: c.name, unit: 'ly', left: Math.floor(l.qty), until: l.sell_until, cooked: l.cooked_on, item: c.fresh_id || undefined, info: `${where(l)} · còn ${f1(l.qty)} ly`, send: (q) => [{ product_id: c.product_id, state: 'fresh', qty: q, cooked_on: l.cooked_on }] });
      if (c.frozen > 0) out.push({ key: `${c.frozen_id}|dong`, g: 'cups', sub: 0, cup: true, name: c.name, unit: 'ly', left: c.frozen, until: null, cooked: null, item: c.frozen_id || undefined, info: `Cấp đông · còn ${c.frozen} ly`, send: (q) => [{ product_id: c.product_id, state: 'frozen', qty: q, cooked_on: null }] });
    }
    for (const i of data.o.items) {
      if (i.ready_id) for (const l of i.lots) if (l.qty >= 0.5) out.push({ key: `${i.ready_id}|${l.cooked_on || ''}|${l.code || ''}`, g: 'done', sub: 0, name: i.name, note: i.ready_label, unit: i.unit, left: l.qty, until: l.sell_until, cooked: l.cooked_on, item: i.ready_id, info: `${where(l)} · còn ${f1(l.qty)} g`, send: (q) => [{ ingredient_id: i.ready_id!, qty: q, cooked_on: l.cooked_on }] });
      // Phần cấp đông của chi nhánh có thể nằm trong sổ sẵn dùng (0194): lấy sổ cấp đông trước, thiếu thì lấy tiếp ở sổ sẵn dùng
      if (i.frozen >= 0.5 && (i.frozen_id || i.ready_id)) out.push({ key: `dong|${i.ingredient_id}`, g: 'done', sub: 1, name: i.name, note: i.ready_label, unit: i.unit, left: i.frozen, until: null, cooked: null, info: `Cấp đông · còn ${f1(i.frozen)} g`,
        send: (q) => { const a = i.frozen_id ? Math.min(q, Math.max(0, bal.get(i.frozen_id) || 0)) : 0, b = Math.round((q - a) * 1000) / 1000; return [...(a > 0 ? [{ ingredient_id: i.frozen_id!, qty: a, cooked_on: null }] : []), ...(b > 0 ? [{ ingredient_id: i.ready_id!, qty: b, cooked_on: null }] : [])]; } });
      if (i.dry >= 0.5) out.push({ key: `i|${i.ingredient_id}`, g: 'raw', sub: 0, name: i.name, unit: i.unit, left: i.dry, until: null, cooked: null, info: `Còn ${f1(i.dry)} g`, send: (q) => [{ ingredient_id: i.ingredient_id, qty: q, cooked_on: null }] });
      if (i.soaked >= 0.5 && i.soaked_id) out.push({ key: `i|${i.soaked_id}`, g: 'raw', sub: 1, name: i.name, note: i.prep_label, unit: i.unit, left: i.soaked, until: null, cooked: null, info: `Còn ${f1(i.soaked)} g`, send: (q) => [{ ingredient_id: i.soaked_id!, qty: q, cooked_on: null }] });
    }
    for (const [rows, g] of [[supplyRows(data.stock, data.o, 'other'), 'raw'], [supplyRows(data.stock, data.o, 'packaging'), 'pack']] as [SupplyRow[], GroupKey][])
      for (const s of rows) if (s.qty > 0.05) out.push({ key: `i|${s.ingredient_id}`, g, sub: 0, name: s.name, unit: s.unit, left: s.qty, until: null, cooked: null, info: `Còn ${f1(s.qty)}${s.unit === 'cai' ? '' : ` ${s.unit}`}`, send: (q) => [{ ingredient_id: s.ingredient_id, qty: q, cooked_on: null }] });
    // Sắp hết hạn đứng trước
    return out.sort((a, b) => (a.until || '9999').localeCompare(b.until || '9999'));
  }, [data, back]);

  // Mở từ Tồn kho hoặc việc chủ nhờ: điền sẵn một đợt hàng (?hang=&lam=&sl=&viec=)
  const preItem = params.get('hang');
  useEffect(() => {
    if (!preItem || !have.length) return;
    const lam = params.get('lam');
    let left = Number(params.get('sl') || 0);
    const next: Record<string, string> = {};
    const hit = have.filter((h) => h.item === preItem && (!lam || h.cooked === lam));
    for (const h of hit) { const q = Math.min(left, Math.floor(h.left)); if (q > 0) { next[h.key] = String(q); left -= q; } }
    if (hit[0]) setGrp(hit[0].g);
    setQtyMap(next); setReason('Sắp hết hạn');
  }, [preItem, have.length > 0]);

  if (!outlet) return null;
  const sellDays = data?.sellDays ?? 2;
  const setQ = (k: string, v: string) => { setErr(null); setQtyMap((m) => { const n = { ...m, [k]: v }; if (!v) delete n[k]; return n; }); };
  const nFresh = Object.values(cups).reduce((a, c) => a + c.fresh, 0), nCups = back ? have.filter((h) => h.cup).reduce((a, h) => a + (typed(qty[h.key]) || 0), 0) : Object.values(cups).reduce((a, c) => a + c.fresh + c.frozen, 0);
  const on = (k: string) => (qty[k] || '').trim() !== '' && typed(qty[k]) !== 0;
  const count = (pre: (k: string) => boolean) => Object.keys(qty).filter((k) => pre(k) && on(k)).length;
  const packIds = new Set(pack.map((p) => p.ingredient_id));
  const nOf = (g: GroupKey): number => back ? have.filter((h) => h.g === g && !h.cup && on(h.key)).length
    : g === 'done' ? count((k) => /^(san|dong)\|/.test(k)) : g === 'pack' ? count((k) => k.startsWith('i|') && packIds.has(k.slice(2))) : g === 'raw' ? count((k) => k.startsWith('ngam|') || (k.startsWith('i|') && !packIds.has(k.slice(2)))) : 0;
  const kinds = nOf('done') + nOf('raw') + nOf('pack');
  const total = [nCups ? `${nCups} ly` : '', kinds ? `${kinds} loại` : ''].filter(Boolean).join(' · ');
  const tiles: Record<GroupKey, string> = { cups: nCups ? `${nCups} ly` : '', done: nOf('done') ? `${nOf('done')} loại` : '', raw: nOf('raw') ? `${nOf('raw')} loại` : '', pack: nOf('pack') ? `${nOf('pack')} loại` : '' };
  const cur = back && !have.some((h) => h.g === grp) && !preItem ? (GROUPS.find((g) => have.some((h) => h.g === g)) || grp) : grp;

  function build(): SendPayload | string {
    if (!dest) return `Chưa chọn nơi nhận. Chọn ở ô "${isReturn ? 'Trả về' : 'Giao cho'}".`;
    const bad = Object.keys(qty).find((k) => Number.isNaN(typed(qty[k])));
    if (bad) return 'Có số lượng chưa đúng. Sửa ô viền cam rồi bấm lại.';
    const lines: SendLine[] = [];
    if (back) {
      if (isReturn && !reason) return 'Chưa chọn vì sao trả. Bấm một lý do ở đầu màn.';
      if (isReturn && reason === 'Khác' && !other.trim()) return 'Ghi rõ vì sao trả.';
      for (const h of have) {
        const q = typed(qty[h.key]);
        if (!q) continue;
        if (q > h.left + 0.5) return `${h.name}: chỉ còn ${f1(h.left)} ${unitLabel(h.unit)}. Sửa lại số trả${h.unit === 'g' || h.unit === 'ly' ? '; kho thực tế còn nhiều hơn thì Kiểm kho trước' : ''}.`;
        lines.push(...h.send(q));
      }
    } else {
      if (nFresh && !madeCup) { setGrp('cups'); return 'Chưa chọn bếp làm ly hôm nào. Chi nhánh cần ngày này để biết bán tới bao giờ.'; }
      if (count((k) => k.startsWith('san|')) && !madeItem) { setGrp('done'); setSub({ ...sub, done: 0 }); return 'Chưa chọn hàng sẵn dùng làm hôm nào. Chi nhánh cần ngày này để biết bán tới bao giờ.'; }
      for (const p of products) { const c = cups[p.id]; if (!c) continue;
        if (c.fresh) lines.push({ product_id: p.id, state: 'fresh', qty: c.fresh, cooked_on: madeCup });
        if (c.frozen) lines.push({ product_id: p.id, state: 'frozen', qty: c.frozen, cooked_on: null }); }
      // Giữ thứ tự như trên màn: nguyên liệu theo danh sách, rồi bột, rồi vật tư
      for (const st of ['san', 'dong', 'goc', 'ngam']) for (const i of items) {
        const q = typed(qty[st === 'goc' ? `i|${i.ingredient_id}` : `${st}|${i.ingredient_id}`]);
        if (q) lines.push(st === 'goc' ? { ingredient_id: i.ingredient_id, qty: q, cooked_on: null } : { raw_id: i.ingredient_id, state: st, qty: q, cooked_on: st === 'san' ? madeItem : null });
      }
      for (const s of [...other_, ...pack]) { const q = typed(qty[`i|${s.ingredient_id}`]); if (q) lines.push({ ingredient_id: s.ingredient_id, qty: q, cooked_on: null }); }
    }
    if (!lines.length) return 'Phiếu chưa có gì. Nhập số lượng cho ít nhất một món hoặc một loại.';
    const why = isReturn && reason !== 'Sắp hết hạn' ? (reason === 'Khác' ? other.trim() : reason!) : '';
    const task = params.get('viec');
    return { from_outlet: outlet!.id, to_outlet: dest, client_id: clientId, ...(isReturn ? { kind: reason === 'Sắp hết hạn' ? 'return_expired' as const : 'return_other' as const } : {}), note: [why, note.trim()].filter(Boolean).join(' · ').slice(0, 200), ...(task ? { task_ids: [task] } : {}), lines };
  }
  async function review() {
    const p = build();
    if (typeof p === 'string') return setErr(p);
    setBusy(true); setErr(null);
    try { setView(await previewTransfer(p)); window.scrollTo(0, 0); }
    catch (e) { setErr(`Chưa xem lại được: ${errMsg(e)}. Số đã nhập vẫn còn, bấm lại.`); }
    finally { setBusy(false); }
  }
  async function send() {
    const p = build();
    if (typeof p === 'string') return setErr(p);
    setBusy(true); setErr(null);
    try { const r = await rpcTransfer('fn_send_transfer', p as unknown as Record<string, unknown>); nav(`/giao-hang/${r.id}`, { replace: true }); }
    catch (e) { setErr(`Chưa gửi được phiếu: ${errMsg(e)}. Kiểm tra lại rồi bấm Gửi lần nữa.`); }
    finally { setBusy(false); }
  }

  // ===== Xem lại phiếu (PG07) =====
  if (view) {
    const short = kitchen ? shortRaw(view.lines, Object.fromEntries((data?.stock || []).map((s) => [s.ingredient_id, s.qty_on_hand]))) : [];
    const direct = new Set(view.lines.filter((l) => !l.draws.length).map((l) => l.ingredient_id));
    const indirect = short.filter((s) => !direct.has(s.id));
    const n = view.lines.filter((l) => l.product_id).reduce((a, l) => a + l.qty, 0);
    return (
      <div className="screen fit" key="xem">
        <Header title="Xem lại phiếu" sub={`${view.from_name} → ${view.to_name}`} back={() => { setView(null); setErr(null); }} />
        <main className="main no-nav">
          {isReturn && <span className="small muted">Vì sao trả: <b>{reason === 'Khác' ? other.trim() : reason}</b></span>}
          <TransferBody t={view} lines={view.lines} products={products} nameOf={nameOf} sellDays={sellDays} before onEdit={(g) => { setGrp(g); setView(null); setErr(null); }}
            warnOf={(l) => { const s = !l.draws.length ? short.find((x) => x.id === l.ingredient_id) : null; return s ? `Bếp chỉ còn ${f1(Math.max(0, s.have))}, sổ sẽ âm ${f1(s.minus)}` : null; }} />
          {indirect.length > 0 && <div className="alert warn small" role="note"><Icon name="warn" size={18} sw={2} /><span><b>Kho gốc của bếp không đủ, sổ sẽ âm:</b> {indirect.map((s) => `${s.name} còn ${f1(s.have)} g, âm ${f1(s.minus)} g`).join('; ')}. Vẫn gửi được. Hàng thật còn thì Kiểm kho lại sau.</span></div>}
          <input className="input sm" placeholder="Ghi chú (không bắt buộc)" value={note} maxLength={150} onChange={(e) => setNote(e.target.value)} />
        </main>
        <div className="bar">
          {err ? <span className="err">{err}</span> : <span className="xs muted">Gửi xong kho {view.from_name} trừ ngay. {view.to_name} bấm nhận thì kho bên đó mới cộng{n ? ` ${n} ly` : ''}.</span>}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={() => { setView(null); setErr(null); }}>Sửa tiếp</button>
            <button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={send}>{busy ? 'Đang gửi…' : 'Gửi phiếu'}</button>
          </div>
        </div>
      </div>
    );
  }

  const cupProducts = products.filter((p) => p.status !== 'retired' && !p.is_custom && p.recipe.length > 0);
  const bal = (id: string | null) => (id ? data?.stock.find((s) => s.ingredient_id === id)?.qty_on_hand || 0 : 0);
  /** Bếp đang có gì của loại này: "Bếp có 200 g đã hấp · 2.400 g gốc" */
  const kitchenHas = (i: OverviewItem, st: 'san' | 'dong' | 'ngam') => {
    const p = [st === 'dong' && i.frozen >= 0.5 ? `${f1(i.frozen)} g cấp đông` : '', st !== 'ngam' && (i.ready || 0) >= 0.5 ? `${f1(i.ready!)} g ${i.ready_label || 'sẵn dùng'}` : '', i.soaked >= 0.5 ? `${f1(i.soaked)} g ${i.prep_label || 'sơ chế'}` : '', i.dry >= 0.5 ? `${f1(i.dry)} g gốc` : ''].filter(Boolean);
    return p.length ? `Bếp có ${p.join(' · ')}` : 'Bếp đang hết theo sổ';
  };
  const itemRow = (i: OverviewItem, st: 'san' | 'dong' | 'ngam') => <QtyRow key={i.ingredient_id} name={i.name} note={st === 'ngam' ? i.prep_label : i.ready_label} sub={kitchenHas(i, st)} unit={i.unit} v={qty[`${st}|${i.ingredient_id}`] || ''} set={(v) => setQ(`${st}|${i.ingredient_id}`, v)} />;
  const over = (id: string, unit: string, q: number | null) => { const b = bal(id); return q && q > Math.max(0, b) + 0.05 ? `Nhiều hơn bếp đang có ${f1(q - Math.max(0, b))} ${unitLabel(unit)}. Vẫn gửi được, nhưng sổ kho bếp sẽ âm ${f1(q - b)}.` : null; };
  const supply = (s: SupplyRow) => { const t = there?.id === dest ? there.rows.find((x) => x.ingredient_id === s.ingredient_id) : null, k = `i|${s.ingredient_id}`; const u = s.unit === 'cai' ? '' : ` ${unitLabel(s.unit)}`;
    return <QtyRow key={s.ingredient_id} name={s.name} unit={s.unit} v={qty[k] || ''} set={(v) => setQ(k, v)} warn={over(s.ingredient_id, s.unit, typed(qty[k]))}
      sub={<>{t && packIds.has(s.ingredient_id) && <><span style={t.low ? warnC : undefined}>Chi nhánh {t.unknown ? 'chưa đếm' : `còn ${f1(t.qty)}${u}`}</span> · </>}Bếp còn {f1(s.qty)}{u}</>} />; };
  const first = (i: OverviewItem) => Number(i.dry >= 0.5 || on(`i|${i.ingredient_id}`));

  const body = () => {
    if (back) {
      const rows = have.filter((h) => h.g === cur), two = cur === 'done' || cur === 'raw';
      const s = sub[cur] ?? (rows.some((h) => h.sub === 0) ? 0 : 1), shown = two ? rows.filter((h) => h.sub === s) : rows;
      return (
        <section className="card" style={{ gap: 0, paddingTop: two ? 2 : undefined, paddingBottom: 6 }}>
          {two && <Sub l={(cur === 'done' ? ['Sẵn dùng', 'Cấp đông'] : ['Gốc, bột, syrup', 'Sơ chế']).map((x, i) => [x, rows.filter((h) => h.sub === i && on(h.key)).length] as [string, number])} on={s} set={(i) => setSub({ ...sub, [cur]: i })} />}
          <span className="xs muted" style={{ padding: two ? '10px 0 8px' : '0 0 8px' }}>{cur === 'cups' || cur === 'done' ? 'Chỉ hiện hàng chi nhánh đang còn. Sắp hết hạn đứng trước.' : 'Chỉ hiện loại chi nhánh đang còn.'}</span>
          {shown.map((h) => { const d = dueOf(h.until, today), info = `${h.info}${h.until ? ` · ${dueText(h.until, today).toLowerCase()}` : ''}`; return h.cup ? (
            <div key={h.key} className="row" style={{ gap: 8, padding: '9px 0', borderTop: line }}><span className="grow" style={col}><span className="strong small">{h.name}</span><span className="xs" style={{ color: DUE_COLOR[d] }}>{info}</span></span>
              <MiniStep v={typed(qty[h.key]) || 0} set={(n) => setQ(h.key, n ? String(Math.min(n, h.left)) : '')} /></div>
          ) : <QtyRow key={h.key} name={h.name} note={h.note} unit={h.unit} sub={info} subColor={DUE_COLOR[d]} v={qty[h.key] || ''} set={(v) => setQ(h.key, v)} warn={(typed(qty[h.key]) || 0) > h.left + 0.5 ? `Chỉ còn ${f1(h.left)} ${unitLabel(h.unit)}` : null} />; })}
          {!shown.length && <span className="small muted" style={{ padding: '10px 0', borderTop: line }}>Chi nhánh không còn hàng nào ở nhóm này.</span>}
        </section>
      );
    }
    if (cur === 'cups') return (
      <section className="card" style={{ gap: 0, paddingTop: 2, paddingBottom: 6 }}>
        <Made v={madeCup} set={(d) => { setMadeCup(d); setErr(null); }} sellDays={sellDays} need={nFresh > 0} />
        <div style={{ paddingTop: 10 }}><LyHead w={84} center /></div>
        {CUP_LINES.map(([id, name]) => { const ps = cupProducts.filter((p) => p.line === id); return ps.length > 0 && (
          <div key={id}><div className="h2" style={{ padding: '10px 0 4px', borderTop: line }}>{name}</div>
            {ps.map((p) => { const c = cups[p.id] || { fresh: 0, frozen: 0 }; const set = (x: Partial<typeof c>) => { setErr(null); setCups({ ...cups, [p.id]: { ...c, ...x } }); }; return (
              <div key={p.id} className="row" style={{ gap: 8, padding: '7px 0' }}><span className="grow" style={col}><span className="strong small">{p.name}</span><span className="xs muted">{recipeText(p, nameOf)}</span></span>
                <MiniStep v={c.fresh} set={(n) => set({ fresh: n })} /><MiniStep v={c.frozen} set={(n) => set({ frozen: n })} /></div>); })}</div>); })}
        <span className="xs muted" style={{ borderTop: line, padding: '8px 0 4px' }}>Phần bếp đã chia đủ cho từng ly. Kho bếp trừ hàng sẵn có trước, thiếu mới lùi về sơ chế rồi hàng gốc.</span>
      </section>
    );
    if (cur === 'done') { const s = sub.done || 0, rows = items.filter((i) => i.has_ready); return (
      <section className="card" style={{ gap: 0, paddingTop: 2, paddingBottom: 6 }}>
        <Sub l={[['Sẵn dùng', count((k) => k.startsWith('san|'))], ['Cấp đông', count((k) => k.startsWith('dong|'))]]} on={s} set={(i) => setSub({ ...sub, done: i })} />
        {s === 0 && <Made v={madeItem} set={(d) => { setMadeItem(d); setErr(null); }} sellDays={sellDays} need={count((k) => k.startsWith('san|')) > 0} />}
        <span className="xs muted" style={{ padding: '8px 0' }}>{s === 0 ? 'Phần để chung trong hộp, túi, chưa chia ly. Ghi số gam cân được. Kho bếp trừ hàng sẵn dùng trước, thiếu mới trừ tiếp hàng sơ chế, hàng gốc.' : 'Để ngăn đá, chi nhánh nhận thì bán trong ngày nhận. Kho bếp trừ hàng cấp đông trước, thiếu mới tới sẵn dùng, sơ chế, gốc.'}</span>
        {rows.map((i) => itemRow(i, s === 0 ? 'san' : 'dong'))}
      </section>); }
    if (cur === 'raw') {
      const s = sub.raw || 0, prep = items.filter((i) => i.prep_label), all = [...items].sort((a, b) => first(b) - first(a)), short_ = more ? all : all.slice(0, Math.max(5, all.filter((i) => first(i)).length));
      return (
        <>
          <section className="card" style={{ gap: 0, paddingTop: 2, paddingBottom: 6 }}>
            <Sub l={[['Chưa chế biến', items.filter((i) => on(`i|${i.ingredient_id}`)).length], ['Sơ chế', count((k) => k.startsWith('ngam|'))]]} on={s} set={(i) => setSub({ ...sub, raw: i })} />
            <span className="xs muted" style={{ padding: '8px 0' }}>{s === 0 ? 'Hàng gốc, chi nhánh tự làm tiếp hoặc dùng ngay.' : 'Mới làm một nửa, chi nhánh phải làm tiếp mới xay được.'}</span>
            {s === 1 ? prep.map((i) => itemRow(i, 'ngam')) : short_.map((i) => { const k = `i|${i.ingredient_id}`; return <QtyRow key={k} name={i.name} unit={i.unit} sub={`Bếp còn ${f1(i.dry)} g${i.raw_label && !i.has_ready ? ` · ${i.raw_label.charAt(0).toLowerCase()}${i.raw_label.slice(1)}` : ''}`} v={qty[k] || ''} set={(v) => setQ(k, v)} warn={over(i.ingredient_id, i.unit, typed(qty[k]))} />; })}
            {s === 0 && all.length > short_.length && <button type="button" className="row small" onClick={() => setMore(true)} style={{ ...linkBtn, justifyContent: 'center', gap: 4, minHeight: 44, borderTop: line }}>Hiện thêm {all.length - short_.length} nguyên liệu<Icon name="chev" size={16} style={{ transform: 'rotate(90deg)' }} /></button>}
          </section>
          <section className="card" style={{ gap: 0, paddingBottom: 6 }}><span className="strong" style={{ paddingBottom: 8 }}>Bột, đường, syrup</span>{other_.map(supply)}</section>
        </>
      );
    }
    const low = new Set(there?.id === dest ? there.rows.filter((x) => x.low).map((x) => x.ingredient_id) : []);
    return (
      <section className="card" style={{ gap: 0, paddingBottom: 6 }}>
        {low.size > 0 && <span className="xs muted" style={{ paddingBottom: 8 }}>Loại chi nhánh sắp thiếu đứng trước.</span>}
        {[...pack.filter((x) => low.has(x.ingredient_id)), ...pack.filter((x) => !low.has(x.ingredient_id))].map(supply)}
      </section>
    );
  };

  return (
    <div className="screen fit" key="nhap">
      <Header title={isReturn ? 'Phiếu trả về bếp' : 'Phiếu giao mới'} sub={isReturn ? `${outlet.name} → ${destT!.name} · ${ddmm(today)}` : `${outlet.name} · ${ddmm(today)}`} back={preItem ? true : '/giao-hang'} />
      <main className="main no-nav">
        {!data ? (loading ? <Loading /> : <section className="card"><span className="strong">Chưa tải được kho</span><span className="small muted">{error}. Kiểm tra mạng rồi thử lại.</span><button type="button" className="btn secondary" onClick={reload}>Thử lại</button></section>) : !targets.length ? (
          <Empty icon="truck" title="Chưa có cơ sở nào để giao" text="Phiếu giao cần một cơ sở khác trong chuỗi làm nơi nhận. Admin tạo thêm cơ sở ở mục Cơ sở." />
        ) : (
          <>
            <section className="card" style={{ gap: 0, padding: '4px 16px' }}><label className="row between" style={{ minHeight: 48, gap: 8 }}><span className="strong">{isReturn ? 'Trả về' : 'Giao cho'}</span>
              <select className="input sm" style={{ maxWidth: 210, border: 0, textAlign: 'right', fontWeight: 600, color: dest ? 'var(--ink-brand)' : 'var(--warn)', background: 'transparent' }} value={dest} onChange={(e) => { setTo(e.target.value); setErr(null); }}>
                {!dest && <option value="">Chọn nơi nhận</option>}
                {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></label></section>
            {isReturn && (
              <div style={{ ...col, gap: 8 }}><span className="small strong">Vì sao trả?</span>
                <div className="chips wrap">{REASONS.map((r) => <button key={r} type="button" className={`chip ${reason === r ? 'on' : ''}`} style={{ fontSize: 13 }} onClick={() => { setReason(r); setErr(null); }}>{r}</button>)}</div>
                {reason === 'Khác' && <input className="input sm" placeholder="Ghi rõ vì sao trả" maxLength={100} value={other} onChange={(e) => setOther(e.target.value)} />}</div>
            )}
            <Tiles on={cur} n={tiles} set={(g) => { setGrp(g); setErr(null); }} />
            {body()}
          </>
        )}
      </main>
      {data && targets.length > 0 && (
        <div className="bar">
          {err && <span className="err">{err}</span>}
          <div className="bar-row">
            <div className="bar-total"><span className="strong small">{total || 'Chưa chọn gì'}</span><span className="label">{destT ? `${isReturn ? 'Trả về' : 'Giao cho'} ${destT.name}` : 'Chưa chọn nơi nhận'}</span></div>
            <button type="button" className="btn lg" disabled={busy || !total} onClick={review}>{busy ? 'Đang tính…' : 'Xem lại phiếu'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
