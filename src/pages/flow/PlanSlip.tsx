import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { uuid } from '../../lib/format';
import { flowErrorText, hintOf, rpcFlow, sentCups, type Flow, type FlowPlan } from '../../lib/flow';
import { asDrafts, cupCheck, noEdit, overStock, packLack, planOutlets, planSlips, dryNeeds, toLines, unitOf, withAdds, type Row, type SlipEdit } from '../../lib/flowTransfer';
import { Header, Icon, confirmDialog } from '../../components/ui';
import { Card, CupRow, Kp, LinkBtn, Num, Sheet, dm, g1, green, line, numOf, nw, plain, red, warnC } from '../../components/FlowBits';

/**
 * Phiếu giao theo kế hoạch (Tùng 28/12 11:49; PG27–PG29): app tự chia kho cho mọi chi nhánh, màn này chỉ để xem mỗi nơi được bao nhiêu và đủ kế hoạch không.
 * Muốn khác kế hoạch thì chỉnh số ly từng món, gam tự tính theo công thức; không có ô gõ gam. Giao tự do nằm ở FlowTransfer.
 */
type Saved = { day: string; plan: string; e: SlipEdit; ids: Record<string, string> };
export default function PlanSlip({ f, plan, rows, reload, tabs }: { f: Flow; plan: FlowPlan; rows: Row[]; reload: () => Promise<void>; tabs: ReactNode }) {
  const { outlet, bump } = useApp();
  const nav = useNavigate();
  const key = `baba.phieu-ke-hoach.${outlet!.id}`;
  const [{ e, ids }, setS] = useState<{ e: SlipEdit; ids: Record<string, string> }>(() => {
    try { const o: Saved | null = JSON.parse(localStorage.getItem(key) || 'null'); if (o && o.day === f.today && o.plan === plan.id) return { e: o.e, ids: { ...Object.fromEntries(f.outlets.map((x) => [x.id, uuid()])), ...o.ids } }; } catch { /* bỏ qua */ }
    return { e: noEdit(), ids: Object.fromEntries(f.outlets.map((x) => [x.id, uuid()])) };
  });
  const [at, setAt] = useState<string | null>(null);
  const [txt, setTxt] = useState<Record<string, string>>({});
  const [pick, setPick] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify({ day: f.today, plan: plan.id, e, ids } satisfies Saved)); } catch { /* máy không cho lưu */ } }, [e, ids]);
  const setE = (fn: (x: SlipEdit) => SlipEdit) => { setErr(null); setS((s) => ({ ...s, e: fn(s.e) })); };

  const slip = useMemo(() => planSlips(f, plan, rows, e), [f, plan, rows, e]), d = useMemo(() => asDrafts(plan, slip.d, ids), [slip, ids]);
  const os = f.outlets.filter((o) => planOutlets(plan).includes(o.id)), row = (k: string) => rows.find((r) => r.key === k);
  // So với kế hoạch theo đúng số ly người dùng muốn giao: bớt một món thì món đó hiện thiếu, dù chi nhánh còn dư nguyên liệu
  const info = useMemo(() => Object.fromEntries(os.map((o) => [o.id, { c: cupCheck(f, plan, o.id, rows, d, slip.goal[o.id]), dry: e.skip[o.id] ? [] : dryNeeds(f, plan, rows, e, o.id), packs: packLack(f, plan, o.id, rows, d) }])), [slip]);
  /** Loại làm thiếu ly: chỉ kể loại kho bếp không đủ, loại kho còn mà chưa giao vì chờ loại kia thì không kể. */
  const lackRows = (c: (typeof info)[string]['c']) => { const l = c.short.map((x) => ({ ...x, no: Math.ceil(x.g - x.kitchen) })), bad = l.filter((x) => x.no > 0); return bad.length ? bad : l.map((x) => ({ ...x, no: x.g })); };
  const doing = (id: string) => f.cooking.some((x) => x.raw_id === id) || (f.items.find((i) => i.id === id)?.soaked || 0) > 0.5;
  const live = os.filter((o) => Object.values(d[o.id]?.qty || {}).some((q) => q > 0)), over = overStock(rows, d);
  const lackOf = (o: string) => info[o].c.rows.reduce((a, x) => a + Math.max(0, -x.diff), 0), lack = os.reduce((a, o) => a + lackOf(o.id), 0), all = os.reduce((a, o) => a + info[o.id].c.rows.reduce((b, x) => b + x.plan, 0), 0);
  const edited = (o: string) => Object.keys(e.cups[o] || {}).length + Object.keys(e.extra[o] || {}).length > 0, recut = (o: string) => plan.cups.some((c) => c.outlet_id === o && e.cups[o]?.[c.product_id] != null && e.cups[o][c.product_id] !== c.cups);
  const short = (n: string) => n.replace(/^Quầy /, '').replace(/^Test - /, ''), u = (r: Row) => unitOf(r.unit);
  const drop = <T,>(m: Record<string, T>, k: string) => Object.fromEntries(Object.entries(m).filter(([x]) => x !== k));
  const reset = (o: string) => { setTxt({}); setE((x) => ({ ...x, cups: drop(x.cups, o), extra: drop(x.extra, o) })); };
  const badTxt = Object.values(txt).some((v) => Number.isNaN(numOf(v)));
  const go = (o: string | null) => { setAt(o); setErr(null); if (o == null) setTxt({}); window.scrollTo(0, 0); };
  const used = (g: Row['g'][], o?: string) => rows.filter((r) => g.includes(r.g) && (o ? d[o]?.qty[r.key] > 0 : live.some((x) => d[x.id].qty[r.key] > 0)));
  /** Phiếu của một chi nhánh gồm gì, nói bằng ly. */
  const sizeTxt = (o: string) => { const cups = used(['cups'], o).reduce((a, r) => a + d[o].qty[r.key], 0), gr = used(['done'], o).length, k = used(['raw', 'pack'], o).length; return [cups ? `${cups} ly đong sẵn` : '', gr ? `${gr} nguyên liệu sẵn dùng` : '', k ? `${k} loại bột, vật tư` : ''].filter(Boolean).join(', '); };
  const plus = (o: string) => rows.filter((r) => e.extra[o]?.[r.key] > 0 && !plan.lines.some((l) => l.outlet_id === o && !l.raw_id && `i|${l.item_id}` === r.key) && !info[o].dry.some((a) => a.key === r.key));
  const vs = (n: number, p: number) => (n < p ? red : green);

  async function send() {
    if (lack > 0 || os.some((o) => e.skip[o.id])) {
      const wait = os.filter((o) => e.skip[o.id]).map((o) => o.name);
      if (!(await confirmDialog({ title: `Gửi ${live.length} phiếu?`, text: `${lack ? `Còn thiếu ${lack} ly so với kế hoạch. ` : ''}${wait.length ? `${wait.join(', ')} chưa giao lần này. ` : ''}Kế hoạch vẫn mở, giao tiếp phần còn thiếu sau được.`, ok: 'Gửi', tone: 'info' }))) return;
    }
    setBusy(true); setErr(null);
    try {
      const r = await rpcFlow<{ transfers: { id: string }[] }>('fn_send_transfers', { from_outlet: outlet!.id, transfers: live.map((o) => ({ to_outlet: o.id, client_id: ids[o.id], plan_id: plan.id, lines: toLines(rows, d[o.id].qty) })) });
      try { localStorage.removeItem(key); } catch { /* bỏ qua */ }
      bump(); nav(`/bep/ke-hoach/hoan-thanh?phieu=${r.transfers.map((x) => x.id).join(',')}`, { replace: true });
    } catch (x) { setErr(flowErrorText('Chưa gửi phiếu nào', x, 'Gửi')); if (hintOf(x) === 'OVER_STOCK') await reload(); }
    finally { setBusy(false); }
  }

  // PG28: chỉnh một chi nhánh theo số ly
  const o = at && !e.skip[at] ? os.find((x) => x.id === at) : null;
  if (o) {
    const c = cupCheck(f, plan, o.id, rows, d, slip.goal[o.id]), bad = lackRows(c).map((x) => x.name), packs = plan.lines.filter((l) => l.outlet_id === o.id && !l.raw_id), qty = d[o.id].qty, dry = info[o.id].dry;
    // Giao thêm ngoài kế hoạch: mọi hàng bếp đang có, trừ món của kế hoạch (chỉnh bằng số ly ở trên) và vật tư, bột đã có trong kế hoạch hoặc app đang nhắc
    const inPlan = (r: Row) => (r.g === 'cups' ? r.sub === 0 && c.rows.some((x) => x.id === r.product_id) : packs.some((l) => `i|${l.item_id}` === r.key) || dry.some((a) => a.key === r.key));
    const more = rows.filter((r) => e.extra[o.id]?.[r.key] != null && !inPlan(r)), canAdd = rows.filter((r) => r.have > 0 && !inPlan(r) && !more.includes(r));
    const setMore = (k: string, q: number | null) => setE((x) => { const m = { ...x.extra[o.id] }; if (q == null) delete m[k]; else m[k] = q; return { ...x, extra: { ...x.extra, [o.id]: m } }; });
    const inSlip = (r: Row) => (qty[r.key] || 0) - (e.extra[o.id]?.[r.key] || 0), kin = used(['done'], o.id).filter((r) => inSlip(r) > 0);
    const kit = rows.filter((r) => (r.g === 'pack' || (r.g === 'raw' && f.others.some((p) => r.key === `i|${p.id}`))) && !more.includes(r) && (qty[r.key] > 0 || e.extra[o.id]?.[r.key] != null || dry.some((a) => a.key === r.key)));
    return <div className="screen" key="chinh"><Header title={`Chỉnh phiếu ${o.name}`} sub={`Kế hoạch ${dm(plan.for_date)}`} back={() => go(null)} /><main className="main no-nav with-bar">
      <Card t="Số ly giao" sub="Chỉnh số ly, gam từng loại tự tính theo công thức">{c.rows.map((x) => {
        const goal = slip.goal[o.id][x.id] ?? x.plan, sent = sentCups(plan, o.id, x.id), n = x.cup + x.made, k = x.cup - sent;
        return <CupRow key={x.id} id={x.id} name={x.name} v={goal} set={(v) => setE((z) => { const cups = { ...z.cups[o.id], [x.id]: Math.max(x.form === 'cup' ? sent : 0, v) }; return { ...z, cups: { ...z.cups, [o.id]: v === x.plan && x.form === 'gram' ? drop(cups, x.id) : cups } }; })}
          s={`Kế hoạch ${x.plan}${sent ? `, đã giao ${sent}` : ''}${k > 0 ? ` · ${k} ly đong sẵn` : ''}${x.made ? ` · ${x.made} ly từ nguyên liệu` : ''}`}
          g={n < goal && <b role="alert" style={red}>Mới đủ {n} ly, thiếu {x.miss.filter((m) => bad.includes(m)).join(', ') || x.miss.join(', ') || 'hàng'}</b>} />; })}</Card>
      <Card t="Nguyên liệu đi kèm" sub="App tính theo số ly trên">{kin.map((r) => <div key={r.key} className="row between small" style={{ borderTop: line, padding: '7px 0', gap: 8 }}><span>{r.name} <span className="muted">{r.note}</span></span><b className="num" style={nw}>{g1(inSlip(r))} {u(r)}</b></div>)}{!kin.length && <span className="small muted" style={{ borderTop: line, padding: '8px 0' }}>Giao toàn ly đong sẵn, không kèm nguyên liệu.</span>}</Card>
      {(kit.length > 0 || packs.length > 0) && <Card t="Vật tư, hàng không cần nấu">{kit.map((r) => { const v = qty[r.key] || 0, p = packs.find((l) => `i|${l.item_id}` === r.key)?.qty, bad = over.some((x) => x.row.key === r.key); return <div key={r.key} className="row between" style={{ borderTop: line, padding: '9px 0', gap: 10 }}><span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="strong small">{r.name}</span><span className="xs" style={bad ? red : { color: 'var(--ink-muted)' }}>{p ? `Kế hoạch ${g1(p)} · ` : ''}kho bếp có {g1(r.have)} {u(r)}{bad ? ', đang giao quá' : ''}</span></span><Num w={110} whole={r.unit === 'cai'} u={r.unit} label={`Số lượng ${r.name}`} ph="0" v={txt[r.key] ?? (v ? String(v).replace('.', ',') : '')} set={(z) => { setTxt({ ...txt, [r.key]: z }); const n = numOf(z); if (!Number.isNaN(n)) setE((x) => withAdds({ ...x, extra: { ...x.extra, [o.id]: { ...x.extra[o.id], [r.key]: 0 } } }, o.id, [{ key: r.key, q: n || 0 }])); }} /></div>; })}{!kit.length && <span className="small muted" style={{ borderTop: line, padding: '8px 0' }}>Đã giao đủ vật tư.</span>}</Card>}
      <Card t="Giao thêm ngoài kế hoạch" sub="Đi chung phiếu này, không tính vào số ly kế hoạch cần" r={canAdd.length > 0 && <LinkBtn onClick={() => setPick(true)}>Thêm hàng</LinkBtn>}>{more.map((r) => { const v = e.extra[o.id][r.key], b = over.some((x) => x.row.key === r.key); return <div key={r.key} className="row between" style={{ borderTop: line, padding: '9px 0', gap: 8 }}><span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}><span className="strong small">{r.name}{r.note ? <span className="muted" style={{ fontWeight: 400 }}> {r.note}</span> : ''}</span><span className="xs" style={b ? red : { color: 'var(--ink-muted)' }}>Kho bếp có {g1(r.have)} {u(r)}{b ? ', đang giao quá' : ''}</span></span><Num w={104} whole={r.unit === 'cai' || r.unit === 'ly'} u={r.unit} label={`Giao thêm ${r.name}`} ph="0" v={txt[r.key] ?? (v ? String(v).replace('.', ',') : '')} set={(z) => { setTxt({ ...txt, [r.key]: z }); const n = numOf(z); if (!Number.isNaN(n)) setMore(r.key, n || 0); }} /><button type="button" className="icon-btn" aria-label={`Bỏ ${r.name}`} onClick={() => { setTxt(drop(txt, r.key)); setMore(r.key, null); }}><Icon name="x" size={18} /></button></div>; })}{!more.length && <span className="small muted" style={{ borderTop: line, padding: '8px 0' }}>Chưa thêm gì.</span>}</Card>
    </main>{pick && <Sheet t={`Giao thêm cho ${o.name}`} onClose={() => setPick(false)}><span className="small muted">Chọn hàng, rồi gõ số lượng.</span>{(['cups', 'done', 'raw', 'pack'] as const).map((g) => { const l = canAdd.filter((r) => r.g === g); return l.length > 0 && <Card key={g} t={{ cups: 'Ly đong sẵn', done: 'Nguyên liệu sẵn dùng', raw: 'Gốc, bột, syrup', pack: 'Vật tư' }[g]}>{l.map((r) => <button key={r.key} type="button" className="row between small" onClick={() => { setMore(r.key, 0); setPick(false); }} style={{ ...plain, display: 'flex', width: '100%', borderTop: line, padding: '11px 0', gap: 8 }}><span>{r.name}{r.note ? <span className="muted"> {r.note}</span> : ''}</span><span className="muted num" style={nw}>có {g1(r.have)} {u(r)}</span></button>)}</Card>; })}</Sheet>}<div className="bar no-nav"><div className="row" style={{ gap: 10 }}><button type="button" className="btn secondary lg" style={{ flex: 1 }} disabled={!edited(o.id)} onClick={() => reset(o.id)}>Về đúng kế hoạch</button><button type="button" className="btn lg" style={{ flex: 1 }} disabled={badTxt} onClick={() => go(null)}>Xong</button></div></div></div>;
  }

  // PG27: tổng quan mọi chi nhánh
  const cols = { display: 'grid', gridTemplateColumns: `minmax(96px,1fr) repeat(${os.length}, minmax(52px,64px))`, columnGap: 6, alignItems: 'center', minWidth: 96 + os.length * 58 } as const;
  const head = (l: string[]) => <div className="xs muted" style={{ ...l.length > os.length ? { ...cols, gridTemplateColumns: `${cols.gridTemplateColumns} 58px`, minWidth: cols.minWidth + 64 } : cols, alignItems: 'end', paddingBottom: 6 }}><span />{l.map((x) => <span key={x} style={{ textAlign: 'right', lineHeight: 1.2, overflowWrap: 'anywhere' }}>{x}</span>)}</div>;
  const cups = f.products.filter((p) => os.some((x) => info[x.id].c.rows.some((c) => c.id === p.id))), goods = used(['done']), other = used(['raw', 'pack']);
  const goodsRow = (r: Row) => { const t = live.reduce((a, x) => a + (d[x.id].qty[r.key] || 0), 0), bad = t > r.have + 0.0005; return <div key={r.key} style={{ ...cols, gridTemplateColumns: `${cols.gridTemplateColumns} 58px`, minWidth: cols.minWidth + 64, borderTop: line, padding: '8px 0' }}><span className="small strong" style={{ lineHeight: 1.25 }}>{r.short}{r.unit !== 'g' && <span className="xs muted" style={{ fontWeight: 400 }}> {u(r)}</span>}</span>{os.map((x) => <span key={x.id} className="small num" style={{ textAlign: 'right' }}>{d[x.id]?.qty[r.key] ? g1(d[x.id].qty[r.key]) : '–'}</span>)}<span className="small num" style={{ textAlign: 'right', ...(bad ? red : { color: 'var(--ink-muted)' }) }}>{g1(r.have)}</span></div>; };
  const done = !lack && !live.length && os.every((x) => !info[x.id].packs.length);
  return <div className="screen" key="tong"><Header title="Phiếu giao mới" sub={`${outlet!.name} · ${dm(f.today)}`} back="/giao-hang" /><main className="main no-nav with-bar">
    {tabs}
    {done ? <Kp t={`Đã giao đủ kế hoạch ${dm(plan.for_date)}`} s="Bấm Hoàn thành để kết thúc kế hoạch này" b="Hoàn thành" onClick={() => nav('/bep/ke-hoach/hoan-thanh')} /> : null}
    <Card t={`Kế hoạch ${dm(plan.for_date)} · ${all} ly`} r={<b className="small" style={{ ...(lack ? red : green), ...nw }}>{lack ? `thiếu ${lack} ly` : 'đủ kế hoạch'}</b>} sub="Số ly mỗi nơi có được sau phiếu này, so với kế hoạch"><div style={{ overflowX: 'auto' }}>
      {head(os.map((x) => short(x.name)))}
      {cups.map((p) => <div key={p.id} style={{ ...cols, borderTop: line, padding: '8px 0' }}><span className="small strong" style={{ lineHeight: 1.25 }}>{p.short}</span>{os.map((x) => { const c = info[x.id].c.rows.find((z) => z.id === p.id); return <span key={x.id} className="small num" style={{ textAlign: 'right', ...nw }}>{c ? <><b style={vs(c.cup + c.made, c.plan)}>{c.cup + c.made}</b>/{c.plan}</> : '–'}</span>; })}</div>)}
      <div style={{ ...cols, borderTop: line, padding: '8px 0' }}><span className="small strong">Tổng</span>{os.map((x) => { const r = info[x.id].c.rows, n = r.reduce((a, z) => a + z.cup + z.made, 0), q = r.reduce((a, z) => a + z.plan, 0); return <span key={x.id} className="small num strong" style={{ textAlign: 'right', ...nw }}><span style={lackOf(x.id) ? red : green}>{n}</span>/{q}</span>; })}</div></div></Card>
    {os.map((x) => { const i = info[x.id], n = lackOf(x.id), off = e.skip[x.id], miss = n ? lackRows(i.c).filter((s) => s.key.startsWith('san|')) : []; return <Card key={x.id} t={x.name} r={<b className="small" style={{ ...(off ? { color: 'var(--ink-muted)' } : n ? red : green), ...nw }}>{off ? 'chưa giao lần này' : n ? `thiếu ${n} ly` : i.packs.length ? 'đủ ly' : 'đủ'}</b>}>
      {!off && <span className="small">{sizeTxt(x.id) ? `Phiếu này giao ${sizeTxt(x.id)}.` : 'Phiếu này không có gì để giao.'}{recut(x.id) ? ' Đã chỉnh số ly khác kế hoạch.' : ''}</span>}
      {!off && miss.length > 0 && <span className="small" style={red}>Kho bếp thiếu {miss.map((s) => `${s.name} ${g1(s.no)} g${doing(s.id) ? ' (đang làm, chưa cân)' : ''}`).join(', ')}</span>}
      {!off && i.packs.length > 0 && <span className="small" style={warnC}>Vật tư thiếu {i.packs.map((s) => `${s.name} ${g1(s.lack)} ${unitOf(s.unit)}`).join(', ')}</span>}
      {!off && plus(x.id).length > 0 && <span className="small">Giao thêm ngoài kế hoạch: {plus(x.id).map((r) => `${r.name}${r.note ? ` ${r.note}` : ''} ${g1(e.extra[x.id][r.key])} ${u(r)}`).join(', ')}</span>}
      {i.dry.length > 0 && <div style={{ marginTop: 8 }}><span className="xs strong muted">Không cần nấu, chọn có giao không</span>{i.dry.map((a) => { const on = a.now > 0, w = unitOf(a.unit); return <div key={a.key} className="row between" style={{ borderTop: line, padding: '8px 0', gap: 10 }}><span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="small strong">{a.name}{on ? <span className="num"> {g1(a.now)} {w}</span> : ''}</span><span className="xs" style={a.have || on ? { color: 'var(--ink-muted)' } : red}>{a.lack ? `Chi nhánh thiếu ${g1(a.lack)} ${w}` : 'Đã chọn giao kèm trong kế hoạch'} · {a.have ? `bếp có ${g1(a.have)} ${w}` : 'kho bếp hết'}</span></span><button type="button" role="switch" aria-checked={on} aria-label={`Giao ${a.name} cho ${x.name}`} className={`switch ${on ? 'on' : ''}`} disabled={!on && !a.q} style={{ flexShrink: 0, opacity: !on && !a.q ? 0.45 : 1 }} onClick={() => setE((z) => ({ ...z, extra: { ...z.extra, [x.id]: { ...z.extra[x.id], [a.key]: on ? 0 : a.q } } }))} /></div>; })}</div>}
      <div className="row" style={{ gap: 20, marginTop: 4 }}>{off ? <LinkBtn onClick={() => setE((z) => ({ ...z, skip: drop(z.skip, x.id) }))}>Giao lần này</LinkBtn> : <><LinkBtn label={`Chỉnh phiếu ${x.name}`} onClick={() => go(x.id)}>Chỉnh phiếu</LinkBtn><LinkBtn label={`Giao thêm cho ${x.name}`} onClick={() => { go(x.id); setPick(true); }}>Giao thêm</LinkBtn>{os.length > 1 && <LinkBtn label={`Để ${x.name} giao sau`} onClick={() => setE((z) => ({ ...z, skip: { ...z.skip, [x.id]: true } }))}>Để giao sau</LinkBtn>}</>}</div></Card>; })}
    {(goods.length > 0 || other.length > 0) && <Card t="Hàng lấy từ kho bếp" sub="Ngoài ly đong sẵn. Gam sẵn dùng."><div style={{ overflowX: 'auto' }}>{head([...os.map((x) => short(x.name)), 'Kho có'])}{goods.map(goodsRow)}{other.map(goodsRow)}</div></Card>}
    {lack > 0 && <span className="small muted">Kho bếp thiếu mà hàng thật vẫn còn thì ghi ở <LinkBtn onClick={() => nav('/bep/che-bien?buoc=duoc')}>Chế biến được</LinkBtn> hoặc Kiểm kho trước.</span>}
  </main><div className="bar no-nav">{err ? <span className="err">{err}</span> : <span className="small" style={over.length ? red : { color: 'var(--ink-muted)' }}>{over.length ? `${over.map((x) => x.row.name).join(', ')} giao nhiều hơn kho, bấm Chỉnh phiếu để bớt` : live.length ? live.map((x) => x.name).join(', ') : 'Chưa có hàng nào để giao theo kế hoạch'}</span>}
    <button type="button" className="btn lg block" disabled={busy || !live.length || over.length > 0} onClick={send}>{busy ? 'Đang gửi…' : live.length ? `Gửi ${live.length} phiếu` : 'Gửi phiếu'}</button></div></div>;
}
