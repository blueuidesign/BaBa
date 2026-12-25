import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { useLoad } from '../../lib/data';
import { uuid } from '../../lib/format';
import { canCup, flowErrorText, hintOf, openPlan, rpcFlow, type Flow } from '../../lib/flow';
import { branchCheck, fetchRows, fillFromPlan, heldBy, overStock, planCheck, sizeOf, toLines, unitOf, type Drafts, type Row } from '../../lib/flowTransfer';
import { GROUP_TITLE, type GroupKey } from '../../lib/transfers';
import { Header, Icon, Loading, confirmDialog } from '../../components/ui';
import { MiniStep } from '../../components/WeighParts';
import { Card, Choice, Col, CupRow, Kp, LinkBtn, Num, Seg, Sheet, dm, g1, green, line, numOf, nw, plain, red, warnC } from '../../components/FlowBits';

/** Phiếu giao của bếp (KG11, KG12, KG17–KG20, CT06): nhiều phiếu một lượt, đối chiếu kho ngay lúc nhập, xem lại mọi chi nhánh rồi gửi một lần.
 * Tùng 25/12 17:58: hai cách, Theo kế hoạch (điền sẵn, đối chiếu cả hàng chi nhánh còn) hoặc Giao độc lập (không đối chiếu, không tính vào kế hoạch). */
const GROUPS: GroupKey[] = ['cups', 'done', 'raw', 'pack'];
type Mode = 'plan' | 'free';
const keyOf = (id: string, m: Mode) => `baba.phieu-nhap.${id}${m === 'free' ? '.rieng' : ''}`;

export default function FlowTransfer({ f, reload, share }: { f: Flow; reload: () => Promise<void>; share?: boolean }) {
  const { outlet, bump } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { data: rows, loading, error } = useLoad((oid) => fetchRows(f, oid), [f]);
  const open = openPlan(f), [mode, setMode] = useState<Mode>(() => (!open || (!share && params.get('kieu') === 'rieng') ? 'free' : 'plan')), [full, setFull] = useState(false);
  const plan = mode === 'plan' ? open : null, inPlan = new Set(plan?.cups.map((c) => c.outlet_id));
  const [to, setTo] = useState(() => params.get('den') || [...inPlan][0] || (f.outlets.length === 1 ? f.outlets[0].id : ''));
  const [grp, setGrp] = useState<GroupKey>(() => (params.get('nhom') as GroupKey) || 'cups');
  const [sub, setSub] = useState(0);
  const [d, setD] = useState<Drafts | null>(null);
  // Chưa ai sửa thì điền lại theo kho mới nhất mỗi lần mở (vừa chia ly xong là có ly); đã sửa hoặc đã bấm gửi thì giữ nguyên
  const [edited, setEdited] = useState(false);
  const [txt, setTxt] = useState<Record<string, string>>({});
  const [view, setView] = useState<'nhap' | 'chia' | 'xem'>(share ? 'chia' : 'nhap');
  const [by, setBy] = useState(0);
  const [sheet, setSheet] = useState<'to' | null>(null);
  const [fix, setFix] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = (id: string) => f.outlets.find((o) => o.id === id)?.name || '';

  const filled = (): Drafts => { const m = plan && rows ? fillFromPlan(f, plan, rows) : {}; return Object.fromEntries(Object.entries(m).map(([o, qty]) => [o, { qty, plan_id: plan!.id, client_id: uuid() }])); };
  // Bản nháp giữ trên máy trong ngày; phiếu theo kế hoạch khác thì điền lại
  useEffect(() => {
    if (!rows || d || !outlet) return;
    let old: { day: string; plan: string | null; d: Drafts; edited?: boolean } | null = null;
    try { old = JSON.parse(localStorage.getItem(keyOf(outlet.id, mode)) || 'null'); } catch { /* bỏ qua */ }
    const fresh = filled(), keep = !!old && !!old.edited && old.day === f.today && old.plan === (plan?.id || null) && Object.keys(old.d).length > 0, draft = keep ? old!.d : fresh;
    setEdited(keep);
    setD(draft);
    if (!params.get('nhom')) { const first = GROUPS.find((g) => rows.some((r) => r.g === g && ((draft[to]?.qty[r.key] || 0) > 0 || (!plan && r.have > 0)))); if (first) setGrp(first); }
  }, [rows, mode]);
  const swap = (m: Mode) => { if (m === mode) return; setMode(m); setD(null); setTxt({}); setErr(null); setFull(false); };
  useEffect(() => { if (d && outlet) try { localStorage.setItem(keyOf(outlet.id, mode), JSON.stringify({ day: f.today, plan: plan?.id || null, d, edited })); } catch { /* máy không cho lưu */ } }, [d, edited]);
  if (!outlet) return null;
  if (!rows || !d) return <div className="screen"><Header title="Phiếu giao mới" sub={outlet.name} back="/giao-hang" /><main className="main no-nav">{loading ? <Loading /> : <div className="alert error small">Chưa tải được kho: {error}</div>}</main></div>;

  const mine = d[to]?.qty || {};
  const setQ = (o: string, key: string, q: number) => { setErr(null); setEdited(true); setD((m) => { const cur = m![o] || { qty: {}, plan_id: null, client_id: uuid() }, qty = { ...cur.qty, [key]: q }; if (!(q > 0)) delete qty[key]; return { ...m!, [o]: { ...cur, qty } }; }); };
  const live = Object.entries(d).filter(([, x]) => Object.keys(x.qty).length > 0).map(([o]) => o).sort((a, b) => f.outlets.findIndex((x) => x.id === a) - f.outlets.findIndex((x) => x.id === b));
  const over = overStock(rows, d), left = (r: Row, o = to) => Math.max(0, r.have - heldBy(d, r.key, o));
  const planQty = (o: string, r: Row) => { if (!plan) return null; const a = r.key.startsWith('l|') ? plan.cups.find((c) => c.outlet_id === o && c.form === 'cup' && c.product_id === r.product_id)?.cups : plan.lines.find((l) => l.outlet_id === o && (r.key.startsWith('san|') ? l.raw_id === r.raw_id : !l.raw_id && r.key === `i|${l.item_id}`))?.qty; return a || null; };
  const u = (r: Row) => unitOf(r.unit);
  const go = (v: typeof view) => { setView(v); setErr(null); window.scrollTo(0, 0); };
  const badTxt = Object.entries(txt).some(([k, v]) => d[k.split('~')[0]] && Number.isNaN(numOf(v)));

  async function send() {
    if (over.length) return setFix(over[0].row.key);
    setBusy(true); setErr(null); setEdited(true);
    try {
      const r = await rpcFlow<{ transfers: { id: string }[] }>('fn_send_transfers', { from_outlet: outlet!.id, transfers: live.map((o) => ({ to_outlet: o, client_id: d![o].client_id, plan_id: d![o].plan_id, ...(open && mode === 'free' ? { solo: true } : {}), lines: toLines(rows!, d![o].qty) })) });
      try { localStorage.removeItem(keyOf(outlet!.id, mode)); } catch { /* bỏ qua */ }
      bump(); nav(plan ? `/bep/ke-hoach/hoan-thanh?phieu=${r.transfers.map((x) => x.id).join(',')}` : r.transfers.length === 1 ? `/giao-hang/${r.transfers[0].id}/soan` : '/giao-hang', { replace: true });
    } catch (e) { setErr(flowErrorText('Chưa gửi phiếu nào', e, 'Gửi')); if (hintOf(e) === 'OVER_STOCK') await reload(); }
    finally { setBusy(false); }
  }
  async function refill() { if (await confirmDialog({ title: 'Điền lại theo kế hoạch?', text: 'Số đang nhập ở mọi phiếu được thay bằng số theo kế hoạch.', ok: 'Điền lại', tone: 'info' })) { setD(filled()); setTxt({}); setEdited(false); } }

  // KG20: bớt số giao cho vừa kho
  const fr = fix ? rows.find((r) => r.key === fix) : null, ft = fr ? heldBy(d, fr.key) : 0, fo = fr ? Math.round((ft - fr.have) * 10) / 10 : 0;
  const fixIds = fr ? f.outlets.filter((o) => (d[o.id]?.qty[fr.key] || 0) > 0 || planQty(o.id, fr)).map((o) => o.id) : [];
  const fixSheet = fr && <Sheet t={fo > 0 ? `${fr.short} thừa ${g1(fo)} ${u(fr)}` : `${fr.short} đã vừa kho`} onClose={() => setFix(null)}>
    <span className="small">Kho bếp có {g1(fr.have)} {u(fr)}, các phiếu đang giao {g1(ft)} {u(fr)}. Bớt cho vừa kho thì mới gửi được.</span>
    <div>{fixIds.map((o) => { const v = d[o]?.qty[fr.key] || 0, pq = planQty(o, fr); return <div key={o} className="row between" style={{ borderTop: line, padding: '10px 0', gap: 8 }}><Col><span className="strong">{name(o)}</span>{pq && <span className="xs muted">Kế hoạch {g1(pq)} {u(fr)}</span>}</Col>{fr.unit === 'ly' ? <MiniStep v={v} set={(n) => setQ(o, fr.key, n)} /> : <Num w={110} u={fr.unit} label={`Giao ${name(o)}`} v={txt[`${o}~${fr.key}`] ?? (v ? String(v).replace('.', ',') : '')} set={(z) => { setTxt({ ...txt, [`${o}~${fr.key}`]: z }); const n = numOf(z); if (!Number.isNaN(n)) setQ(o, fr.key, n || 0); }} />}</div>; })}
      <div className="row between" style={{ borderTop: line, padding: '10px 0 2px' }}><span className="strong">Tổng giao</span><b className="num" style={fo > 0 ? warnC : green}>{g1(ft)} / {g1(fr.have)} {u(fr)}</b></div></div>
    {fo > 0 && <span className="small" style={warnC}>Còn phải bớt {g1(fo)} {u(fr)}</span>}
    <button type="button" className="btn lg block" disabled={fo > 0} onClick={() => { const n = over.find((x) => x.row.key !== fr.key); setFix(n ? n.row.key : null); }}>{over.some((x) => x.row.key !== fr.key) ? 'Món tiếp theo' : 'Xong'}</button></Sheet>;

  /** Đối chiếu một chi nhánh với kế hoạch: phiếu còn thiếu gì, và nguyên liệu kế hoạch không giao (bột, hàng dùng ngay) chi nhánh còn đủ không; loại đã nằm ở phần trên thì không nhắc lại. Chỉ nhắc, không chặn. */
  const check = (o: string, all: boolean) => {
    if (!plan || !inPlan.has(o)) return null;
    const a = planCheck(f, plan, o, rows, d), b = branchCheck(f, plan, o, rows, d).filter((x) => { const l = a.find((y) => y.key === x.key); return !l || (x.lack > 0.5 && l.lack <= 0.5); }), la = a.filter((x) => x.lack > 0.5), lb = b.filter((x) => x.lack > 0.5), pw = b.filter((x) => x.powder && x.lack <= 0.5);
    const more = (key: string, q: number, have: number, u2: string) => { const n = Math.min(q, Math.floor(have + 1e-6)), cur = d[o]?.qty[key] || 0; return n > 0 ? <LinkBtn onClick={() => { setQ(o, key, cur + n); setTxt((m) => { const z = { ...m }; delete z[`${o}~${key}`]; return z; }); }}>Thêm {g1(n)} {u2}</LinkBtn> : <span className="xs strong" style={red}>kho bếp hết</span>; };
    const l1 = (x: (typeof a)[number]) => <div key={x.key} className="row between" style={{ padding: '5px 0', gap: 8 }}><Col><span className="small strong">{x.name}</span><span className="xs muted">Kế hoạch {g1(x.plan)} {unitOf(x.unit)}{x.sent > 0 ? `, đã giao ${g1(x.sent)}` : ''}, phiếu này {g1(x.slip)}</span></Col>{x.lack > 0.5 ? <span style={{ textAlign: 'right' }}><b className="small" style={{ ...warnC, display: 'block', ...nw }}>thiếu {g1(x.lack)} {unitOf(x.unit)}</b>{x.have - x.slip > 0.5 || x.have < 0.5 ? more(x.key, x.lack, x.have - x.slip, unitOf(x.unit)) : <span className="xs strong" style={red}>kho bếp hết</span>}</span> : <b className="small" style={green}>đủ</b>}</div>;
    const l2 = (x: (typeof b)[number]) => <div key={x.id} className="row between" style={{ padding: '5px 0', gap: 8 }}><Col><span className="small strong">{x.name}</span><span className="xs muted">{x.need > 0 ? `Cần ${g1(x.need)} g, ` : ''}chi nhánh còn {g1(x.have)} g{x.coming > 0 ? `, nhận thêm ${g1(x.coming)} g` : ''}{x.powder && !x.need ? '. Ly đong sẵn đã có bột' : ''}</span></Col>{x.lack > 0.5 ? <span style={{ textAlign: 'right' }}><b className="small" style={{ ...warnC, display: 'block', ...nw }}>thiếu {g1(x.lack)} g</b>{more(x.key, x.lack, x.kitchen, 'g')}</span> : <b className="small" style={{ ...green, ...nw }}>{x.powder ? `đủ ${g1(x.cups)} ly` : 'đủ'}</b>}</div>;
    const ha = all ? a : la, hb = all ? b : [...lb, ...pw];
    return <>
      <div className="row between" style={{ gap: 8, borderTop: line, padding: '9px 0 4px' }}><span className="small">Phiếu so với kế hoạch</span><b className="small" style={la.length ? warnC : green}>{la.length ? `còn thiếu ${la.length} loại` : 'đủ'}</b></div>{ha.map(l1)}
      {b.length > 0 && <><div className="row between" style={{ gap: 8, borderTop: line, padding: '9px 0 4px', marginTop: 4 }}><span className="small">Nguyên liệu khác ở {name(o)}</span><b className="small" style={{ ...(lb.length ? warnC : green), ...nw }}>{lb.length ? `thiếu ${lb.length} loại` : 'đủ'}</b></div>{hb.map(l2)}</>}
    </>;
  };

  // CT06: chia ly cho chi nhánh, từng món
  if (view === 'chia') {
    const os = f.outlets.filter((o) => plan?.cups.some((c) => c.outlet_id === o.id && c.form === 'cup')), list = rows.filter((r) => r.g === 'cups' && r.sub === 0 && (r.have > 0 || heldBy(d, r.key) > 0) && f.outlets.some((o) => canCup(f, o, f.products.find((p) => p.id === r.product_id)!)));
    const info = list.map((r) => { const need = os.reduce((a, o) => a + (planQty(o.id, r) || 0), 0), sent = plan ? plan.sent.filter((s) => s.product_id === r.product_id).reduce((a, s) => a + s.qty, 0) : 0; return { r, extra: r.have - Math.max(0, need - sent), total: heldBy(d, r.key) }; });
    const more = info.filter((x) => x.extra > 0), less = info.filter((x) => x.extra < 0), same = info.filter((x) => x.extra === 0);
    const row = ({ r, extra, total }: (typeof info)[number]) => <div key={r.key} style={{ padding: '9px 0', borderTop: line, display: 'flex', flexDirection: 'column', gap: 6 }}><div className="row between" style={{ gap: 8 }}><span className="strong small">{r.name}</span><span className="xs muted" style={nw}>Có {r.have} ly{extra > 0 ? <b style={warnC}>, dư {extra}</b> : extra < 0 ? <b style={warnC}>, thiếu {-extra}</b> : ''}</span></div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>{os.filter((o) => (d[o.id]?.qty[r.key] || 0) > 0 || canCup(f, o, f.products.find((p) => p.id === r.product_id)!)).map((o) => <MiniStep key={o.id} label={o.name} v={d[o.id]?.qty[r.key] || 0} set={(n) => setQ(o.id, r.key, n)} />)}<span className="xs grow" style={{ textAlign: 'right', alignSelf: 'flex-end', ...(total > r.have ? warnC : { color: 'var(--ink-muted)' }) }}>{total > r.have ? `quá kho ${total - r.have} ly` : r.have - total ? `giữ ở bếp ${r.have - total}` : 'chia hết'}</span></div></div>;
    return <div className="screen" key="chia"><Header title="Chia cho chi nhánh" sub={plan ? `Kế hoạch nấu-giao ${dm(plan.for_date)}` : outlet.name} back="/" /><main className="main no-nav with-bar">
      {!list.length && <Kp t="Kho chưa có ly nào đã chia" s="Chia ly ở Chế biến trước, hoặc giao theo gam đã nấu, hàng gốc." b="Mở Chế biến" onClick={() => nav('/bep/che-bien?buoc=chia')} />}
      {more.length > 0 && <Card t="Chia được nhiều hơn phần còn phải giao" sub="App chia phần dư theo tỷ lệ kế hoạch. Muốn giữ lại bếp thì bớt số ly đi.">{more.map(row)}</Card>}
      {less.length > 0 && <Card t="Chưa đủ kế hoạch" sub="App chia theo tỷ lệ kế hoạch.">{less.map(row)}</Card>}
      {same.length > 0 && <Card t="Đúng kế hoạch">{same.map(row)}</Card>}</main>
      <div className="bar no-nav"><span className="small muted">{os.map((o) => `${o.name} ${rows.filter((r) => r.g === 'cups').reduce((a, r) => a + (d[o.id]?.qty[r.key] || 0), 0)} ly`).join(', ')}</span><button type="button" className="btn lg block" onClick={() => go(live.length ? 'xem' : 'nhap')}>{live.length ? `Tiếp: xem lại ${live.length} phiếu` : 'Lập phiếu giao'}</button><LinkBtn onClick={() => go('nhap')} style={{ alignSelf: 'center' }}>Thêm hàng gốc, vật tư</LinkBtn></div></div>;
  }

  // KG18, KG19: xem lại mọi chi nhánh
  if (view === 'xem') {
    const os = live, grid: CSSProperties = { display: 'grid', gridTemplateColumns: `minmax(92px,1fr) repeat(${os.length}, 46px) 48px 48px`, alignItems: 'center', columnGap: 2, minWidth: 92 + os.length * 48 + 100 };
    const used = rows.filter((r) => heldBy(d, r.key) > 0), cell = (t: ReactNode, c?: CSSProperties, k?: string) => <span key={k} className="small num" style={{ textAlign: 'right', ...c }}>{t}</span>;
    const gt: Record<GroupKey, string> = { cups: 'Ly đã chia', done: 'Gam đã nấu', raw: 'Gốc, bột, syrup', pack: 'Vật tư' };
    return <div className="screen" key="xem"><Header title="Xem lại phiếu giao" sub={`${outlet.name} · ${dm(f.today)} · ${os.length} chi nhánh`} back={() => go('nhap')} /><main className="main no-nav with-bar">
      <Seg l={['Theo món', 'Theo chi nhánh']} on={by} set={setBy} />
      {by === 0 ? GROUPS.map((g) => { const l = used.filter((r) => r.g === g); return l.length > 0 && <Card key={g} t={gt[g]}><div style={{ overflowX: 'auto' }}><div style={{ ...grid, paddingBottom: 6, alignItems: 'end' }}><span />{[...os.map(name), 'Tổng', 'Kho'].map((x, i) => <span key={i} className={`xs ${i >= os.length ? 'strong' : 'muted'}`} style={{ textAlign: 'right', lineHeight: 1.2, overflowWrap: 'anywhere' }}>{x.replace(/^Quầy /, '').replace(/^Test - /, '')}</span>)}</div>
        {l.map((r) => { const t = heldBy(d, r.key), bad = t > r.have + 0.0005; return <button key={r.key} type="button" onClick={() => setFix(r.key)} style={{ ...plain, display: 'block', width: '100%', borderTop: line, padding: '9px 0' }}><span style={grid}><span className="strong small" style={{ lineHeight: 1.25 }}>{r.short}{r.note && <span className="xs muted" style={{ fontWeight: 400 }}> {r.note}</span>}</span>{os.map((o) => { const q = d[o].qty[r.key]; return cell(q ? g1(q) : '–', q ? undefined : { color: 'var(--ink-muted)' }, o); })}{cell(<b>{g1(t)}</b>, bad ? warnC : undefined)}{cell(g1(r.have), { color: 'var(--ink-muted)' })}</span>{bad && <b className="xs" style={warnC}>Thừa {g1(t - r.have)} {u(r)} so với kho</b>}</button>; })}</div></Card>; })
        : os.map((o) => <Card key={o} t={name(o)} r={<LinkBtn onClick={() => { setTo(o); go('nhap'); }}>Sửa</LinkBtn>} sub={sizeOf(rows, d[o].qty)}>{used.filter((r) => d[o].qty[r.key]).map((r) => <div key={r.key} className="row between small" style={{ padding: '4px 0', gap: 8 }}><span>{r.name}{r.note && <span className="muted"> {r.note}</span>}</span><b className="num" style={nw}>{g1(d[o].qty[r.key])} {u(r)}</b></div>)}</Card>)}
      {plan && f.outlets.filter((o) => inPlan.has(o.id)).map((o) => <Card key={`dc-${o.id}`} t={`${o.name}: đối chiếu kế hoạch`}>{check(o.id, false)}</Card>)}
      </main><div className="bar no-nav">{err ? <span className="err">{err}</span> : <span className="small" style={over.length ? warnC : green}>{over.length ? `Còn ${over.length} loại giao nhiều hơn kho` : os.length > 1 ? `Kho đủ cho cả ${os.length} phiếu` : 'Kho đủ cho phiếu này'}</span>}<button type="button" className="btn lg block" disabled={busy || !os.length} onClick={send}>{busy ? 'Đang gửi…' : over.length ? 'Bớt món thừa' : `Gửi ${os.length} phiếu`}</button></div>{fixSheet}</div>;
  }

  // KG11, KG12, KG17: nhập một phiếu
  const on = (g: GroupKey) => rows.filter((r) => r.g === g && mine[r.key] > 0), gr = rows.filter((r) => r.g === grp), two = gr.some((r) => r.sub === 1 && (r.have > 0 || mine[r.key])) && grp !== 'pack', s = two ? sub : 0;
  const shown = gr.filter((r) => r.sub === s && (r.have > 0 || mine[r.key] > 0));
  const SUB: Record<GroupKey, string[]> = { cups: ['Sẵn dùng', 'Cấp đông'], done: ['Sẵn dùng', 'Cấp đông'], raw: ['Chưa chế biến', 'Đang ngâm'], pack: ['', ''] };
  const note = (r: Row) => { const p = planQty(to, r), q = mine[r.key] || 0, h = left(r), bad = q > h + 0.0005; return <>{p ? `Kế hoạch ${g1(p)}${q > p ? `, dư ${g1(q - p)}` : ''} · ` : ''}kho còn {g1(h)}{r.unit === 'cai' ? '' : ` ${u(r)}`}{bad && <b style={{ ...warnC, display: 'block' }}>Thừa {g1(q - h)} {u(r)} so với kho</b>}</>; };
  // Đếm cả các tab khác của phiếu đang mở, không chỉ tab đang xem
  const myOver = over.filter((x) => (mine[x.row.key] || 0) > 0).length, others = live.filter((o) => o !== to && live.includes(o));
  return (
    <div className="screen" key="nhap"><Header title="Phiếu giao mới" sub={`${outlet.name} · ${dm(f.today)}`} back="/giao-hang" /><main className="main no-nav with-bar">
      <button type="button" className="card row between" onClick={() => setSheet('to')} style={{ flexDirection: 'row', border: 0, font: 'inherit', cursor: 'pointer' }}><span className="strong">Giao cho</span><span className="row strong" style={{ ...green, gap: 6 }}>{name(to) || 'Chọn chi nhánh'}<Icon name="chev" size={16} style={{ transform: 'rotate(90deg)' }} /></span></button>
      {open && <><Seg l={['Theo kế hoạch', 'Giao độc lập']} on={mode === 'plan' ? 0 : 1} set={(i) => swap(i ? 'free' : 'plan')} />{mode === 'free' && <span className="small muted">Kho có gì giao nấy, không so với kế hoạch {dm(open.for_date)} và không tính là đã giao cho kế hoạch.</span>}</>}
      {to && plan && inPlan.has(to) && <Card t={`Đối chiếu kế hoạch ${dm(plan.for_date)}`} r={<LinkBtn onClick={() => setFull(!full)}>{full ? 'Thu gọn' : 'Xem hết'}</LinkBtn>}>{check(to, full)}{edited && <LinkBtn onClick={refill}>Điền lại theo kế hoạch</LinkBtn>}</Card>}
      {to && plan && !inPlan.has(to) && <Kp t={`${name(to)} không có trong kế hoạch ${dm(plan.for_date)}`} s="Vẫn giao được, chọn Giao độc lập" b="Giao độc lập" onClick={() => swap('free')} />}
      {!open && to && <Kp t="Chưa có kế hoạch nấu-giao" s="Vẫn lập phiếu được, kho có gì thì giao nấy" b="Lập kế hoạch" onClick={() => nav('/bep/ke-hoach')} />}
      {to && <><div className="grid2">{GROUPS.map((g) => { const n = on(g), t = g === 'cups' ? `${n.reduce((a, r) => a + mine[r.key], 0)} ly` : `${n.length} loại`, has = rows.some((r) => r.g === g && r.have > 0); return <button key={g} type="button" aria-pressed={g === grp} onClick={() => { setGrp(g); setSub(0); }} style={{ ...plain, display: 'flex', flexDirection: 'column', gap: 1, padding: '9px 12px', minHeight: 56, borderRadius: 12, background: '#fff', border: g === grp ? '2px solid var(--brand)' : '1.5px solid var(--border)' }}><span className="strong" style={{ fontSize: 14.5, ...(g === grp ? green : {}) }}>{GROUP_TITLE[g]}</span><span className="xs num" style={n.length ? { ...green, fontWeight: 600 } : { color: 'var(--ink-muted)' }}>{n.length ? t : has ? 'chưa chọn' : 'kho chưa có'}</span></button>; })}</div>
        <Card t={{ cups: 'Ly đã chia trong kho bếp', done: 'Đồ đã nấu trong kho bếp', raw: 'Hàng gốc, bột trong kho bếp', pack: 'Vật tư trong kho bếp' }[grp]} sub={others.length ? 'Kho còn = kho bếp trừ phần trên các phiếu nháp khác' : undefined}>
          {two && <div style={{ paddingBottom: 8 }}><Seg l={SUB[grp]} on={s} set={setSub} /></div>}
          {shown.map((r) => r.unit === 'ly' ? <CupRow key={r.key} id={r.product_id!} name={r.name} s={note(r)} v={mine[r.key] || 0} set={(n) => setQ(to, r.key, n)} />
            : <div key={r.key} className="row between" style={{ borderTop: line, padding: '9px 0', gap: 10 }}><Col><span className="strong small">{r.name}{r.note && <span className="muted" style={{ fontWeight: 400 }}> {r.note}</span>}</span><span className="xs muted">{note(r)}</span></Col><Num w={110} whole={r.unit === 'cai'} u={r.unit} label={`Số lượng ${r.name}`} ph="0" v={txt[`${to}~${r.key}`] ?? (mine[r.key] ? String(mine[r.key]).replace('.', ',') : '')} set={(z) => { setTxt({ ...txt, [`${to}~${r.key}`]: z }); const n = numOf(z); setQ(to, r.key, Number.isNaN(n) ? 0 : n || 0); }} /></div>)}
          {!shown.length && <div style={{ borderTop: line, padding: '10px 0', display: 'flex', flexDirection: 'column', gap: 4 }}><span className="small muted">Kho bếp chưa có hàng nào ở nhóm này.</span>{(grp === 'cups' || grp === 'done') && <LinkBtn onClick={() => nav(`/bep/che-bien?buoc=${grp === 'cups' ? 'chia' : 'nau'}`)}>{grp === 'cups' ? 'Mở Chia ly' : 'Mở Nấu'}</LinkBtn>}</div>}
        </Card><span className="small muted">Loại nào hết thì không hiện ở đây. Hàng thật vẫn còn thì Nhập hàng hoặc Kiểm kho trước.</span></>}
      </main>
      <div className="bar no-nav">{err ? <span className="err">{err}</span> : <span className="small" style={over.length ? warnC : { color: 'var(--ink-muted)' }}>{myOver ? `${myOver} loại ở phiếu này giao nhiều hơn kho` : over.length ? `${over.length} loại giao nhiều hơn kho ở phiếu khác` : [to && sizeOf(rows, mine) ? `${name(to)}: ${sizeOf(rows, mine)}` : '', others.length ? `${others.length} phiếu nháp khác` : ''].filter(Boolean).join(' · ') || 'Chưa chọn gì'}</span>}
        <button type="button" className="btn lg block" disabled={!live.length || badTxt} onClick={() => go('xem')}>Tiếp: xem lại {live.length > 1 ? `${live.length} phiếu` : 'phiếu'}</button></div>
      {sheet === 'to' && <Sheet t="Giao cho" onClose={() => setSheet(null)}>{f.outlets.map((o) => <Choice key={o.id} on={o.id === to} onClick={() => { setTo(o.id); setSub(0); setSheet(null); }} t={o.name} s={sizeOf(rows, d[o.id]?.qty || {}) ? `Phiếu nháp: ${sizeOf(rows, d[o.id].qty)}` : inPlan.has(o.id) ? 'Có trong kế hoạch' : 'Chưa có phiếu nháp'} />)}{live.length > 0 && <LinkBtn onClick={async () => { setSheet(null); if (await confirmDialog({ title: 'Bỏ mọi phiếu nháp?', ok: 'Bỏ hết', danger: true })) { setEdited(true); setD({}); setTxt({}); } }}>Bỏ mọi phiếu nháp</LinkBtn>}</Sheet>}
      {fixSheet}
    </div>);
}
