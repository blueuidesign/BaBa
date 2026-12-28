import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { useLoad } from '../../lib/data';
import { uuid } from '../../lib/format';
import { flowErrorText, hintOf, keptFor, openPlan, rpcFlow, type Flow, type FlowPlan } from '../../lib/flow';
import { asDrafts, atBranch, cupCheck, dryNeeds, fetchRows, heldBy, kitchenGap, noEdit, overStock, packLack, planOutlets, planSlips, toLines, unitOf, type Row, type SlipEdit } from '../../lib/flowTransfer';
import { Header, Icon, Loading, confirmDialog } from '../../components/ui';
import { MiniStep } from '../../components/WeighParts';
import { Card, Kp, LinkBtn, Num, Seg, Sheet, dm, g1, green, line, numOf, nw, plain, red, warnC } from '../../components/FlowBits';

/**
 * Phiếu giao theo kế hoạch nấu-giao (Tùng 28/12 11:49, 14:36; PG36–PG39): app điền sẵn cho mọi chi nhánh, ly đã đong ở Chế biến thì giao ly, còn lại giao nguyên liệu.
 * Dòng nào cũng đổi được số lượng, thêm được mọi hàng bếp đang có. Mở từ việc Soạn hàng, giao; phiếu tạo ở màn Giao hàng luôn là giao độc lập (FlowTransfer).
 */
type Saved = { day: string; plan: string; e: SlipEdit; ids: Record<string, string> };
export default function PlanSlipPage({ f, reload }: { f: Flow; reload: () => Promise<void> }) {
  const { outlet } = useApp();
  const nav = useNavigate();
  const plan = openPlan(f), { data: rows, loading, error } = useLoad((oid) => fetchRows(f, oid), [f]);
  if (!outlet) return null;
  if (!plan || !rows) return <div className="screen"><Header title="Giao theo kế hoạch" sub={outlet.name} back="/" /><main className="main no-nav">{!plan ? <><Card t="Không có kế hoạch đang chạy" sub="Lập kế hoạch nấu-giao trước, hoặc tạo phiếu giao độc lập." /><button type="button" className="btn lg block" onClick={() => nav('/bep/ke-hoach')}>Lập kế hoạch</button><LinkBtn onClick={() => nav('/giao-hang/moi')} style={{ alignSelf: 'center' }}>Tạo phiếu giao độc lập</LinkBtn></> : loading ? <Loading /> : <div className="alert error small">Chưa tải được kho: {error}</div>}</main></div>;
  return <PlanSlip key={plan.id} {...{ f, plan, rows, reload }} />;
}

const ADD = ['Vật tư', 'Bột, hàng tươi', 'Nguyên liệu', 'Ly đong sẵn'];
function PlanSlip({ f, plan, rows, reload }: { f: Flow; plan: FlowPlan; rows: Row[]; reload: () => Promise<void> }) {
  const { outlet, bump } = useApp();
  const nav = useNavigate();
  const key = `baba.phieu-theo-kh.${outlet!.id}`;
  const [{ e, ids }, setS] = useState<{ e: SlipEdit; ids: Record<string, string> }>(() => {
    const fresh = Object.fromEntries(f.outlets.map((x) => [x.id, uuid()]));
    try { const o: Saved | null = JSON.parse(localStorage.getItem(key) || 'null'); if (o && o.day === f.today && o.plan === plan.id) return { e: o.e, ids: { ...fresh, ...o.ids } }; } catch { /* bỏ qua */ }
    return { e: noEdit(), ids: fresh };
  });
  const os = f.outlets.filter((o) => planOutlets(plan).includes(o.id));
  const [at, setAt] = useState(os[0]?.id || '');
  const [txt, setTxt] = useState<Record<string, string>>({});
  const [add, setAdd] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify({ day: f.today, plan: plan.id, e, ids } satisfies Saved)); } catch { /* máy không cho lưu */ } }, [e, ids]);
  const setE = (fn: (x: SlipEdit) => SlipEdit) => { setErr(null); setS((s) => ({ ...s, e: fn(s.e) })); };

  const { d, need, base, gap } = useMemo(() => { const z = planSlips(f, plan, rows, e); const dr = asDrafts(plan, z.d, ids); return { d: dr, need: z.need, base: planSlips(f, plan, rows, { ...e, qty: {} }).d, gap: kitchenGap(rows, planSlips(f, plan, rows, { ...e, skip: {} }).need, dr) }; }, [f, plan, rows, e, ids]);
  const info = useMemo(() => Object.fromEntries(os.map((o) => [o.id, { c: cupCheck(f, plan, o.id, rows, d), packs: packLack(f, plan, o.id, rows, d) }])), [d]);
  // Số ly mỗi nơi làm được khi chưa có phiếu này: hàng chi nhánh đang có và hàng đã giao trước
  const before = useMemo(() => Object.fromEntries(os.map((o) => [o.id, cupCheck(f, plan, o.id, rows, {}).rows])), [f, plan, rows]);
  const live = os.filter((o) => Object.values(d[o.id]?.qty || {}).some((q) => q > 0)), over = overStock(rows, d);
  const lackOf = (o: string) => info[o].c.rows.reduce((a, x) => a + Math.max(0, -x.diff), 0), lack = os.reduce((a, o) => a + lackOf(o.id), 0), all = plan.cups.reduce((a, c) => a + c.cups, 0);
  const u = (r: Row) => unitOf(r.unit), short = (n: string) => n.replace(/^Quầy /, '').replace(/^Test - /, '');
  const badTxt = Object.values(txt).some((v) => Number.isNaN(numOf(v)));
  const drop = <T,>(m: Record<string, T>, k: string) => Object.fromEntries(Object.entries(m).filter(([x]) => x !== k));
  const doing = (id?: string) => !!id && (f.cooking.some((x) => x.raw_id === id) || (f.items.find((i) => i.id === id)?.soaked || 0) > 0.5);

  const o = os.find((x) => x.id === at) || os[0], off = !!o && e.skip[o.id], qty = (o && d[o.id]?.qty) || {}, mine = (o && e.qty[o.id]) || {}, want = (o && need[o.id]) || {};
  const setQ = (k: string, q: number | null) => setE((x) => ({ ...x, qty: { ...x.qty, [o.id]: q == null ? drop(x.qty[o.id] || {}, k) : { ...x.qty[o.id], [k]: q } } }));
  const dry = o && !off ? dryNeeds(f, plan, rows, d, o.id) : [];
  const site = o && !off ? atBranch(f, plan, o.id) : {};
  const other = (r: Row) => f.others.some((x) => r.key === `i|${x.id}`), inPlan = (r: Row) => want[r.key] > 0 || !!site[r.key] || dry.some((x) => x.key === r.key);
  const shown = rows.filter((r) => qty[r.key] > 0 || mine[r.key] != null || inPlan(r));
  const groups: [string, string, Row[]][] = [
    ['Ly đong sẵn', 'Ly đã chia ở Chế biến', shown.filter((r) => r.g === 'cups')],
    ['Nguyên liệu', 'Phần chưa đong thành ly, giao để chi nhánh tự pha', shown.filter((r) => r.g === 'done')],
    ['Bột, thanh long, đậu phộng', 'Không cần nấu, chọn có giao không', shown.filter((r) => r.g === 'raw')],
    ['Vật tư', '', shown.filter((r) => r.g === 'pack')]];

  /** Một dòng phiếu: số lượng đổi được, dưới tên ghi cần bao nhiêu, kho có bao nhiêu. */
  const rowOf = (r: Row) => {
    const v = qty[r.key] || 0, k = `${o.id}~${r.key}`, n = want[r.key] || 0, q = dry.find((x) => x.key === r.key), held = heldBy(d, r.key, o.id), bad = over.some((x) => x.row.key === r.key), miss = Math.max(0, n - v);
    const sug = q ? q.q : base[o.id]?.[r.key] || 0, plus = !inPlan(r), clear = () => setTxt((m) => drop(m, k));
    const set = (z: string) => { setTxt((m) => ({ ...m, [k]: z })); const x = numOf(z); if (!Number.isNaN(x)) setQ(r.key, x || 0); };
    const kept = r.product_id && !r.sub ? keptFor(plan, o.id, r.product_id) : 0, z = gap[r.key], many = os.length > 1 && !!z && z.need > n + 0.5, goal = plan.cups.find((c) => c.outlet_id === o.id && c.product_id === r.product_id)?.cups || 0;
    const why = q ? (q.lack ? `Chi nhánh thiếu ${g1(q.lack)} ${u(r)}` : 'Đã chọn giao kèm trong kế hoạch') : plus ? 'Thêm ngoài kế hoạch' : kept ? `Đã đong ${kept} ly, ${goal ? `kế hoạch ${goal}` : 'ngoài kế hoạch'}` : site[r.key] && !n ? 'Không cần giao thêm' : `Cần ${g1(n)} ${u(r)}${many ? `, cả kế hoạch ${g1(z.need)}` : ''}`;
    return <div key={r.key} style={{ borderTop: line, padding: '9px 0' }}><div className="row between" style={{ gap: 8 }}><span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}><span className="strong small">{r.name}{r.note === 'cấp đông' || r.sub ? <span className="muted" style={{ fontWeight: 400 }}> {r.note}</span> : ''}</span><span className="xs muted">{why} · {r.have ? `bếp có ${g1(r.have)}${r.unit === 'g' ? ' g' : ''}` : 'kho bếp hết'}</span></span>
      {r.unit === 'ly' ? <MiniStep v={v} set={(x) => setQ(r.key, Math.max(0, x))} /> : <Num w={104} whole={r.unit === 'cai'} u={r.unit} label={`Số lượng ${r.name}`} ph="0" v={txt[k] ?? (v ? String(v).replace('.', ',') : '')} set={set} />}
      {plus && <button type="button" className="icon-btn" aria-label={`Bỏ ${r.name}`} onClick={() => { clear(); setQ(r.key, null); }}><Icon name="x" size={18} /></button>}</div>
      {bad ? <b className="xs" style={red} role="alert">Bếp chỉ có {g1(r.have)} {u(r)}{held ? `, nơi khác đang nhận ${g1(held)}` : ''}</b> : z && !q && z.lack > 0.5 && miss > 0.5 ? <b className="xs" style={red}>Bếp thiếu {g1(z.lack)} {u(r)}{many ? ' cho cả kế hoạch' : ''}{doing(r.raw_id) ? ', đang làm chưa cân' : ''}</b> : z && !q && z.left > 0 ? <span className="row" style={{ gap: 12, flexWrap: 'wrap' }}><b className="xs" style={warnC}>Giao xong bếp còn dư {g1(z.left)} {u(r)}</b><LinkBtn label={`Giao luôn ${g1(z.left)} ${u(r)} ${r.name} còn dư`} onClick={() => { clear(); setQ(r.key, Math.round((v + z.left) * 10) / 10); }}>Giao luôn</LinkBtn></span> : null}
      {site[r.key] && !n && <span className="xs muted" style={{ display: 'block' }}>Chi nhánh còn {g1(site[r.key].have)} {u(r)}, kế hoạch cần {g1(site[r.key].need)} {u(r)}</span>}
      {!plus && sug > 0 && v !== sug && (q || mine[r.key] != null) && <div><LinkBtn label={`Điền ${r.name} ${g1(sug)}`} onClick={() => { clear(); setQ(r.key, q ? sug : null); }}>{q ? `Giao ${g1(sug)} ${u(r)}` : `Về số app điền: ${g1(sug)} ${u(r)}`}</LinkBtn></div>}</div>;
  };

  async function send() {
    const wait = os.filter((x) => e.skip[x.id]).map((x) => x.name);
    if ((lack > 0 || wait.length) && !(await confirmDialog({ title: `Gửi ${live.length} phiếu?`, text: `${lack ? `Còn thiếu ${lack} ly so với kế hoạch. ` : ''}${wait.length ? `${wait.join(', ')} chưa giao lần này. ` : ''}Kế hoạch vẫn mở, giao tiếp phần còn thiếu sau được.`, ok: 'Gửi', tone: 'info' }))) return;
    setBusy(true); setErr(null);
    try {
      const r = await rpcFlow<{ transfers: { id: string }[] }>('fn_send_transfers', { from_outlet: outlet!.id, transfers: live.map((x) => ({ to_outlet: x.id, client_id: ids[x.id], plan_id: plan.id, lines: toLines(rows, d[x.id].qty) })) });
      try { localStorage.removeItem(key); } catch { /* bỏ qua */ }
      bump(); nav(`/bep/ke-hoach/hoan-thanh?phieu=${r.transfers.map((x) => x.id).join(',')}`, { replace: true });
    } catch (x) { setErr(flowErrorText('Chưa gửi phiếu nào', x, 'Gửi')); if (hintOf(x) === 'OVER_STOCK') await reload(); }
    finally { setBusy(false); }
  }

  const cols = { display: 'grid', gridTemplateColumns: `minmax(96px,1fr) repeat(${os.length}, minmax(52px,64px))`, columnGap: 6, alignItems: 'center', minWidth: 96 + os.length * 58 } as const;
  const cups = f.products.filter((p) => os.some((x) => info[x.id].c.rows.some((c) => c.id === p.id)));
  const done = !lack && !live.length && os.every((x) => !info[x.id].packs.length);
  // Danh sách thêm hàng: loại không cần nấu mà kho hết vẫn hiện để biết là hết
  const pool = add == null ? [] : rows.filter((r) => !shown.includes(r) && [r.g === 'pack', r.g === 'raw' && other(r), r.g === 'done' || (r.g === 'raw' && !other(r)), r.g === 'cups'][add] && (r.have > 0 || other(r)));
  return <div className="screen"><Header title="Giao theo kế hoạch" sub={`${outlet!.name} · Kế hoạch ${dm(plan.for_date)}`} back="/" /><main className="main no-nav with-bar">
    {done && <Kp t={`Đã giao đủ kế hoạch ${dm(plan.for_date)}`} s="Bấm Hoàn thành để kết thúc kế hoạch này" b="Hoàn thành" onClick={() => nav('/bep/ke-hoach/hoan-thanh')} />}
    <Card t={`Kế hoạch ${all} ly`} r={<b className="small" style={{ ...(lack ? red : green), ...nw }}>{lack ? `thiếu ${lack} ly` : 'đủ kế hoạch'}</b>} sub="Số ly mỗi nơi bán được sau phiếu này, gồm phần đã có"><div style={{ overflowX: 'auto' }}>
      <div className="xs muted" style={{ ...cols, alignItems: 'end', paddingBottom: 6 }}><span />{os.map((x) => <span key={x.id} style={{ textAlign: 'right', lineHeight: 1.2, overflowWrap: 'anywhere' }}>{short(x.name)}</span>)}</div>
      {cups.map((p) => <div key={p.id} style={{ ...cols, borderTop: line, padding: '7px 0' }}><span className="small strong" style={{ lineHeight: 1.25 }}>{p.short}</span>{os.map((x) => { const c = info[x.id].c.rows.find((z) => z.id === p.id), w = before[x.id].find((z) => z.id === p.id), had = c && w ? Math.min(c.cup + c.made, w.cup + w.made) : 0; return <span key={x.id} className="small num" style={{ textAlign: 'right', ...nw }}>{c ? <><b style={c.diff < 0 ? red : c.diff > 0 ? warnC : green}>{c.cup + c.made}</b>/{c.plan}</> : '–'}{had > 0 && <span className="xs muted" style={{ display: 'block' }}>đã có {had}</span>}</span>; })}</div>)}</div></Card>
    {os.length > 1 && <div role="group" aria-label="Phiếu của chi nhánh" style={{ display: 'flex', borderBottom: line }}>{os.map((x) => { const on = x.id === o.id, n = lackOf(x.id), bad = over.some((z) => d[x.id]?.qty[z.row.key] > 0); return <button key={x.id} type="button" aria-pressed={on} onClick={() => setAt(x.id)} style={{ ...plain, flex: 1, minWidth: 0, textAlign: 'center', padding: '4px 2px 9px', marginBottom: -1, borderBottom: `2.5px solid ${on ? 'var(--brand)' : 'transparent'}`, display: 'flex', flexDirection: 'column' }}><span className={`small ${on ? 'strong' : 'muted'}`} style={{ ...(on ? green : {}), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.name}</span><span className="xs" style={e.skip[x.id] ? { color: 'var(--ink-muted)' } : bad || n ? red : green}>{e.skip[x.id] ? 'chưa giao' : bad ? 'quá kho' : n ? `thiếu ${n} ly` : 'đủ'}</span></button>; })}</div>}
    {o && off && <Card t={`Lần này chưa giao cho ${o.name}`} sub="Kế hoạch vẫn mở, giao sau được."><button type="button" className="btn secondary lg block" onClick={() => setE((z) => ({ ...z, skip: drop(z.skip, o.id) }))} style={{ margin: '4px 0 8px' }}>Giao lần này</button></Card>}
    {o && !off && <>
      {groups.map(([t, sub, l]) => l.length > 0 && <Card key={t} t={t} sub={sub || undefined}>{l.map(rowOf)}</Card>)}
      {!shown.length && <Card t={`Đã giao đủ cho ${o.name}`} sub="Vẫn thêm được hàng khác vào phiếu này." />}
      <button type="button" className="btn secondary lg block" onClick={() => setAdd(0)}>+ Thêm vật tư, bột, hàng khác</button>
      <div className="row" style={{ gap: 20, flexWrap: 'wrap' }}>{Object.keys(mine).length > 0 && <LinkBtn onClick={() => { setTxt({}); setE((x) => ({ ...x, qty: drop(x.qty, o.id) })); }}>Về số app điền</LinkBtn>}{os.length > 1 && <LinkBtn label={`Để ${o.name} giao sau`} onClick={() => setE((z) => ({ ...z, skip: { ...z.skip, [o.id]: true } }))}>Để {o.name} giao sau</LinkBtn>}</div></>}
    {info[o?.id]?.packs.length > 0 && !off && <span className="small" style={warnC}>Vật tư, bột còn thiếu so với kế hoạch: {info[o.id].packs.map((s) => `${s.name} ${g1(s.lack)} ${unitOf(s.unit)}`).join(', ')}</span>}
    {lack > 0 && <span className="small muted">Kho bếp thiếu mà hàng thật vẫn còn thì ghi ở <LinkBtn onClick={() => nav('/bep/che-bien?buoc=duoc')}>Chế biến được</LinkBtn> hoặc Kiểm kho trước.</span>}
  </main>
    {add != null && <Sheet t={`Thêm hàng cho ${o.name}`} onClose={() => setAdd(null)}><Seg l={ADD} on={add} set={setAdd} /><div>{pool.map((r) => <button key={r.key} type="button" disabled={!r.have} className="row between small" onClick={() => { setQ(r.key, r.unit === 'ly' ? 1 : 0); setAdd(null); }} style={{ ...plain, display: 'flex', width: '100%', borderTop: line, padding: '11px 0', gap: 8, opacity: r.have ? 1 : 0.55 }}><span>{r.name}{r.note === 'cấp đông' || r.sub ? <span className="muted"> {r.note}</span> : ''}</span><span className="muted num" style={nw}>{r.have ? `có ${g1(r.have)} ${u(r)}` : 'kho hết'}</span></button>)}{!pool.length && <span className="small muted">Không còn loại nào khác trong kho.</span>}</div></Sheet>}
    <div className="bar no-nav">{err ? <span className="err">{err}</span> : <span className="small" style={over.length ? red : { color: 'var(--ink-muted)' }}>{over.length ? `${over.map((x) => x.row.name).join(', ')} giao nhiều hơn kho, bớt lại mới gửi được` : live.length ? live.map((x) => x.name).join(', ') : 'Chưa có hàng nào để giao'}</span>}
      <button type="button" className="btn lg block" disabled={busy || badTxt || !live.length || over.length > 0} onClick={send}>{busy ? 'Đang gửi…' : live.length ? `Gửi ${live.length} phiếu` : 'Gửi phiếu'}</button></div></div>;
}
