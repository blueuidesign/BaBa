import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { useLoad } from '../../lib/data';
import { uuid } from '../../lib/format';
import { flowErrorText, hintOf, openPlan, rpcFlow, type Flow } from '../../lib/flow';
import { fetchRows, heldBy, overStock, sizeOf, toLines, unitOf, type Drafts, type Row } from '../../lib/flowTransfer';
import { GROUP_TITLE, type GroupKey } from '../../lib/transfers';
import { Header, Icon, Loading, confirmDialog } from '../../components/ui';
import PlanSlip from './PlanSlip';
import { MiniStep } from '../../components/WeighParts';
import { Card, Choice, Col, CupRow, Kp, LinkBtn, Num, Seg, Sheet, dm, g1, green, line, numOf, nw, plain, red, warnC } from '../../components/FlowBits';

/** Phiếu giao của bếp (KG11, KG12, KG17–KG20, CT06): nhiều phiếu một lượt, đối chiếu kho ngay lúc nhập, xem lại mọi chi nhánh rồi gửi một lần.
 * Tùng 25/12 17:58, 28/12 11:49: hai cách. Theo kế hoạch thì app tự chia, xem tổng quan rồi gửi (PlanSlip.tsx). Giao độc lập là màn dưới đây: chọn chi nhánh, gõ số lượng tùy ý, không tính vào kế hoạch. */
const GROUPS: GroupKey[] = ['cups', 'done', 'raw', 'pack'];
type Mode = 'plan' | 'free';
const keyOf = (id: string) => `baba.phieu-nhap.${id}.rieng`;

export default function FlowTransfer({ f, reload }: { f: Flow; reload: () => Promise<void> }) {
  const { outlet, bump } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { data: rows, loading, error } = useLoad((oid) => fetchRows(f, oid), [f]);
  const open = openPlan(f), [mode, setMode] = useState<Mode>(() => (!open || params.get('kieu') === 'rieng' ? 'free' : 'plan'));
  const [to, setTo] = useState(() => params.get('den') || (f.outlets.length === 1 ? f.outlets[0].id : ''));
  const [grp, setGrp] = useState<GroupKey>(() => (params.get('nhom') as GroupKey) || 'cups');
  const [sub, setSub] = useState(0);
  const [d, setD] = useState<Drafts | null>(null);
  const [txt, setTxt] = useState<Record<string, string>>({});
  const [view, setView] = useState<'nhap' | 'xem'>('nhap');
  const [by, setBy] = useState(0);
  const [sheet, setSheet] = useState<'to' | null>(null);
  const [fix, setFix] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = (id: string) => f.outlets.find((o) => o.id === id)?.name || '';

  // Bản nháp giữ trên máy trong ngày
  useEffect(() => {
    if (!rows || d || !outlet) return;
    let old: { day: string; d: Drafts } | null = null;
    try { old = JSON.parse(localStorage.getItem(keyOf(outlet.id)) || 'null'); } catch { /* bỏ qua */ }
    const draft = old && old.day === f.today ? old.d : {};
    setD(draft);
    if (!params.get('nhom')) { const first = GROUPS.find((g) => rows.some((r) => r.g === g && ((draft[to]?.qty[r.key] || 0) > 0 || r.have > 0))); if (first) setGrp(first); }
  }, [rows]);
  useEffect(() => { if (d && outlet) try { localStorage.setItem(keyOf(outlet.id), JSON.stringify({ day: f.today, d })); } catch { /* máy không cho lưu */ } }, [d]);
  if (!outlet) return null;
  if (!rows || !d) return <div className="screen"><Header title="Phiếu giao mới" sub={outlet.name} back="/giao-hang" /><main className="main no-nav">{loading ? <Loading /> : <div className="alert error small">Chưa tải được kho: {error}</div>}</main></div>;

  const tabs = open && <Seg l={['Theo kế hoạch', 'Giao độc lập']} on={mode === 'plan' ? 0 : 1} set={(i) => { setMode(i ? 'free' : 'plan'); setErr(null); }} />;
  if (open && mode === 'plan') return <PlanSlip {...{ f, rows, reload, tabs }} plan={open} toFree={() => { setMode('free'); window.scrollTo(0, 0); }} />;

  const mine = d[to]?.qty || {};
  const setQ = (o: string, key: string, q: number) => { setErr(null); setD((m) => { const cur = m![o] || { qty: {}, plan_id: null, client_id: uuid() }, qty = { ...cur.qty, [key]: q }; if (!(q > 0)) delete qty[key]; return { ...m!, [o]: { ...cur, qty } }; }); };
  const live = Object.entries(d).filter(([, x]) => Object.keys(x.qty).length > 0).map(([o]) => o).sort((a, b) => f.outlets.findIndex((x) => x.id === a) - f.outlets.findIndex((x) => x.id === b));
  const over = overStock(rows, d), left = (r: Row, o = to) => Math.max(0, r.have - heldBy(d, r.key, o));
  const u = (r: Row) => unitOf(r.unit);
  const go = (v: typeof view) => { setView(v); setErr(null); window.scrollTo(0, 0); };
  const badTxt = Object.entries(txt).some(([k, v]) => d[k.split('~')[0]] && Number.isNaN(numOf(v)));

  async function send() {
    if (over.length) return setFix(over[0].row.key);
    setBusy(true); setErr(null);
    try {
      const r = await rpcFlow<{ transfers: { id: string }[] }>('fn_send_transfers', { from_outlet: outlet!.id, transfers: live.map((o) => ({ to_outlet: o, client_id: d![o].client_id, plan_id: null, ...(open ? { solo: true } : {}), lines: toLines(rows!, d![o].qty) })) });
      try { localStorage.removeItem(keyOf(outlet!.id)); } catch { /* bỏ qua */ }
      bump(); nav(r.transfers.length === 1 ? `/giao-hang/${r.transfers[0].id}/soan` : '/giao-hang', { replace: true });
    } catch (e) { setErr(flowErrorText('Chưa gửi phiếu nào', e, 'Gửi')); if (hintOf(e) === 'OVER_STOCK') await reload(); }
    finally { setBusy(false); }
  }

  // KG20: bớt số giao cho vừa kho
  const fr = fix ? rows.find((r) => r.key === fix) : null, ft = fr ? heldBy(d, fr.key) : 0, fo = fr ? Math.round((ft - fr.have) * 10) / 10 : 0;
  const fixIds = fr ? f.outlets.filter((o) => (d[o.id]?.qty[fr.key] || 0) > 0).map((o) => o.id) : [];
  const fixSheet = fr && <Sheet t={fo > 0 ? `${fr.short} thừa ${g1(fo)} ${u(fr)}` : `${fr.short} đã vừa kho`} onClose={() => setFix(null)}>
    <span className="small">Kho bếp có {g1(fr.have)} {u(fr)}, các phiếu đang giao {g1(ft)} {u(fr)}. Bớt cho vừa kho thì mới gửi được.</span>
    <div>{fixIds.map((o) => { const v = d[o]?.qty[fr.key] || 0; return <div key={o} className="row between" style={{ borderTop: line, padding: '10px 0', gap: 8 }}><Col><span className="strong">{name(o)}</span></Col>{fr.unit === 'ly' ? <MiniStep v={v} set={(n) => setQ(o, fr.key, n)} /> : <Num w={110} u={fr.unit} label={`Giao ${name(o)}`} v={txt[`${o}~${fr.key}`] ?? (v ? String(v).replace('.', ',') : '')} set={(z) => { setTxt({ ...txt, [`${o}~${fr.key}`]: z }); const n = numOf(z); if (!Number.isNaN(n)) setQ(o, fr.key, n || 0); }} />}</div>; })}
      <div className="row between" style={{ borderTop: line, padding: '10px 0 2px' }}><span className="strong">Tổng giao</span><b className="num" style={fo > 0 ? warnC : green}>{g1(ft)} / {g1(fr.have)} {u(fr)}</b></div></div>
    {fo > 0 && <span className="small" style={warnC}>Còn phải bớt {g1(fo)} {u(fr)}</span>}
    <button type="button" className="btn lg block" disabled={fo > 0} onClick={() => { const n = over.find((x) => x.row.key !== fr.key); setFix(n ? n.row.key : null); }}>{over.some((x) => x.row.key !== fr.key) ? 'Món tiếp theo' : 'Xong'}</button></Sheet>;

  // KG18, KG19: xem lại mọi chi nhánh
  if (view === 'xem') {
    const os = live, grid: CSSProperties = { display: 'grid', gridTemplateColumns: `minmax(92px,1fr) repeat(${os.length}, 46px) 48px 48px`, alignItems: 'center', columnGap: 2, minWidth: 92 + os.length * 48 + 100 };
    const used = rows.filter((r) => heldBy(d, r.key) > 0), cell = (t: ReactNode, c?: CSSProperties, k?: string) => <span key={k} className="small num" style={{ textAlign: 'right', ...c }}>{t}</span>;
    const gt: Record<GroupKey, string> = { cups: 'Ly đã chia', done: 'Nguyên liệu sẵn dùng', raw: 'Gốc, bột, syrup', pack: 'Vật tư' };
    return <div className="screen" key="xem"><Header title="Xem lại phiếu giao" sub={`${outlet.name} · ${dm(f.today)} · ${os.length} chi nhánh`} back={() => go('nhap')} /><main className="main no-nav with-bar">
      <Seg l={['Theo món', 'Theo chi nhánh']} on={by} set={setBy} />
      {by === 0 ? GROUPS.map((g) => { const l = used.filter((r) => r.g === g); return l.length > 0 && <Card key={g} t={gt[g]}><div style={{ overflowX: 'auto' }}><div style={{ ...grid, paddingBottom: 6, alignItems: 'end' }}><span />{[...os.map(name), 'Tổng', 'Kho'].map((x, i) => <span key={i} className={`xs ${i >= os.length ? 'strong' : 'muted'}`} style={{ textAlign: 'right', lineHeight: 1.2, overflowWrap: 'anywhere' }}>{x.replace(/^Quầy /, '').replace(/^Test - /, '')}</span>)}</div>
        {l.map((r) => { const t = heldBy(d, r.key), bad = t > r.have + 0.0005; return <button key={r.key} type="button" onClick={() => setFix(r.key)} style={{ ...plain, display: 'block', width: '100%', borderTop: line, padding: '9px 0' }}><span style={grid}><span className="strong small" style={{ lineHeight: 1.25 }}>{r.short}{r.note && <span className="xs muted" style={{ fontWeight: 400 }}> {r.note}</span>}</span>{os.map((o) => { const q = d[o].qty[r.key]; return cell(q ? g1(q) : '–', q ? undefined : { color: 'var(--ink-muted)' }, o); })}{cell(<b>{g1(t)}</b>, bad ? warnC : undefined)}{cell(g1(r.have), { color: 'var(--ink-muted)' })}</span>{bad && <b className="xs" style={warnC}>Thừa {g1(t - r.have)} {u(r)} so với kho</b>}</button>; })}</div></Card>; })
        : os.map((o) => <Card key={o} t={name(o)} r={<LinkBtn onClick={() => { setTo(o); go('nhap'); }}>Sửa</LinkBtn>} sub={sizeOf(rows, d[o].qty)}>{used.filter((r) => d[o].qty[r.key]).map((r) => <div key={r.key} className="row between small" style={{ padding: '4px 0', gap: 8 }}><span>{r.name}{r.note && <span className="muted"> {r.note}</span>}</span><b className="num" style={nw}>{g1(d[o].qty[r.key])} {u(r)}</b></div>)}</Card>)}
      </main><div className="bar no-nav">{err ? <span className="err">{err}</span> : <span className="small" style={over.length ? warnC : green}>{over.length ? `Còn ${over.length} loại giao nhiều hơn kho` : os.length > 1 ? `Kho đủ cho cả ${os.length} phiếu` : 'Kho đủ cho phiếu này'}</span>}<button type="button" className="btn lg block" disabled={busy || !os.length} onClick={send}>{busy ? 'Đang gửi…' : over.length ? 'Bớt món thừa' : `Gửi ${os.length} phiếu`}</button></div>{fixSheet}</div>;
  }

  // KG11, KG12, KG17: nhập một phiếu
  const on = (g: GroupKey) => rows.filter((r) => r.g === g && mine[r.key] > 0), gr = rows.filter((r) => r.g === grp), two = gr.some((r) => r.sub === 1 && (r.have > 0 || mine[r.key])) && grp !== 'pack', s = two ? sub : 0;
  const shown = gr.filter((r) => r.sub === s && (r.have > 0 || mine[r.key] > 0));
  const SUB: Record<GroupKey, string[]> = { cups: ['Sẵn dùng', 'Cấp đông'], done: ['Sẵn dùng', 'Cấp đông'], raw: ['Chưa chế biến', 'Đang ngâm'], pack: ['', ''] };
  const note = (r: Row) => { const q = mine[r.key] || 0, h = left(r), bad = q > h + 0.0005; return <>kho còn {g1(h)}{r.unit === 'cai' ? '' : ` ${u(r)}`}{bad && <b style={{ ...warnC, display: 'block' }}>Thừa {g1(q - h)} {u(r)} so với kho</b>}</>; };
  // Đếm cả các tab khác của phiếu đang mở, không chỉ tab đang xem
  const myOver = over.filter((x) => (mine[x.row.key] || 0) > 0).length, others = live.filter((o) => o !== to && live.includes(o));
  return (
    <div className="screen" key="nhap"><Header title="Phiếu giao mới" sub={`${outlet.name} · ${dm(f.today)}`} back="/giao-hang" /><main className="main no-nav with-bar">
      {tabs}{open && <span className="small muted">Kho có gì giao nấy, không so với kế hoạch {dm(open.for_date)} và không tính là đã giao cho kế hoạch.</span>}
      <button type="button" className="card row between" onClick={() => setSheet('to')} style={{ flexDirection: 'row', border: 0, font: 'inherit', cursor: 'pointer' }}><span className="strong">Giao cho</span><span className="row strong" style={{ ...green, gap: 6 }}>{name(to) || 'Chọn chi nhánh'}<Icon name="chev" size={16} style={{ transform: 'rotate(90deg)' }} /></span></button>
      {!open && to && <Kp t="Chưa có kế hoạch nấu-giao" s="Vẫn lập phiếu được, kho có gì thì giao nấy" b="Lập kế hoạch" onClick={() => nav('/bep/ke-hoach')} />}
      {to && <><div className="grid2">{GROUPS.map((g) => { const n = on(g), t = g === 'cups' ? `${n.reduce((a, r) => a + mine[r.key], 0)} ly` : `${n.length} loại`, has = rows.some((r) => r.g === g && r.have > 0); return <button key={g} type="button" aria-pressed={g === grp} onClick={() => { setGrp(g); setSub(0); }} style={{ ...plain, display: 'flex', flexDirection: 'column', gap: 1, padding: '9px 12px', minHeight: 56, borderRadius: 12, background: '#fff', border: g === grp ? '2px solid var(--brand)' : '1.5px solid var(--border)' }}><span className="strong" style={{ fontSize: 14.5, ...(g === grp ? green : {}) }}>{GROUP_TITLE[g]}</span><span className="xs num" style={n.length ? { ...green, fontWeight: 600 } : { color: 'var(--ink-muted)' }}>{n.length ? t : has ? 'chưa chọn' : 'kho chưa có'}</span></button>; })}</div>
        <Card t={{ cups: 'Ly đã chia trong kho bếp', done: 'Nguyên liệu sẵn dùng trong kho bếp', raw: 'Hàng gốc, bột trong kho bếp', pack: 'Vật tư trong kho bếp' }[grp]} sub={others.length ? 'Kho còn = kho bếp trừ phần trên các phiếu nháp khác' : undefined}>
          {two && <div style={{ paddingBottom: 8 }}><Seg l={SUB[grp]} on={s} set={setSub} /></div>}
          {shown.map((r) => r.unit === 'ly' ? <CupRow key={r.key} id={r.product_id!} name={r.name} s={note(r)} v={mine[r.key] || 0} set={(n) => setQ(to, r.key, n)} />
            : <div key={r.key} className="row between" style={{ borderTop: line, padding: '9px 0', gap: 10 }}><Col><span className="strong small">{r.name}{r.note && <span className="muted" style={{ fontWeight: 400 }}> {r.note}</span>}</span><span className="xs muted">{note(r)}</span></Col><Num w={110} whole={r.unit === 'cai'} u={r.unit} label={`Số lượng ${r.name}`} ph="0" v={txt[`${to}~${r.key}`] ?? (mine[r.key] ? String(mine[r.key]).replace('.', ',') : '')} set={(z) => { setTxt({ ...txt, [`${to}~${r.key}`]: z }); const n = numOf(z); setQ(to, r.key, Number.isNaN(n) ? 0 : n || 0); }} /></div>)}
          {!shown.length && <div style={{ borderTop: line, padding: '10px 0', display: 'flex', flexDirection: 'column', gap: 4 }}><span className="small muted">Kho bếp chưa có hàng nào ở nhóm này.</span>{(grp === 'cups' || grp === 'done') && <LinkBtn onClick={() => nav(`/bep/che-bien?buoc=${grp === 'cups' ? 'chia' : 'duoc'}`)}>{grp === 'cups' ? 'Mở Chia ly' : 'Mở Chế biến được'}</LinkBtn>}</div>}
        </Card><span className="small muted">Loại nào hết thì không hiện ở đây. Hàng thật vẫn còn thì Nhập hàng hoặc Kiểm kho trước.</span></>}
      </main>
      <div className="bar no-nav">{err ? <span className="err">{err}</span> : <span className="small" style={over.length ? warnC : { color: 'var(--ink-muted)' }}>{myOver ? `${myOver} loại ở phiếu này giao nhiều hơn kho` : over.length ? `${over.length} loại giao nhiều hơn kho ở phiếu khác` : [to && sizeOf(rows, mine) ? `${name(to)}: ${sizeOf(rows, mine)}` : '', others.length ? `${others.length} phiếu nháp khác` : ''].filter(Boolean).join(' · ') || 'Chưa chọn gì'}</span>}
        <button type="button" className="btn lg block" disabled={!live.length || badTxt} onClick={() => go('xem')}>Tiếp: xem lại {live.length > 1 ? `${live.length} phiếu` : 'phiếu'}</button></div>
      {sheet === 'to' && <Sheet t="Giao cho" onClose={() => setSheet(null)}>{f.outlets.map((o) => <Choice key={o.id} on={o.id === to} onClick={() => { setTo(o.id); setSub(0); setSheet(null); }} t={o.name} s={sizeOf(rows, d[o.id]?.qty || {}) ? `Phiếu nháp: ${sizeOf(rows, d[o.id].qty)}` : 'Chưa có phiếu nháp'} />)}{live.length > 0 && <LinkBtn onClick={async () => { setSheet(null); if (await confirmDialog({ title: 'Bỏ mọi phiếu nháp?', ok: 'Bỏ hết', danger: true })) { setD({}); setTxt({}); } }}>Bỏ mọi phiếu nháp</LinkBtn>}</Sheet>}
      {fixSheet}
    </div>);
}
