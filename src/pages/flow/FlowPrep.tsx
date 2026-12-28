import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { useLoad } from '../../lib/data';
import { uuid } from '../../lib/format';
import { errorText, supabase } from '../../lib/supabase';
import { Header, Icon, Loading, confirmDialog, useToast } from '../../components/ui';
import { Bar, Card, Choice, Col, CupRow, Kp, LinkBtn, Num, Sheet, dayOfIso, dm, g1, green, hm, line, numOf, nw, plain, rawText, red, warnC, type Part } from '../../components/FlowBits';
import EditTaken, { type Taken } from '../../components/EditTaken';
import { agoText, allOf, allocate, cookBtn, cookVerb, withHow, cupTodos, fitCups, flowErrorText, hasPre, hintOf, offBy, openPlan, pieceG, pos, preVerb, prepSplit, readyFrom, rpcFlow, soakTimes, soakedFor, splitUse, toGram, toUnit, wrapRows, type Flow, type FlowFn, type FlowItem, type WrapRow } from '../../lib/flow';

/**
 * Chế biến (Tùng 25/12 09:21, 10:18, 11:07, 11:13; thiết kế CT01–CT05, CT08, CT11, CT13): Ngâm · Nấu · Chia ly, dùng chung cho bếp và chi nhánh tự nấu.
 * Tùng 25/12 17:58: chia ly luôn vào Sẵn dùng, điền sẵn theo kế hoạch, quá gam đang có thì phải bớt mới ghi được; bước Chế biến có bảng tổng hợp mọi nguyên liệu của kế hoạch.
 * Tùng 28/12 11:17, 11:18: bốn bước Ngâm/Sơ chế (gồm luộc bắp) · Chế biến (chỉ ghi mang đi) · Chế biến được (cân, tổng quan mọi loại) · Chia ly (không có ly để ở bếp), kết thúc bằng màn Tổng hợp. Bắp lấy theo trái.
 * Nấu nhập hai lần: lúc mang đi thì trừ kho nguồn, nấu xong cân thì cộng đúng số cân. Không có kế hoạch vẫn ghi được từng loại.
 */
type Ask = { kind: 'off'; name: string; q: number; est: number; raw: number; go: () => void } | { kind: 'counted'; name: string; msg: string; go: (a: 'outside' | 'counted') => void } ;
/** Việc sơ chế xếp theo thứ tự làm (Tùng 28/12 11:49): ngâm lâu nhất nên làm trước, luộc xong ngay nên làm sau. */
const PRE: [string, string, (i: FlowItem) => boolean][] = [['Ngâm trước', 'Ngâm xong còn hấp hoặc rang', (i) => !i.needs_boil && !i.soak_only], ['Ngâm, vớt ra là cân', 'Không phải nấu', (i) => i.soak_only && !i.needs_boil], ['Luộc', 'Luộc xong rồi tách hạt', (i) => i.needs_boil]];
const STEPS = ['ngam', 'nau', 'duoc', 'chia'];
/** Màu dùng chung: có sẵn từ trước, vừa làm, chưa làm. */
const C = { cup: '#5E7F92', old: 'var(--brand)', fresh: '#8FBCA3', todo: '#EBD3A8', rest: 'var(--border)' };

export default function FlowPrep({ f, reload }: { f: Flow; reload: () => Promise<void> }) {
  const { outlet, bump } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const [tab, setTab] = useState(() => { const b = params.get('buoc'); return b && STEPS.includes(b) ? STEPS.indexOf(b) : f.cooking.length ? 2 : 0; });
  const [page, setPage] = useState<'' | 'xem' | 'xong'>('');
  const [cutCups, setCutCups] = useState(0);
  const plan = openPlan(f);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [cups, setCups] = useState<Record<string, number>>({});
  // Không phải lúc nào cũng chia ly (Tùng 25/12 16:26): kế hoạch toàn giao gam thì bước này để tùy chọn
  const [anyway, setAnyway] = useState(false);
  const [toOutlet, setToOutlet] = useState<string | null>(null);
  const [more, setMore] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [fix, setFix] = useState<{ i: FlowItem; t: Taken; name: string } | null>(null);
  const [pot, setPot] = useState<'outside' | 'counted'>('outside');
  const w = useMemo(() => (plan ? allocate(f, [plan])[plan.id] : null), [f]), wOf = (id: string) => w?.items.find((x) => x.id === id);
  const now = Date.parse(f.now) + (Date.now() - useMemo(() => Date.now(), [f]));
  const mine = f.items.filter((i) => i.src === 'self');
  const item = (id: string) => f.items.find((i) => i.id === id);
  const set = (k: string, v: string) => { setErr(null); setVals((m) => ({ ...m, [k]: v })); };
  const go = (i: number) => { setTab(i); setErr(null); setParams({ buoc: STEPS[i] }, { replace: true }); window.scrollTo(0, 0); };
  if (!outlet) return null;

  async function run(key: string, fn: FlowFn, p: Record<string, unknown>, done: string, clear: string[] = [], onErr?: (e: unknown) => boolean) {
    if (busy) return false;
    setBusy(key); setErr(null);
    try {
      await rpcFlow(fn, { client_id: uuid(), ...p });
      setVals((m) => { const n = { ...m }; clear.forEach((k) => delete n[k]); return n; });
      setAsk(null); toast.show(done); bump(); await reload();
      return true;
    } catch (e) { if (!onErr?.(e)) { setAsk(null); setErr(flowErrorText('Chưa ghi', e, 'nút vừa bấm')); if (hintOf(e) === 'RELOAD') reload(); } return false; }
    finally { setBusy(''); }
  }
  const base = { outlet_id: outlet.id, plan_id: plan?.id || null };
  const need = (v: string, name: string, u = 'gam') => { const q = numOf(v); if (!q || Number.isNaN(q)) { setErr(`${name}: gõ số ${u}, là số dương.`); return null; } return q; };
  // def: số gam đã điền sẵn. Giữ nguyên số điền sẵn thì gửi đúng số gam đó, không gửi số đã làm tròn theo trái
  const grams = (i: FlowItem, v: string, def: number) => { const n = need(v, i.name, pieceG(i) ? 'trái' : 'gam'); return n == null ? null : n === toUnit(i, def) ? def : Math.round(toGram(i, n) * 1000) / 1000; };
  function soak(i: FlowItem, v: string) { const q = grams(i, v, -1); if (q) run(`s${i.id}`, 'fn_flow_soak', { ...base, ingredient_id: i.id, qty: q }, `Đã ghi ${preVerb(i)} ${rawText(i, q)} ${i.name}`, [`s${i.id}`]); }
  function cook(i: FlowItem, v: string, from: 'soaked' | 'raw') { const q = grams(i, v, from === 'soaked' ? soakedFor(i) : -1); if (q) run(`c${i.id}${from}`, 'fn_flow_cook', { ...base, ingredient_id: i.id, qty: q, from }, `Đã ghi mang ${rawText(i, q)} ${i.name} đi ${cookVerb(i)}`, [`c${i.id}${from}`]); }
  function weigh(i: FlowItem, raw: number, v: string, k: string, batch?: string) {
    const q = need(v, i.name); if (!q) return;
    if (!batch && !raw) { setErr(`${i.name}: gõ số gam đã ngâm vớt ra.`); return; }
    const est = readyFrom(raw, i.ratio);
    const go = (after?: 'outside' | 'counted') => run(k, 'fn_flow_weigh', { ...(batch ? { batch_id: batch } : { ...base, ingredient_id: i.id, raw_qty: raw }), cooked_qty: q, ...(after ? { after_count: after } : {}) }, after === 'counted' ? `Đã ghi ${i.name}, kho giữ số vừa kiểm` : `Đã cộng ${g1(q)} g ${i.name} sẵn dùng`, [k, `${k}r`],
      (e) => { if (hintOf(e) !== 'COUNTED') return false; setPot('outside'); setAsk({ kind: 'counted', name: i.name, msg: errorText(e), go: (a) => go(a) }); return true; });
    if (offBy(q, est, f.set.warn_pct)) setAsk({ kind: 'off', name: i.name, q, est, raw, go: () => go() }); else go();
  }
  async function undo(kind: string, id: string, t: string) {
    if (await confirmDialog({ title: `Hoàn tác: ${t}?`, text: 'Kho trở về như trước lần ghi này.', ok: 'Hoàn tác', tone: 'info' })) run(`u${id}`, 'fn_flow_undo', { kind, id }, 'Đã hoàn tác');
  }

  // ===== Chia ly =====
  // Bếp chia cho từng chi nhánh (Tùng 25/12 16:21); '' là chi nhánh tự chia cho mình. Đã chia là để mang đi nên không có phần để ở bếp (Tùng 28/12 11:18). Khóa: chi nhánh|món
  const want = !w ? [] : f.kitchen ? cupTodos(plan!, w).filter((c) => c.todo > 0) : w.cups.filter((c) => c.todo > 0).map((c) => ({ outlet_id: '', product_id: c.product_id, plan: c.plan, todo: c.todo }));
  const key = (o: string, pid: string) => `${o}|${pid}`;
  // Điền sẵn đúng số ly còn lại của kế hoạch, không tự bớt; quá hàng đang có thì báo đỏ và phải bớt (Tùng 25/12 17:58)
  const picked: Record<string, number> = { ...Object.fromEntries(want.map((x) => [key(x.outlet_id, x.product_id), x.todo])), ...cups }, cupOf = (o: string, pid: string) => picked[key(o, pid)] || 0;
  const lines = Object.entries(picked).filter(([, n]) => n > 0).map(([k, n]) => { const [o, pid] = k.split('|'); return { o, id: pid, n }; });
  const nCups = lines.reduce((a, x) => a + x.n, 0), nFor = (o: string) => lines.filter((x) => x.o === o).reduce((a, x) => a + x.n, 0);
  const byItem: Record<string, number> = {}; for (const x of lines) byItem[x.id] = (byItem[x.id] || 0) + x.n;
  const use = splitUse(f, byItem);
  const lack = use.filter((u) => u.q > u.have + 0.05);
  const doSplit = async () => {
    if (!lines.length) { setCutCups(0); setPage('xong'); window.scrollTo(0, 0); return; }
    const n = nCups, ok = await run('split', 'fn_flow_split', { ...base, frozen: false, lines: lines.map((x) => ({ product_id: x.id, cups: x.n, ...(x.o ? { outlet_id: x.o } : {}) })) }, `Đã chia ${nCups} ly`, [],
    (e) => { if (hintOf(e) === 'SHORT') reload(); return false; });
    if (ok) { setCups({}); setCutCups(n); setPage('xong'); window.scrollTo(0, 0); }
  };
  const fit = () => { const l = fitCups(f, lines.map((x) => ({ product_id: x.id, o: x.o, n: x.n }))), n = l.reduce((a, x) => a + x.n, 0); setCups({ ...picked, ...Object.fromEntries(l.map((x) => [key(x.o, x.product_id), x.n])) }); setErr(n ? null : 'Hàng sẵn dùng chưa đủ cho ly nào. Chế biến xong và cân thì mới chia được.'); };
  const outName = (o: string) => (o ? f.outlets.find((x) => x.id === o)?.name || 'Chi nhánh' : 'chưa ghi nơi nhận');

  const planItems = (w?.items || []).filter((x) => item(x.id)), pre = planItems.filter((x) => hasPre(item(x.id))), preDone = pre.filter((x) => x.raw === 0).length;
  const toCook = planItems.filter((x) => !item(x.id)!.soak_only), cookDone = toCook.filter((x) => x.soaked + x.more < 0.5).length, gotDone = planItems.filter((x) => x.cooking + x.soaked + x.more < 0.5).length;
  const cupTotal = (w?.cups || []).reduce((a, c) => a + c.plan, 0), cupLeft = (w?.cups || []).reduce((a, c) => a + c.todo, 0);
  const noCups = !!plan && !cupTotal;
  const planName = f.kitchen ? 'Kế hoạch nấu-giao' : 'Kế hoạch nấu';

  /** Một loại mang đi: thanh hoặc ghi chú, ô số, nút, và một dòng nói kho gốc còn bao nhiêu. */
  const doRow = (i: FlowItem, o: { k: string; def: number | null; l: string; btn: string; name?: string; go: (v: string) => void; how: string; max: number; top?: ReactNode; foot?: (q: number) => ReactNode }) => {
    const v = vals[o.k] ?? (o.def ? String(o.def).replace('.', ',') : ''), q = toGram(i, numOf(v) || 0);
    return (
      <div key={o.k} style={{ borderTop: line, padding: '12px 0', display: 'flex', flexDirection: 'column', gap: 8 }}><div className="row between" style={{ gap: 8 }}><span className="strong">{o.name || i.name}</span><span className="xs muted" style={nw}>{o.how}</span></div>{o.top}
        <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}><Num l={o.l} u={pieceG(i) ? 'trái' : 'g'} v={v} set={(z) => set(o.k, z)} ph="0" label={`${o.l} ${i.name}`} /><button type="button" className="btn" disabled={!!busy || !v || q > o.max + 0.05} onClick={() => o.go(v)} style={{ minHeight: 40, padding: '0 14px', fontSize: 14, ...nw }}>{busy === o.k ? 'Đang ghi…' : o.btn}</button></div>
        {o.foot?.(q)}</div>);
  };
  // Một câu duy nhất về kho gốc (Tùng 28/12 11:17). Không mang đi quá lượng trong kho (Tùng 28/12 14:58), nên chỉ luôn chỗ làm cho đúng
  const stockLine = (i: FlowItem, k: string) => (q: number) => { const lackG = q - pos(i.raw); return lackG > 0.05 ? <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><b className="xs" style={red}>Kho chỉ còn {rawText(i, pos(i.raw))} gốc, thiếu {rawText(i, lackG)}</b>
    <div className="row" style={{ gap: 16, flexWrap: 'wrap' }}>{allOf(i, i.raw) > 0 && <LinkBtn onClick={() => set(k, String(allOf(i, i.raw)).replace('.', ','))}>Lấy {g1(allOf(i, i.raw))} {pieceG(i) ? 'trái' : 'g'} đang có</LinkBtn>}<LinkBtn onClick={() => nav('/kho/nhap')}>Nhập hàng</LinkBtn><LinkBtn onClick={() => nav('/kho/kiem-ke')}>Kiểm kho</LinkBtn></div></div> : <span className="xs muted">Kho còn {rawText(i, pos(i.raw))} gốc</span>; };
  const needLine = (i: FlowItem) => { const x = wOf(i.id); if (!x || !x.total) return null; const t = x.ready + x.cooking + x.soaked + x.more, have = t - x.more; return <span className="xs muted">Kế hoạch cần <b style={{ color: 'var(--ink)' }}>{g1(t)} g</b> sẵn dùng{have > 0.5 ? `, đã có hoặc đang làm ${g1(have)} g` : ''}</span>; };
  const weighRow = (i: FlowItem, k: string, raw: number, sub: ReactNode, batch?: string) => {
    const r = batch ? raw : numOf(vals[`${k}r`] ?? (raw ? String(raw).replace('.', ',') : '')) || 0, est = readyFrom(r, i.ratio), v = vals[k] || '', q = numOf(v), d = q ? Math.round(q - est) : 0, over = !batch && r > i.soaked + 0.05;
    return (
      <div key={k} style={{ borderTop: line, padding: '10px 0', display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}><Col><span className="strong">{i.name}</span><span className="xs muted">{sub}</span></Col>{batch && <LinkBtn onClick={() => fixPot(batch)}>Sửa</LinkBtn>}</div>
        <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>{!batch && <Num l="Vớt từ đã ngâm" v={vals[`${k}r`] ?? String(raw).replace('.', ',')} set={(z) => set(`${k}r`, z)} label={`Vớt từ đã ngâm ${i.name}`} />}<Num l="Cân được" v={v} set={(z) => set(k, z)} ph={`ước tính ${g1(est)}`} label={`Cân được ${i.name}`} />
          <button type="button" className="btn" disabled={!q || !!busy || over} onClick={() => weigh(i, r, v, k, batch)} style={{ minHeight: 40, padding: '0 20px', fontSize: 14, ...nw }}>{busy === k ? 'Đang lưu…' : 'Lưu'}</button></div>
        {over && <b className="xs" role="alert" style={red}>Chỉ có {rawText(i, i.soaked)} đã {preVerb(i)}</b>}
        {!!q && !over && <b className="xs" style={offBy(q, est, f.set.warn_pct) ? warnC : green}>{d === 0 ? 'Đúng bằng ước lượng' : `${d > 0 ? 'Nhiều' : 'Ít'} hơn ước lượng ${g1(Math.abs(d))} g`}</b>}</div>);
  };
  const edited = (i: FlowItem, e?: { from: number; at: string } | null) => (e ? ` · đã sửa từ ${rawText(i, e.from)} lúc ${whenTxt(e.at)}` : '');
  const doneRow = (key: string, n: string, s: string, onUndo: () => void, btn = 'Hoàn tác') => <div key={key} className="row between" style={{ borderTop: line, padding: '9px 0', gap: 8 }}><Col><span className="row" style={{ gap: 6 }}><Icon name="check" size={16} style={green} /><span>{n}</span></span><span className="xs muted" style={{ paddingLeft: 22 }}>{s}</span></Col><LinkBtn onClick={onUndo}>{btn}</LinkBtn></div>;
  const whenTxt = (iso: string) => `${hm(iso)}${dayOfIso(iso) === f.today ? '' : `, ${dm(dayOfIso(iso))}`}`;
  const soakNote = (i: FlowItem): string => (i.needs_boil ? '' : i.soaks.length ? `Đang ngâm ${i.soaks.length > 1 ? i.soaks.map((s) => `${g1(s.left)} g từ ${whenTxt(s.at)}, được ${agoText(now - Date.parse(s.at))}`).join('; ') : `${g1(i.soaked)} g từ ${whenTxt(i.soaks[0].at)}, được ${agoText(now - Date.parse(i.soaks[0].at))}`}` : `Đang ngâm ${g1(i.soaked)} g`);
  const addMore = (list: ReactNode[], t: string) => list.length > 0 && (more[tab] ? <Card t={t}>{list}</Card> : <LinkBtn onClick={() => setMore({ ...more, [tab]: true })} style={{ alignSelf: 'flex-start' }}>+ {t}</LinkBtn>);

  const fixPot = (id: string) => { const c = f.cooking.find((x) => x.id === id), i = c && item(c.raw_id); if (c && i) setFix({ i, name: `mang ${rawText(i, c.qty)} ${i.name} đi ${cookVerb(i)}`, t: { kind: 'start', ...c } }); };
  const fixWeigh = (x: Flow['done']['weighs'][number]) => { const i = item(x.raw_id); if (i) setFix({ i, name: `cân ${g1(x.out)} g ${i.name}`, t: { kind: 'weigh', ...x } }); };
  /** Lần mang đi chế biến gần nhất của một loại, để sửa trước khi sửa lần ngâm. */
  const lastCook = (id: string) => { const c = f.cooking.filter((x) => x.raw_id === id).pop(), x = f.done.weighs.find((z) => z.raw_id === id); return c ? () => fixPot(c.id) : x ? () => fixWeigh(x) : undefined; };
  const potRow = (c: Flow['cooking'][number]) => { const i = item(c.raw_id); return i ? `Mang ${rawText(i, c.qty)} ${c.soaked ? `đã ${preVerb(i)}` : 'gốc'} đi ${cookVerb(i)} lúc ${whenTxt(c.at)} · ${c.by}${edited(i, c.edited)}` : ''; };
  const rows = wrapRows(f, plan, w, tab === 3 && page !== 'xong' ? byItem : {});
  // Việc đã ghi nằm ở màn riêng, màn chế biến chỉ còn một dòng đếm số lần (Tùng 28/12 14:37)
  const PAST = { ngam: { n: f.done.soaks.length, t: 'lần ngâm, sơ chế', h: 'Các lần ngâm, sơ chế' }, can: { n: f.done.weighs.length, t: 'lần cân', h: 'Các lần cân' }, chia: { n: f.done.splits.length, t: 'lần chia ly', h: 'Các lần chia ly' } } as const;
  const pastLink = (k: keyof typeof PAST) => PAST[k].n > 0 && <button type="button" className="card" onClick={() => { setErr(null); setParams({ buoc: STEPS[tab], ds: k }); window.scrollTo(0, 0); }} style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', border: 0, textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }}><span className="strong">{PAST[k].n} {PAST[k].t}</span><Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} /></button>;
  const ds = params.get('ds') as keyof typeof PAST | null, past = ds && PAST[ds] ? ds : null;
  const fixSheet = fix && <EditTaken key={fix.t.kind + fix.t.id} i={fix.i} t={fix.t} warnPct={f.set.warn_pct} busy={!!busy} onClose={() => setFix(null)} onOther={fix.t.kind === 'soak' ? lastCook(fix.i.id) : undefined}
    onUndo={() => { const x = fix; setFix(null); undo(x.t.kind, x.t.id, x.name); }} onSave={async (q) => { const x = fix; await run(`e${x.t.id}`, 'fn_flow_edit', { kind: x.t.kind, id: x.t.id, qty: q, seen: x.t.qty }, 'Đã sửa, kho đổi theo'); setFix(null); }} />;
  if (past) return <div className="screen"><Header title={PAST[past].h} sub={outlet.name} back /><main className="main no-nav">
    {err && <div className="alert error small" role="alert">{err}</div>}
    <Card t={`${PAST[past].n} ${PAST[past].t}`}>
      {past === 'ngam' && f.done.soaks.map((s) => { const i = item(s.raw_id); return i && doneRow(s.id, i.name, `${rawText(i, s.qty)} · ${preVerb(i)} ${whenTxt(s.at)}${!i.soaks.some((x) => x.id === s.id) ? ', đã lấy đi chế biến' : i.needs_boil ? '' : `, được ${agoText(now - Date.parse(s.at))}`} · ${s.by}${edited(i, s.edited)}`, () => setFix({ i, name: `${preVerb(i)} ${rawText(i, s.qty)} ${i.name}`, t: { kind: 'soak', ...s } }), 'Sửa'); })}
      {past === 'can' && f.done.weighs.map((x) => { const i = item(x.raw_id); return i && doneRow(x.id, i.name, `${rawText(i, x.qty)} ${x.soaked ? `đã ${preVerb(i)}` : 'gốc'}, cân được ${g1(x.out)} g${x.skipped ? ' (đã nằm trong số kiểm kho)' : ''} · ${whenTxt(x.at)} · ${x.by}${edited(i, x.edited)}`, () => fixWeigh(x), 'Sửa'); })}
      {past === 'chia' && f.done.splits.map((x) => { const p = f.products.find((z) => z.id === x.product_id), sh = Object.entries(x.shares || {}); return doneRow(x.id, `${p?.name || 'Món'} · ${x.cups} ly${x.frozen ? ' cấp đông' : ''}`, `${sh.length ? `${sh.map(([o, n]) => `${outName(o)} ${n}`).join(', ')} · ` : ''}${whenTxt(x.at)} · ${x.by}`, () => undo('split', x.id, `chia ${x.cups} ly ${p?.short}`)); })}
      {!PAST[past].n && <span className="small muted">Chưa có lần nào.</span>}
    </Card></main>{fixSheet}{toast.node}</div>;
  let body: ReactNode;
  if (tab === 0) {
    const all = mine.filter(hasPre), must = all.filter((i) => (wOf(i.id)?.raw || 0) > 0), rest = all.filter((i) => !must.includes(i));
    const row = (i: FlowItem) => { const x = wOf(i.id); return doRow(i, { k: `s${i.id}`, def: x?.raw ? toUnit(i, x.raw, true) : null, l: i.needs_boil ? 'Mang đi luộc' : 'Mang đi ngâm (hạt khô)', btn: `Đã ${preVerb(i)}`, go: (v) => soak(i, v), how: i.needs_boil ? 'luộc, rồi tách hạt' : i.soak_only ? 'ngâm, vớt ra cân' : `ngâm, rồi ${cookVerb(i)}`, max: pos(i.raw), top: needLine(i), foot: stockLine(i, `s${i.id}`) }); };
    body = <>
      {must.length > 0 ? PRE.map(([t, sub, ok]) => { const l = must.filter(ok); return l.length > 0 && <Card key={t} t={t} sub={sub} r={<span className="xs muted">{l.length} loại</span>}>{l.map(row)}</Card>; }) : plan ? <Card t="Không phải ngâm, sơ chế thêm" sub="Hàng đang có và đang làm đủ cho kế hoạch này." /> : null}
      {addMore(rest.map(row), plan ? 'Ngâm, sơ chế loại khác' : 'Ngâm, sơ chế một loại')}
      {pastLink('ngam')}
    </>;
  } else if (tab === 1) {
    const soaked = mine.filter((i) => i.soaked > 0.05 && !i.soak_only), only = mine.filter((i) => i.soaked > 0.05 && i.soak_only);
    const raw = mine.filter((i) => !hasPre(i)), must = raw.filter((i) => (wOf(i.id)?.raw || 0) > 0), rest = raw.filter((i) => !must.includes(i));
    // Chỉ nhắc, vẫn làm được phần đã sơ chế
    const wait = planItems.filter((x) => hasPre(item(x.id)) && x.raw > 0);
    const soakedRow = (i: FlowItem) => {
      const s = prepSplit(f, i, plan?.id || null), miss = wOf(i.id)?.raw || 0, vb = preVerb(i), txt = (g: number) => rawText(i, g);
      const parts: Part[] = [{ t: 'Có sẵn', g: s.old, c: C.old, txt: txt(s.old) }, { t: `Vừa ${vb}`, g: s.fresh, c: C.fresh, txt: txt(s.fresh) }, { t: `Chưa ${vb}`, g: miss, c: C.todo, txt: rawText(i, miss, true) }];
      return doRow(i, { k: `c${i.id}soaked`, def: toUnit(i, soakedFor(i)) || null, l: `Mang đi ${cookVerb(i)}`, btn: cookBtn(i), name: withHow(i), go: (v) => cook(i, v, 'soaked'), how: `lấy từ phần đã ${vb}`, max: i.soaked, top: <Bar l={parts} />,
        foot: (q) => { const keep = i.soaked - q; return <>{keep > 0.5 && <b className="xs" style={warnC}>Để lại {txt(keep)} chưa mang đi</b>}{keep < -0.5 && <b className="xs" style={red}>Chỉ có {txt(i.soaked)} đã {vb}</b>}{soakNote(i) && <span className="xs muted">{soakNote(i)}</span>}</>; } });
    };
    const rawRow = (i: FlowItem) => { const x = wOf(i.id), k = `c${i.id}raw`, q = numOf(vals[k] ?? (x?.raw ? String(x.raw) : '')) || 0, have = pos(i.raw), t = Math.min(q, have);
      return doRow(i, { k, def: x?.raw || null, l: `Mang đi ${cookVerb(i)}`, btn: cookBtn(i), name: withHow(i), go: (v) => cook(i, v, 'raw'), how: 'lấy từ kho gốc', max: have, top: <>{needLine(i)}<Bar l={[{ t: 'Mang đi', g: t, c: C.old }, { t: 'Để lại kho', g: have - t, c: C.rest }, { t: 'Thiếu', g: Math.max(0, q - have), c: C.todo }]} legend={have > 0.5} /></>, foot: stockLine(i, k) }); };
    body = <>
      {wait.length > 0 && <section className="card" role="note" style={{ border: '1.5px solid var(--warn)', gap: 6 }}><div className="row between" style={{ gap: 8 }}><b style={warnC}>{wait.length} loại chưa ngâm, sơ chế{wait.some((x) => x.soaked > 0.5) ? ' đủ' : ''}</b><LinkBtn onClick={() => go(0)}>Đi làm</LinkBtn></div>
        <span className="small">{wait.map((x) => { const i = item(x.id)!; return `${i.name} ${preVerb(i)}${x.soaked > 0.5 ? ' thêm' : ''} ${rawText(i, x.raw, true)}`; }).join(', ')}</span></section>}
      {soaked.length > 0 && <Card t="Mang hết hàng đã sơ chế" sub="Đã điền sẵn toàn bộ phần đang có">{soaked.map(soakedRow)}</Card>}
      {must.length > 0 && <Card t="Lấy thẳng từ kho gốc" sub="Loại không cần sơ chế, lấy đủ cho kế hoạch">{must.map(rawRow)}</Card>}
      {only.length > 0 && <span className="small muted">{only.map((i) => i.name).join(', ')} chỉ ngâm, vớt ra thì cân ở bước Chế biến được.</span>}
      {plan && !soaked.length && !must.length && !wait.length && !f.cooking.length && <Card t="Không còn gì phải mang đi" sub="Hàng đang có đủ cho kế hoạch này." />}
      {addMore(rest.map(rawRow), plan ? 'Chế biến loại khác' : 'Chế biến một loại')}
      {f.cooking.length > 0 && <Card t="Đang chế biến" r={<b className="xs" style={warnC}>{f.cooking.length} nồi chưa cân</b>}>{f.cooking.map((c) => { const i = item(c.raw_id); return i && <div key={c.id} className="row between" style={{ borderTop: line, padding: '9px 0', gap: 8 }}><Col><span>{withHow(i)}</span><span className="xs muted">{potRow(c)}</span></Col><LinkBtn onClick={() => fixPot(c.id)}>Sửa</LinkBtn></div>; })}<button type="button" className="btn lg block" onClick={() => go(2)} style={{ margin: '6px 0 8px' }}>Chế biến xong, đi cân</button></Card>}
    </>;
  } else if (tab === 2) {
    const only = mine.filter((i) => i.soaked > 0.05 && i.soak_only), n = f.cooking.length + only.length, inc = f.incoming;
    body = <>
      {n > 0 && <Card t="Chờ cân" r={<b className="xs" style={warnC}>{n} loại</b>} sub="Để ráo rồi cân. Kho ghi theo số cân.">{f.cooking.map((c) => { const i = item(c.raw_id); return i && weighRow(i, `w${c.id}`, c.qty, potRow(c), c.id); })}{only.map((i) => weighRow(i, `l${i.id}`, soakedFor(i), soakNote(i)))}</Card>}
      <GotCard rows={rows} plan={!!plan} />
      {inc.length > 0 && <Card t="Nhận từ bếp" r={f.pending ? <LinkBtn onClick={() => nav('/giao-hang')}>Đang giao</LinkBtn> : <b className="small" style={warnC}>Bếp chưa giao</b>} sub={`${inc.map((x) => `${item(x.raw_id)?.name} ${g1(x.qty)} g`).join(', ')}. Nhận hàng xong mới chia ly được món có loại này.`} />}
      {pastLink('can')}
      {plan && <button type="button" className={`btn lg block ${n ? 'secondary' : ''}`} onClick={() => go(3)}>{noCups && f.kitchen ? 'Tiếp: tổng hợp' : 'Tiếp: chia ly'}</button>}
    </>;
  } else {
    const targets = f.kitchen ? f.outlets.map((x) => x.id) : [''], oid = toOutlet != null && targets.includes(toOutlet) ? toOutlet : want[0]?.outlet_id ?? targets[0] ?? '';
    // Quá hàng sẵn dùng thì báo ngay dưới món đang chọn; hàng dùng chung nên tính tổng mọi chi nhánh
    const row = (id: string, s: ReactNode) => { const p = f.products.find((x) => x.id === id)!, n = cupOf(oid, id), bad = n > 0 ? lack.filter((u) => p.recipe.some((r) => r.id === u.id)) : [];
      return <CupRow key={id} id={id} name={p.name} s={s} v={n} set={(v) => { setErr(null); setCups({ ...cups, [key(oid, id)]: v }); }} g={bad.length > 0 && <b role="alert" style={red}>{bad.map((u) => `${u.name} cần ${g1(u.q)} g, chỉ có ${g1(u.have)} g sẵn dùng`).join('; ')}</b>} />; };
    const here = want.filter((x) => x.outlet_id === oid);
    const sub = (x: { plan: number; todo: number }) => `Kế hoạch ${x.plan} ly${x.todo < x.plan ? `, còn ${x.todo}` : ''}`;
    const planned = (plan && f.kitchen ? plan.cups.filter((c) => c.outlet_id === oid && c.form === 'cup' && c.cups > 0).map((c) => ({ id: c.product_id, n: c.cups })) : (w?.cups || []).map((c) => ({ id: c.product_id, n: c.plan }))), enough = planned.filter((c) => !here.some((x) => x.product_id === c.id));
    const others = f.products.filter((p) => !planned.some((c) => c.id === p.id));
    const gramOnly = (o: string) => !!plan && !!o && !plan.cups.some((c) => c.outlet_id === o && c.form === 'cup' && c.cups > 0) && plan.lines.some((l) => l.outlet_id === o && l.raw_id);
    const splits = pastLink('chia');
    body = f.kitchen && plan && noCups && !anyway ? <>
      <Card t="Kế hoạch này không cần chia ly" sub="Các chi nhánh nhận từng nguyên liệu. Xem tổng hợp để kết thúc chế biến, rồi lập phiếu giao."><button type="button" className="btn lg block" onClick={() => { setPage('xem'); window.scrollTo(0, 0); }} style={{ margin: '4px 0 8px' }}>Xem tổng hợp</button></Card>
      <LinkBtn onClick={() => setAnyway(true)} style={{ alignSelf: 'flex-start' }}>Vẫn muốn chia ly</LinkBtn>{splits}</> : <>
      <span className="small muted">{f.kitchen ? 'Không bắt buộc. Nơi nào không chia ly thì giao từng nguyên liệu.' : 'Không bắt buộc. Không chia thì lúc bán app trừ thẳng gam sẵn dùng.'}</span>
      {f.kitchen && <div role="group" aria-label="Chia cho chi nhánh" style={{ display: 'flex', borderBottom: line }}>{targets.map((x) => <button key={x || 'bep'} type="button" aria-pressed={x === oid} onClick={() => setToOutlet(x)} style={{ ...plain, flex: 1, minWidth: 0, textAlign: 'center', padding: '4px 2px 9px', marginBottom: -1, borderBottom: x === oid ? '2.5px solid var(--brand)' : '2.5px solid transparent', display: 'flex', flexDirection: 'column' }}><span className={`small ${x === oid ? 'strong' : 'muted'}`} style={{ ...(x === oid ? green : {}), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{outName(x)}</span><span className="xs muted">{!nFor(x) && gramOnly(x) ? 'giao gam' : `${nFor(x)} ly`}</span></button>)}</div>}
      {here.length > 0 && <Card t="Theo kế hoạch" sub="Đã điền sẵn. Đong được bao nhiêu thì sửa lại đúng bấy nhiêu.">{here.map((x) => row(x.product_id, sub(x)))}</Card>}
      {f.kitchen && !f.outlets.length ? <Card t="Chưa có chi nhánh nào nhận hàng của bếp" sub="Admin gắn chi nhánh vào bếp ở Thiết lập." /> : <>
        {plan && !here.length && <Card t={planned.length ? 'Đã chia đủ ly của kế hoạch' : f.kitchen ? `Kế hoạch không giao ly cho ${outName(oid)}` : 'Kế hoạch này không giao theo ly'} sub={planned.length ? undefined : f.kitchen ? 'Nơi này nhận gam đã nấu hoặc tự nấu. Vẫn chọn món bên dưới để chia thêm được.' : 'Hàng giao theo gam đã nấu, không cần chia ở bếp.'} />}
        {addMore([...enough.map((c) => row(c.id, `Đã đủ ${c.n} ly kế hoạch`)), ...others.map((p) => row(p.id, p.fresh > 0 ? `Kho còn ${g1(p.fresh)} ly` : undefined))], plan ? 'Món ngoài kế hoạch' : 'Chọn món để chia')}</>}
      {splits}
    </>;
  }

  if (page) return <Wrap {...{ f, page, busy: !!busy, err, cutCups }} name={plan ? `${planName} ${dm(plan.for_date)}` : outlet.name} rows={rows}
    cups={f.products.map((p) => { const c = w?.cups.find((x) => x.product_id === p.id), n = byItem[p.id] || 0; return { id: p.id, name: p.name, plan: c?.plan || 0, was: c ? c.plan - c.todo : 0, now: page === 'xem' ? n : 0 }; }).filter((x) => x.plan || x.now)}
    to={f.kitchen ? f.outlets.filter((x) => nFor(x.id) > 0).map((x) => `${x.name} ${nFor(x.id)} ly`).join(', ') : ''} back={() => { setErr(null); setPage(''); }} toWeigh={() => { setPage(''); go(2); }} ok={doSplit} n={nCups} toast={toast.node} />;
  return (
    <div className="screen">
      <Header title="Chế biến" sub={outlet.name} back="/" right={<LinkBtn onClick={() => nav('/bep/che-bien/kho')} style={{ padding: '0 8px' }}>Lịch sử</LinkBtn>} />
      <main className={`main no-nav ${tab === 3 ? 'with-bar' : ''}`}>
        {plan ? <Kp t={`${planName} ${dm(plan.for_date)}${f.kitchen || cupTotal ? ` · ${plan.cups.reduce((a, c) => a + c.cups, 0)} ly` : ''}`} s={f.kitchen ? f.outlets.map((o) => { const c = plan.cups.filter((x) => x.outlet_id === o.id), n = c.reduce((a, x) => a + x.cups, 0); return n ? `${o.name} ${n} ly${c.every((x) => x.form === 'gram') ? ' (giao gam)' : c.some((x) => x.form === 'gram') ? ' (một phần giao gam)' : ''}` : ''; }).filter(Boolean).join(', ') : `Đủ bán ${plan.days || f.set.plan_days} ngày`} b="Mở" onClick={() => nav('/bep/ke-hoach')} />
          : <Kp t={f.kitchen ? 'Chưa có kế hoạch nấu-giao' : 'Chưa có kế hoạch nấu'} s="Vẫn ghi ngâm, chế biến, chia ly được" b="Lập kế hoạch" onClick={() => nav('/bep/ke-hoach')} />}
        <Steps on={tab} set={go} l={[['Ngâm/Sơ chế', pre.length ? `${preDone}/${pre.length}` : ''], ['Chế biến', toCook.length ? `${cookDone}/${toCook.length}` : ''], ['Chế biến được', planItems.length ? `${gotDone}/${planItems.length}` : ''], ['Chia ly', cupTotal ? `${cupTotal - cupLeft}/${cupTotal}` : '']]} />
        {err && <div className="alert error small" role="alert">{err}</div>}
        {body}
      </main>
      {tab === 3 && !(f.kitchen && noCups && !anyway) && <div className="bar no-nav">{lack.length > 0 && <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><b className="small" style={red}>Không đủ hàng sẵn dùng: {lack.map((x) => `${x.name} thiếu ${g1(x.q - x.have)} g`).join(', ')}</b><LinkBtn onClick={() => go(f.cooking.some((c) => lack.some((x) => x.id === c.raw_id)) ? 2 : 1)}>{f.cooking.some((c) => lack.some((x) => x.id === c.raw_id)) ? 'Có nồi chưa cân, đi cân' : 'Đã làm mà chưa ghi? Mở Chế biến'}</LinkBtn></div>}{f.kitchen && nCups > 0 && <span className="small muted">{f.outlets.map((x) => x.id).filter((x) => nFor(x) > 0).map((x) => `${outName(x)} ${nFor(x)} ly`).join(' · ')}</span>}{lack.length > 0 ? <button type="button" className="btn lg block" disabled={!!busy} onClick={fit}>Giảm cho vừa hàng đang có</button> : <button type="button" className="btn lg block" disabled={!!busy} onClick={() => { setErr(null); setPage('xem'); window.scrollTo(0, 0); }}>{nCups ? `Xem tổng hợp, chia ${nCups} ly` : 'Xem tổng hợp'}</button>}</div>}
      {fixSheet}
      {ask?.kind === 'off' && <Sheet t={`${ask.name} cân được ${g1(ask.q)} g?`} onClose={() => setAsk(null)}><span className="small">{g1(ask.raw)} g gốc thường ra khoảng {g1(ask.est)} g. {ask.q > ask.est * 5 ? `Số vừa nhập gấp hơn ${Math.floor(ask.q / ask.est)} lần, có thể gõ dư một số 0.` : ask.q * 5 < ask.est ? 'Số vừa nhập ít hơn nhiều, có thể gõ thiếu một số 0.' : `Số vừa nhập lệch ${Math.round((Math.abs(ask.q - ask.est) / ask.est) * 100)}%.`}</span>
        <button type="button" className="btn lg block" onClick={() => setAsk(null)}>Sửa lại số cân</button><button type="button" className="btn secondary lg block" disabled={!!busy} onClick={ask.go}>Đúng, lưu {g1(ask.q)} g</button></Sheet>}
      {ask?.kind === 'counted' && <Sheet t={`Đã kiểm kho ${ask.name}`} onClose={() => setAsk(null)}><span className="small">{ask.msg}</span><Choice on={pot === 'outside'} onClick={() => setPot('outside')} t="Chưa đếm, nồi để ra ngoài" s="Cộng số cân này vào kho" /><Choice on={pot === 'counted'} onClick={() => setPot('counted')} t="Đã đếm luôn nồi này" s="Kho giữ số vừa kiểm, không cộng thêm" /><button type="button" className="btn lg block" disabled={!!busy} onClick={() => ask.go(pot)}>Lưu</button></Sheet>}
      {toast.node}
    </div>
  );
}

/** CT08: từng loại đang có ở bước nào, và các lần ghi gần đây. */
type Ev = { seq: number; tbl: string; ref: string; reason: string; at: string; by: string; moves: { state: 'goc' | 'ngam' | 'san' | 'dong'; qty: number }[]; info: { cups?: number; product?: string; raw?: number; out?: number; one?: boolean; code?: string; active?: boolean } | null; edit?: { from: number; to: number } | null };
const ST = { goc: 'Gốc', ngam: 'Đang ngâm', san: 'Sẵn dùng', dong: 'Cấp đông' };
const evTitle = (e: Ev) => { const back = e.reason === 'reversal' ? 'Hoàn tác: ' : ''; const i = e.info || {};
  if (e.edit) return `Sửa lượng mang đi ${e.tbl === 'soak_batches' ? 'ngâm, sơ chế' : 'chế biến'}: ${g1(e.edit.from)} → ${g1(e.edit.to)} g`;
  if (e.tbl === 'cup_batches') return `${back}Chia ${i.cups} ly ${i.product}`;
  if (e.tbl === 'soak_batches') return `${back}Ngâm`;
  if (e.tbl === 'cook_batches') return e.moves.some((m) => m.qty > 0 && m.state === 'san') || e.moves.some((m) => m.state === 'san') ? `${back}Cân sẵn dùng${i.out ? ` ${g1(i.out)} g` : ''}` : `${back}Mang đi nấu`;
  if (e.tbl === 'stock_transfers') return `${e.reason === 'transfer_in' ? 'Nhận' : e.reason === 'reversal' ? 'Hủy' : 'Giao'} ${i.code || 'phiếu'}`;
  return ({ sale_packaging: 'Bán', waste: 'Hủy hàng hỏng', purchase: 'Nhập hàng', freeze_in: 'Cấp đông', batch_use: 'Dùng để chế biến', reversal: 'Hoàn tác' } as Record<string, string>)[e.reason] || (/count|adjust/.test(e.reason) ? 'Kiểm kho' : 'Điều chỉnh'); };
export function FlowStates({ f }: { f: Flow }) {
  const { outlet } = useApp();
  const [params, setParams] = useSearchParams();
  const id = params.get('loai') || '', i = f.items.find((x) => x.id === id);
  const { data, loading } = useLoad(async (oid) => { if (!id) return []; const { data: d, error } = await supabase.rpc('fn_flow_history', { p_outlet: oid, p_raw: id }); if (error) throw error; return d as Ev[]; }, [id]);
  const soak = i?.needs_soak && data ? soakTimes(data, Object.fromEntries(f.done.soaks.map((s) => [s.id, s.at]))) : {};
  const cooking = (rid: string) => f.cooking.filter((c) => c.raw_id === rid).reduce((a, c) => a + c.qty, 0);
  if (!i) return (
    <div className="screen"><Header title="Đang có ở từng bước" sub={outlet?.name} back="/bep/che-bien" /><main className="main no-nav"><Card t="Bấm một loại để xem các lần ghi">
      {f.items.map((x) => <button key={x.id} type="button" onClick={() => setParams({ loai: x.id })} className="row between" style={{ width: '100%', border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left', borderTop: line, padding: '10px 0', gap: 8 }}><Col><span className="strong">{x.name}</span><span className="xs muted">Gốc {g1(x.raw)} g{x.needs_soak ? ` · ngâm ${g1(x.soaked)} g` : ''} · nấu {g1(cooking(x.id))} g · sẵn dùng {g1(x.ready)} g</span></Col><Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} /></button>)}</Card></main></div>);
  const box = (t: string, v: string, on?: boolean) => <span key={t} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '10px 2px', borderRadius: 12, background: on ? 'var(--brand)' : 'var(--bg-200)', color: on ? '#fff' : undefined }}><strong className="num" style={{ ...nw, fontSize: 13 }}>{v}</strong><span style={{ ...nw, fontSize: 11, opacity: 0.85 }}>{t}</span></span>;
  return (
    <div className="screen"><Header title={i.name} sub={outlet?.name} back={() => setParams({})} /><main className="main no-nav">
      <Card t="Đang có ở từng bước"><div className="row" style={{ gap: 4, paddingBottom: 8 }}>{box('Gốc', `${g1(i.raw)} g`)}{i.needs_soak && box('Ngâm', `${g1(i.soaked)} g`)}{!i.soak_only && box('Chế biến', `${g1(cooking(i.id))} g`)}{box('Sẵn dùng', `${g1(i.ready)} g`, true)}</div></Card>
      <Card t="Đã ghi" sub="14 ngày gần đây. Sai thì sửa hoặc hoàn tác ở màn Chế biến.">{loading && !data ? <Loading /> : data?.length ? data.map((e) => <div key={`${e.seq}`} style={{ borderTop: line, padding: '9px 0' }}><Col><span className="strong small">{evTitle(e)}</span>{soak[e.seq] && <span className="small" style={green}>Đã ngâm {agoText(soak[e.seq].from)}{soak[e.seq].to - soak[e.seq].from >= 60_000 ? ` đến ${agoText(soak[e.seq].to)}` : ''}</span>}<span className="small">{e.moves.map((m) => `${ST[m.state]} ${m.qty > 0 ? '+' : ''}${g1(m.qty)} g`).join(', ')}</span><span className="xs muted">{hm(e.at)}, {dm(dayOfIso(e.at))} · {e.by}</span></Col></div>) : <span className="small muted" style={{ borderTop: line, padding: '10px 0' }}>Chưa có lần ghi nào.</span>}</Card>
      <Card t="Tỷ lệ ước lượng" r={<strong className="num">{i.ratio.toLocaleString('vi-VN')}</strong>} sub="Một gam gốc ra khoảng bấy nhiêu gam sẵn dùng. Chỉ để gợi ý lấy bao nhiêu gốc, kho luôn ghi theo số cân." />
    </main></div>);
}

/** Bốn bước, mỗi bước một ô có tên và số đã xong. */
function Steps({ l, on, set }: { l: [string, string][]; on: number; set: (i: number) => void }) {
  return <div className="seg" style={{ display: 'flex', borderRadius: 18 }}>{l.map(([t, n], i) => <button key={t} type="button" className={i === on ? 'on' : ''} aria-pressed={i === on} onClick={() => set(i)} style={{ flex: '1 1 auto', borderRadius: 14, minHeight: 46, padding: '4px 5px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, fontSize: 13, ...nw }}>{t}<span className="num" style={{ fontSize: 11, fontWeight: 400, minHeight: 14 }}>{n}</span></button>)}</div>;
}
const vs = (r: WrapRow): [string, object] => (!r.need ? ['ngoài kế hoạch', {}] : r.doing > 0.5 && r.lack <= 0.5 && r.diff < -0.5 ? ['chờ cân', warnC] : r.diff < -0.5 ? [`thiếu ${g1(-r.diff)} g`, red] : r.diff > 0.5 ? [`đủ, dư ${g1(r.diff)} g`, green] : ['vừa đủ', green]);
const fromTxt = (f: Flow | null, r: WrapRow) => { const i = f?.items.find((x) => x.id === r.id); return r.got > 0.5 ? `Mang đi ${i ? rawText(i, r.brought) : `${g1(r.brought)} g`}, được ${g1(r.got)} g${r.pre > 0.5 ? ` · từ trước ${g1(r.pre)} g, tính cả ly đã chia` : ''}` : r.pre > 0.5 ? `Có sẵn ${g1(r.pre)} g, chưa làm thêm` : r.doing > 0.5 ? `Đang chờ cân, ước tính ${g1(r.doing)} g` : 'Chưa có'; };

/** Tổng quan mọi loại đã chế biến được (Tùng 28/12 11:17), thay bảng Tổng hợp nguyên liệu: có sẵn từ trước, vừa được, còn thiếu so với kế hoạch. */
function GotCard({ rows, plan }: { rows: WrapRow[]; plan: boolean }) {
  const { on, off } = { on: rows.filter((r) => r.need > 0), off: rows.filter((r) => !r.need) }, lack = on.filter((r) => r.diff < -0.5).length;
  if (!rows.length) return <Card t="Chưa chế biến được loại nào" sub="Cân xong loại nào thì loại đó hiện ở đây." />;
  return <Card t="Đã chế biến được" r={on.length > 0 ? <b className="xs" style={lack ? warnC : green}>{lack ? `${lack} loại chưa đủ` : 'đủ mọi loại'}</b> : undefined} sub="Gam sẵn dùng, tính cả phần có sẵn từ trước">
    {on.map((r) => { const [t, c] = vs(r); return <div key={r.id} style={{ borderTop: line, padding: '10px 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="row between" style={{ gap: 8 }}><span className="strong">{r.name}</span><b className="small num" style={{ ...nw, ...c }}>{t}</b></div>
      <Bar l={[{ t: 'Trong ly đã chia, giao', g: r.out, c: C.cup }, { t: 'Có sẵn', g: Math.max(0, r.stock - r.got), c: C.old }, { t: r.got > r.stock + 0.5 ? 'Vừa được, còn' : 'Vừa được', g: Math.min(r.got, r.stock), c: C.fresh }, { t: 'Đang làm, ước tính', g: r.doing, c: 'var(--border-strong)' }, { t: 'Còn thiếu', g: r.lack, c: C.todo }]} />
      <span className="xs muted">Kế hoạch cần {g1(r.need)} g{r.out > 0.5 ? `, trong đó ${g1(r.out)} g đã nằm trong ly chia sẵn hoặc đã giao` : ''}</span></div>; })}
    {off.length > 0 && <div style={{ borderTop: on.length ? line : 0, padding: '8px 0' }}>{plan && <span className="xs muted">Ngoài kế hoạch, đang có</span>}{off.map((r) => <div key={r.id} className="row between small" style={{ padding: '3px 0' }}><span>{r.name}</span><span className="num">{g1(r.stock)} g</span></div>)}</div>}
  </Card>;
}

/** Tổng hợp để kết thúc chế biến: từng loại mang đi bao nhiêu, được bao nhiêu, chia ly bao nhiêu, thừa hay thiếu so với kế hoạch. */
type CupSum = { id: string; name: string; plan: number; was: number; now: number };
function Wrap({ f, page, name, rows, cups, to, n, cutCups, busy, err, back, toWeigh, ok, toast }: { f: Flow; page: 'xem' | 'xong'; name: string; rows: WrapRow[]; cups: CupSum[]; to: string; n: number; cutCups: number; busy: boolean; err: string | null; back: () => void; toWeigh: () => void; ok: () => void; toast: ReactNode }) {
  const nav = useNavigate(), end = page === 'xong';
  const used = rows.filter((r) => r.need || r.cut > 0.5 || r.got > 0.5), short = used.filter((r) => r.diff < -0.5), cupShort = cups.reduce((a, c) => a + Math.max(0, c.plan - c.was - c.now), 0);
  const wet = [...new Set([...f.cooking.map((c) => c.raw_id), ...f.items.filter((i) => i.soak_only && i.soaked > 0.5 && i.src === 'self').map((i) => i.id)])].map((id) => f.items.find((i) => i.id === id)?.name).filter(Boolean);
  const grid = { display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 54px 54px 54px', columnGap: 6, alignItems: 'baseline' } as const, num = (x: number) => <span className="num small" style={{ textAlign: 'right' }}>{g1(x)}</span>, hd = (t: string) => <span style={{ textAlign: 'right' }}>{t}</span>;
  const cupVs = (c: CupSum): [string, object] => { const d = c.was + c.now - c.plan; return !c.plan ? ['ngoài kế hoạch', {}] : d < 0 ? [`thiếu ${-d}`, red] : d > 0 ? [`dư ${d}`, green] : ['đủ', green]; };
  return <div className="screen"><Header title={end ? 'Xong chế biến' : 'Tổng hợp chế biến'} sub={name} back={end ? '/' : back} />
    <main className={`main no-nav ${end ? '' : 'with-bar'}`}>
      {end && <div role="status" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 4, padding: '8px 0 4px' }}><span aria-hidden style={{ width: 48, height: 48, borderRadius: 24, background: 'var(--brand)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}><Icon name="check" size={26} /></span><h2 style={{ fontSize: 19 }}>{cutCups ? `Đã chia ${cutCups} ly` : 'Đã kết thúc chế biến'}</h2></div>}
      {err && <div className="alert error small" role="alert">{err}</div>}
      {wet.length > 0 && <section className="card" role="note" style={{ border: '1.5px solid var(--warn)', gap: 4 }}><div className="row between" style={{ gap: 8 }}><b style={warnC}>Còn {wet.length} loại chưa cân</b><LinkBtn onClick={toWeigh}>Đi cân</LinkBtn></div><span className="small">{wet.join(', ')} chưa tính vào số dưới đây.</span></section>}
      <Card t="So với kế hoạch" r={<b className="small" style={short.length || cupShort ? red : green}>{short.length || cupShort ? [short.length ? `thiếu ${short.length} loại` : '', cupShort ? `thiếu ${cupShort} ly` : ''].filter(Boolean).join(', ') : 'Đủ'}</b>} sub={short.length ? short.map((r) => `${r.name} thiếu ${g1(-r.diff)} g`).join(', ') : undefined} />
      {cups.length > 0 && <Card t="Ly đã chia" sub={!end && to ? `Lần này: ${to}` : undefined}>{cups.map((c) => { const [t, s] = cupVs(c); return <div key={c.id} className="row between" style={{ borderTop: line, padding: '8px 0', gap: 8 }}><span className="small strong">{c.name}</span><span className="small num" style={nw}>{c.was + c.now}{c.plan ? `/${c.plan}` : ''} ly <b style={s}>{t}</b></span></div>; })}</Card>}
      <Card t="Từng nguyên liệu" sub="Gam sẵn dùng">
        <div className="xs muted" style={{ ...grid, paddingBottom: 6 }}><span />{hd('Có')}{hd('Chia ly')}{hd('Còn lại')}</div>
        {used.map((r) => { const [t, c] = vs(r); return <div key={r.id} style={{ borderTop: line, padding: '9px 0', display: 'flex', flexDirection: 'column', gap: 2 }}><div style={grid}><span className="strong small">{r.name}</span>{num(r.out + r.stock)}{num(r.cut)}{num(r.left)}</div><div className="row between xs" style={{ gap: 8, alignItems: 'baseline' }}><span className="muted">{fromTxt(f, r)}</span><b className="num" style={{ ...nw, ...c }}>{t}</b></div></div>; })}
        {!used.length && <span className="small muted">Chưa có nguyên liệu nào được chế biến.</span>}
      </Card>
      {end && <>{f.kitchen ? <button type="button" className="btn lg block" onClick={() => nav(openPlan(f) ? '/bep/chia-hang' : '/giao-hang/moi')}>Lập phiếu giao</button> : <button type="button" className="btn lg block" onClick={() => nav('/')}>Về Trang chủ</button>}<LinkBtn onClick={back} style={{ alignSelf: 'center' }}>Quay lại chế biến</LinkBtn></>}
    </main>
    {!end && <div className="bar no-nav"><div className="row" style={{ gap: 10 }}><button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={back}>Sửa lại</button><button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={ok}>{busy ? 'Đang ghi…' : n ? `Xác nhận ${n} ly` : 'Kết thúc'}</button></div></div>}
    {toast}</div>;
}
