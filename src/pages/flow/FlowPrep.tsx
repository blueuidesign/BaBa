import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { useLoad } from '../../lib/data';
import { uuid } from '../../lib/format';
import { errorText, supabase } from '../../lib/supabase';
import { Header, Icon, Loading, confirmDialog, useToast } from '../../components/ui';
import { Card, Choice, Clock, Col, CupRow, Kp, LinkBtn, Need, Num, Seg, Sheet, addDay, dayOfIso, dayWord, dm, g1, green, hm, line, numOf, nw, red, warnC } from '../../components/FlowBits';
import { allocate, cookVerb, flowErrorText, hintOf, livePlans, offBy, pieces, pos, readyFrom, rpcFlow, soakBy, soakLeft, soakedFor, splitPlan, splitUse, type Flow, type FlowFn, type FlowItem, type FlowPlan } from '../../lib/flow';

/**
 * Chế biến (Tùng 25/12 09:21, 10:18, 11:07, 11:13; thiết kế CT01–CT05, CT08, CT11, CT13): Ngâm · Nấu · Chia ly, dùng chung cho bếp và chi nhánh tự nấu.
 * Nấu nhập hai lần: lúc mang đi thì trừ kho nguồn, nấu xong cân thì cộng đúng số cân. Không có kế hoạch vẫn ghi được từng loại.
 */
type Ask = { kind: 'off'; name: string; q: number; est: number; raw: number; go: () => void } | { kind: 'counted'; name: string; msg: string; go: (a: 'outside' | 'counted') => void } | { kind: 'review' } | { kind: 'short'; msg: string };

export default function FlowPrep({ f, reload }: { f: Flow; reload: () => Promise<void> }) {
  const { outlet, bump } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const plans = livePlans(f);
  const [tab, setTab] = useState(() => { const b = params.get('buoc'); return b === 'nau' ? 1 : b === 'chia' ? 2 : b === 'ngam' ? 0 : f.cooking.length ? 1 : 0; });
  // Ngâm thường cho ngày mai, nấu và chia cho kế hoạch gần nhất
  const [pick, setPick] = useState<Record<number, string>>({});
  const auto = tab === 0 ? plans.find((p) => p.for_date > f.today) || plans[0] : plans[0];
  const plan: FlowPlan | null = plans.find((p) => p.id === pick[tab]) || auto || null;
  const [vals, setVals] = useState<Record<string, string>>({});
  const [cups, setCups] = useState<Record<string, number>>({});
  const [frozen, setFrozen] = useState(false);
  const [more, setMore] = useState<Record<number, boolean>>({});
  const [at, setAt] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [pot, setPot] = useState<'outside' | 'counted'>('outside');
  const [why, setWhy] = useState(0);
  const work = useMemo(() => allocate(f, plans), [f]);
  const w = plan ? work[plan.id] : null, wOf = (id: string) => w?.items.find((x) => x.id === id);
  const now = Date.parse(f.now) + (Date.now() - useMemo(() => Date.now(), [f]));
  const mine = f.items.filter((i) => i.src === 'self');
  const item = (id: string) => f.items.find((i) => i.id === id);
  const set = (k: string, v: string) => { setErr(null); setVals((m) => ({ ...m, [k]: v })); };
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
  const when = () => (at ? { at: `${at}:00+07:00` } : {});
  const base = { outlet_id: outlet.id, plan_id: plan?.id || null };
  const need = (v: string, name: string) => { const q = numOf(v); if (!q || Number.isNaN(q)) { setErr(`${name}: gõ số gam, là số dương.`); return null; } return q; };

  function soak(i: FlowItem, v: string) { const q = need(v, i.name); if (q) run(`s${i.id}`, 'fn_flow_soak', { ...base, ingredient_id: i.id, qty: q, ...when() }, `Đã ghi ngâm ${g1(q)} g ${i.name}`, [`s${i.id}`]); }
  function cook(i: FlowItem, v: string, from: 'soaked' | 'raw') { const q = need(v, i.name); if (q) run(`c${i.id}${from}`, 'fn_flow_cook', { ...base, ingredient_id: i.id, qty: q, from, ...when() }, `Đã ghi mang ${g1(q)} g ${i.name} đi ${cookVerb(i)}`, [`c${i.id}${from}`]); }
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
  const todo = (w?.cups || []).filter((c) => c.todo > 0).map((c) => ({ product_id: c.product_id, todo: c.todo }));
  const sp = splitPlan(f, todo);
  const cupOf = (id: string) => cups[id] ?? sp.find((x) => x.product_id === id)?.can ?? 0;
  const inPlan = new Set((w?.cups || []).map((c) => c.product_id));
  const others = f.products.filter((p) => !inPlan.has(p.id));
  const lines = f.products.map((p) => ({ id: p.id, n: inPlan.has(p.id) && !todo.some((x) => x.product_id === p.id) && cups[p.id] == null ? 0 : cupOf(p.id) })).filter((x) => x.n > 0);
  const nCups = lines.reduce((a, x) => a + x.n, 0);
  const use = splitUse(f, Object.fromEntries(lines.map((x) => [x.id, x.n])));
  const lack = use.filter((u) => u.q > u.have + 0.05);
  const doSplit = (force: boolean) => run('split', 'fn_flow_split', { ...base, frozen, force, lines: lines.map((x) => ({ product_id: x.id, cups: x.n })), ...when() }, `Đã chia ${nCups} ly`, [],
    (e) => { if (hintOf(e) !== 'SHORT') return false; setWhy(0); setAsk({ kind: 'short', msg: errorText(e) }); return true; }).then((ok) => { if (ok) setCups({}); });

  const doneSoaks = f.done.soaks, nSoak = (w?.items || []).filter((x) => item(x.id)?.needs_soak), soakDone = nSoak.filter((x) => x.raw === 0).length;
  const cookTotal = (w?.items || []).length, cookDone = (w?.items || []).filter((x) => x.cooking + x.soaked + x.more < 0.5).length;
  const cupTotal = (w?.cups || []).reduce((a, c) => a + c.plan, 0), cupLeft = (w?.cups || []).reduce((a, c) => a + c.todo, 0);
  const count = (d: number, t: number) => (t ? <span className="num" style={{ fontWeight: 400 }}> {d}/{t}</span> : null);
  const tomorrow = tab === 0 && plan && plan.for_date > f.today;
  const planName = f.kitchen ? 'Kế hoạch nấu-giao' : 'Kế hoạch nấu';

  const doRow = (i: FlowItem, k: string, l: string, def: number | null, btn: string, go: (v: string) => void, sub?: ReactNode, out?: ReactNode) => {
    const v = vals[k] ?? (def ? String(def).replace('.', ',') : ''), x = wOf(i.id), hot = i.needs_boil && i.piece_g && numOf(v) ? pieces(i, numOf(v)!) : i.piece_g && numOf(v) && i.piece_g < 1000 ? pieces(i, numOf(v)!) : '';
    // Vẫn cho ghi: chặn thì người làm bỏ không ghi và hàng không bị trừ
    const over = k.endsWith('soaked') ? 0 : Math.round(((numOf(v) || 0) - pos(i.raw)) * 10) / 10;
    return (
      <div key={k} style={{ borderTop: line, padding: '10px 0', display: 'flex', flexDirection: 'column', gap: 7 }}><Col><span className="strong">{i.name}</span>{sub && <span className="xs muted">{sub}</span>}{x && x.total > 0 && <Need w={x} />}</Col>
        <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}><Num l={l} v={v} set={(z) => set(k, z)} ph="0" label={`${l} ${i.name}`} /><button type="button" className="btn" disabled={!!busy || !v} onClick={() => go(v)} style={{ minHeight: 40, padding: '0 14px', fontSize: 14, ...nw }}>{busy === k ? 'Đang ghi…' : btn}</button></div>
        {over > 0 && <b className="xs" style={red}>Nhiều hơn kho gốc {g1(over)} g. Xem lại số vừa gõ; vẫn ghi thì kho gốc sẽ âm.</b>}
        {(out || hot) && <span className="xs muted">{[hot, out].filter(Boolean).join(' · ')}</span>}</div>);
  };
  const weighRow = (i: FlowItem, k: string, raw: number, sub: ReactNode, batch?: string) => {
    const r = batch ? raw : numOf(vals[`${k}r`] ?? (raw ? String(raw).replace('.', ',') : '')) || 0, est = readyFrom(r, i.ratio), v = vals[k] || '', q = numOf(v), d = q ? Math.round(q - est) : 0;
    return (
      <div key={k} style={{ borderTop: line, padding: '10px 0', display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}><Col><span className="strong">{i.name}</span><span className="xs muted">{sub}</span></Col>{batch && <LinkBtn onClick={() => undo('start', batch, `mang ${g1(raw)} g ${i.name} đi ${cookVerb(i)}`)}>Hoàn tác</LinkBtn>}</div>
        <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>{!batch && <Num l="Vớt từ đã ngâm" v={vals[`${k}r`] ?? String(raw).replace('.', ',')} set={(z) => set(`${k}r`, z)} label={`Vớt từ đã ngâm ${i.name}`} />}<Num l="Cân được" v={v} set={(z) => set(k, z)} ph={`ước ${g1(est)}`} label={`Cân được ${i.name}`} />
          <button type="button" className="btn" disabled={!q || !!busy} onClick={() => weigh(i, r, v, k, batch)} style={{ minHeight: 40, padding: '0 20px', fontSize: 14, ...nw }}>{busy === k ? 'Đang lưu…' : 'Lưu'}</button></div>
        {!!q && <b className="xs" style={offBy(q, est, f.set.warn_pct) ? warnC : green}>{d === 0 ? 'Đúng bằng ước lượng' : `${d > 0 ? 'Nhiều' : 'Ít'} hơn ước lượng ${g1(Math.abs(d))} g`}</b>}</div>);
  };
  const doneRow = (key: string, n: string, s: string, onUndo: () => void) => <div key={key} className="row between" style={{ borderTop: line, padding: '9px 0', gap: 8 }}><Col><span className="row" style={{ gap: 6 }}><Icon name="check" size={16} style={green} /><span>{n}</span></span><span className="xs muted" style={{ paddingLeft: 22 }}>{s}</span></Col><LinkBtn onClick={onUndo}>Hoàn tác</LinkBtn></div>;
  const whenTxt = (iso: string) => `${hm(iso)}${dayOfIso(iso) === f.today ? '' : `, ${dm(dayOfIso(iso))}`}`;
  const fullAt = (iso: string) => { const t = Date.parse(iso) + f.set.soak_hours * 3600_000, left = soakLeft(f, iso, now); return left ? `đủ ${f.set.soak_hours} tiếng lúc ${whenTxt(new Date(t).toISOString())}` : `đã đủ ${f.set.soak_hours} tiếng`; };
  const soakNote = (i: FlowItem): ReactNode => { const last = i.soaks[i.soaks.length - 1]; if (!last) return `Đang ngâm ${g1(i.soaked)} g`; const left = soakLeft(f, last.at, now); return left ? <b style={warnC}>Còn {left >= 60 ? `${Math.floor(left / 60)} giờ ${left % 60} phút` : `${left} phút`} mới đủ {f.set.soak_hours} tiếng</b> : `Đang ngâm ${g1(i.soaked)} g, đã đủ ${f.set.soak_hours} tiếng`; };
  const by = soakBy(f, plan?.for_date || addDay(f.today, 1)), late = now > by;
  const addMore = (list: ReactNode[], t: string) => list.length > 0 && (more[tab] ? <Card t={t}>{list}</Card> : <LinkBtn onClick={() => setMore({ ...more, [tab]: true })} style={{ alignSelf: 'flex-start' }}>+ {t}</LinkBtn>);

  let body: ReactNode;
  if (tab === 0) {
    const must = mine.filter((i) => i.needs_soak && (wOf(i.id)?.raw || 0) > 0), rest = mine.filter((i) => i.needs_soak && !must.includes(i));
    const row = (i: FlowItem) => { const x = wOf(i.id), lackRaw = x?.short ? <b style={red}>Kho gốc còn {g1(pos(i.raw))} g, thiếu {g1(x.short)} g</b> : `Kho gốc còn ${g1(i.raw)} g`; return doRow(i, `s${i.id}`, 'Hạt khô', x?.raw || null, 'Đã ngâm', (v) => soak(i, v), lackRaw, i.soak_only ? 'ngâm xong vớt ra cân' : `ngâm xong đem ${cookVerb(i)}`); };
    body = <>
      {plan && must.length > 0 && <Clock late={late} t={late ? `Đã qua ${hm(new Date(by).toISOString())}${dayOfIso(new Date(by).toISOString()) === f.today ? '' : ` ${dm(dayOfIso(new Date(by).toISOString()))}`}, giờ muộn nhất để ngâm` : `Ngâm trước ${hm(new Date(by).toISOString())} ${dayWord(dayOfIso(new Date(by).toISOString()), f.today)}`} s={late ? `Ngâm bây giờ thì ${whenTxt(new Date(now + f.set.soak_hours * 3600_000).toISOString())} mới đủ ${f.set.soak_hours} tiếng` : `Đủ ${f.set.soak_hours} tiếng để bắt đầu nấu lúc ${f.set.cook_start} ${dayWord(plan.for_date, f.today)}`} />}
      {must.length > 0 ? <Card t="Cần ngâm" r={<span className="xs muted">số gam hạt khô</span>}>{must.map(row)}</Card> : plan ? <Card t="Không phải ngâm thêm" sub="Hàng đang có, đang nấu và đang ngâm đủ cho kế hoạch này." /> : null}
      {addMore(rest.map(row), plan ? 'Ngâm loại khác' : 'Ngâm một loại')}
      {doneSoaks.length > 0 && <Card t="Đã ngâm">{doneSoaks.map((s) => doneRow(s.id, item(s.raw_id)?.name || '', `${g1(s.qty)} g · ngâm ${whenTxt(s.at)}, ${fullAt(s.at)} · ${s.by}`, () => undo('soak', s.id, `ngâm ${g1(s.qty)} g ${item(s.raw_id)?.name}`)))}</Card>}
    </>;
  } else if (tab === 1) {
    const soaked = mine.filter((i) => i.soaked > 0.05 && !i.soak_only), only = mine.filter((i) => i.soaked > 0.05 && i.soak_only);
    const raw = mine.filter((i) => !i.needs_soak), must = raw.filter((i) => (wOf(i.id)?.raw || 0) > 0), rest = raw.filter((i) => !must.includes(i));
    const wait = mine.filter((i) => i.needs_soak && (wOf(i.id)?.raw || 0) > 0);
    const rawRow = (i: FlowItem) => { const x = wOf(i.id); return doRow(i, `c${i.id}raw`, 'Lấy từ kho gốc', x?.raw || null, `Mang đi ${cookVerb(i)}`, (v) => cook(i, v, 'raw'), x?.short ? <b style={red}>Kho gốc còn {g1(pos(i.raw))} g, thiếu {g1(x.short)} g</b> : `${i.needs_boil ? 'Luộc rồi tách hạt · ' : ''}Kho gốc còn ${g1(i.raw)} g`); };
    const inc = f.incoming.filter((x) => !plan || x.for_date === plan.for_date);
    body = <>
      {f.cooking.length > 0 && <Card t="Đang nấu, xong thì cân" r={<b className="xs" style={warnC}>{f.cooking.length} nồi chưa cân</b>} sub="Để ráo rồi cân. Kho ghi theo số cân, số ước chỉ để tham khảo.">{f.cooking.map((c) => { const i = item(c.raw_id); return i && weighRow(i, `w${c.id}`, c.qty, `Mang ${g1(c.qty)} g ${c.soaked ? 'đã ngâm' : 'gốc'} đi ${cookVerb(i)} lúc ${whenTxt(c.at)} · ${c.by}`, c.id); })}</Card>}
      {soaked.length > 0 && <Card t="Mang hàng đã ngâm đi nấu" sub="Số gam tính theo lúc còn khô, điền sẵn phần đã ngâm">{soaked.map((i) => { const d = soakedFor(f, i, plan), v = numOf(vals[`c${i.id}soaked`] ?? String(d)), keep = i.soaked - (v || 0); return doRow(i, `c${i.id}soaked`, i.needs_boil ? 'Lấy từ đã luộc' : 'Lấy từ đã ngâm', d || null, `Mang đi ${i.needs_boil ? 'tách hạt' : cookVerb(i)}`, (z) => cook(i, z, 'soaked'), <>{i.needs_boil ? `Đã luộc ${g1(i.soaked)} g` : soakNote(i)}{v && keep > 0.5 ? <> · <b style={warnC}>còn ngâm lại {g1(keep)} g</b></> : null}</>); })}</Card>}
      {only.length > 0 && <Card t="Chỉ ngâm, vớt ra là cân">{only.map((i) => weighRow(i, `l${i.id}`, soakedFor(f, i, plan), soakNote(i)))}</Card>}
      {must.length > 0 && <Card t="Mang hàng gốc đi nấu" sub="Loại không cần ngâm">{must.map(rawRow)}</Card>}
      {wait.length > 0 && <Card t="Còn phải ngâm trước" r={<LinkBtn onClick={() => { setPick({ ...pick, 0: plan!.id }); setTab(0); }}>Mở Ngâm</LinkBtn>} sub={wait.map((i) => `${i.name} ${g1(wOf(i.id)!.raw)} g`).join(', ')} />}
      {plan && !f.cooking.length && !soaked.length && !only.length && !must.length && !wait.length && <Card t="Không còn gì phải nấu" sub="Hàng sẵn dùng đủ cho kế hoạch này." />}
      {addMore(rest.map(rawRow), plan ? 'Nấu loại khác' : 'Nấu một loại')}
      {inc.length > 0 && <Card t="Nhận từ bếp" r={f.pending ? <LinkBtn onClick={() => nav('/giao-hang')}>Đang giao</LinkBtn> : <b className="small" style={warnC}>Bếp chưa giao</b>} sub={`${inc.map((x) => `${item(x.raw_id)?.name} ${g1(x.qty)} g`).join(', ')}. Nhận hàng xong mới chia ly được món có loại này.`} />}
      {f.done.weighs.length > 0 && <Card t="Đã cân">{f.done.weighs.map((x) => doneRow(x.id, item(x.raw_id)?.name || '', `${g1(x.qty)} g ${x.soaked ? 'đã ngâm' : 'gốc'}, cân được ${g1(x.out)} g${x.skipped ? ' (đã nằm trong số kiểm kho)' : ''} · ${whenTxt(x.at)} · ${x.by}`, () => undo('weigh', x.id, `cân ${g1(x.out)} g ${item(x.raw_id)?.name}`)))}</Card>}
    </>;
  } else {
    const row = (id: string, s: ReactNode) => { const p = f.products.find((x) => x.id === id)!; return <CupRow key={id} id={id} name={p.name} s={s} v={cupOf(id)} set={(n) => { setErr(null); setCups({ ...cups, [id]: n }); }} />; };
    const full = sp.filter((x) => x.can >= x.todo), part = sp.filter((x) => x.can < x.todo);
    const sub = (x: { product_id: string; todo: number }) => { const c = w!.cups.find((z) => z.product_id === x.product_id)!; return `Kế hoạch ${c.plan} ly${c.todo < c.plan ? `, còn ${c.todo}` : ''}`; };
    const missTxt = (ids: string[]) => ids.map((id) => { const i = item(id); const pots = f.cooking.some((c) => c.raw_id === id); return `${i?.name || f.others.find((o) => o.id === id)?.name} ${pots ? 'nấu xong chưa cân' : i && f.incoming.some((z) => z.raw_id === id) && i.src === 'kitchen' ? 'chưa nhận từ bếp' : 'chưa đủ'}`; }).join(', ');
    body = <>
      <div className="row" style={{ gap: 8 }}><span className="small muted grow">Chia xong để ở</span><Seg w={210} l={['Sẵn dùng', 'Cấp đông']} on={frozen ? 1 : 0} set={(i) => setFrozen(i === 1)} /></div>
      {full.length > 0 && <Card t="Đủ hàng để chia">{full.map((x) => row(x.product_id, sub(x)))}</Card>}
      {part.length > 0 && <Card t="Chưa đủ hàng">{part.map((x) => row(x.product_id, <>{sub(x)}. <b style={warnC}>{missTxt(x.miss)}</b></>))}</Card>}
      {plan && !todo.length && <Card t={w!.cups.length ? 'Đã chia đủ ly của kế hoạch' : 'Kế hoạch này không giao theo ly'} sub={w!.cups.length ? undefined : 'Hàng giao theo gam đã nấu, không cần chia ở bếp.'} />}
      {addMore([...(w?.cups || []).filter((c) => !c.todo).map((c) => row(c.product_id, `Đã đủ ${c.plan} ly kế hoạch`)), ...others.map((p) => row(p.id, p.fresh > 0 ? `Kho còn ${g1(p.fresh)} ly` : undefined))], plan ? 'Món ngoài kế hoạch' : 'Chọn món để chia')}
      {f.done.splits.length > 0 && <Card t="Đã chia">{f.done.splits.map((x) => { const p = f.products.find((z) => z.id === x.product_id); return doneRow(x.id, `${p?.name || 'Món'} · ${x.cups} ly${x.frozen ? ' cấp đông' : ''}`, `${whenTxt(x.at)} · ${x.by}`, () => undo('split', x.id, `chia ${x.cups} ly ${p?.short}`)); })}</Card>}
    </>;
  }

  return (
    <div className="screen">
      <Header title="Chế biến" sub={outlet.name} back="/" right={<LinkBtn onClick={() => nav('/bep/che-bien/kho')} style={{ padding: '0 8px' }}>Lịch sử</LinkBtn>} />
      <main className={`main no-nav ${tab === 2 ? 'with-bar' : ''}`}>
        {plan ? <Kp t={`${planName} ${dm(plan.for_date)}${f.kitchen || cupTotal ? ` · ${plan.cups.reduce((a, c) => a + c.cups, 0)} ly` : ''}`} s={tomorrow ? 'Ngâm hôm nay, sáng mai mới nấu' : f.kitchen ? f.outlets.map((o) => { const c = plan.cups.filter((x) => x.outlet_id === o.id), n = c.reduce((a, x) => a + x.cups, 0); return n ? `${o.name} ${n} ly${c.every((x) => x.form === 'gram') ? ' (giao gam)' : c.some((x) => x.form === 'gram') ? ' (một phần giao gam)' : ''}` : ''; }).filter(Boolean).join(', ') : `Đủ bán ${plan.days || f.set.plan_days} ngày`} b="Sửa" onClick={() => nav(`/bep/ke-hoach?ngay=${plan.for_date}`)} />
          : <Kp t={f.kitchen ? 'Chưa có kế hoạch nấu-giao' : 'Chưa có kế hoạch nấu'} s="Vẫn ghi ngâm, nấu, chia ly được" b="Lập kế hoạch" onClick={() => nav('/bep/ke-hoach')} />}
        {plans.length > 1 && <Seg l={plans.map((p) => `${dayWord(p.for_date, f.today).replace(/^./, (c) => c.toUpperCase())} ${dm(p.for_date)}`)} on={plans.findIndex((p) => p.id === plan?.id)} set={(i) => { setPick({ ...pick, [tab]: plans[i].id }); setCups({}); }} />}
        <Seg l={[<>Ngâm{count(soakDone, nSoak.length)}</>, <>Nấu{count(cookDone, cookTotal)}</>, <>Chia ly{count(cupTotal - cupLeft, cupTotal)}</>]} on={tab} set={(i) => { setTab(i); setErr(null); setParams({ buoc: ['ngam', 'nau', 'chia'][i] }, { replace: true }); }} />
        {err && <div className="alert error small" role="alert">{err}</div>}
        {body}
        {at ? <div className="row" style={{ gap: 8 }}><label className="small grow" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Việc làm lúc<input type="datetime-local" className="input sm" value={at} min={`${addDay(f.today, -2)}T00:00`} max={`${f.today}T${hm(new Date(now).toISOString())}`} onChange={(e) => setAt(e.target.value)} /></label><LinkBtn onClick={() => setAt('')} style={{ alignSelf: 'flex-end' }}>Dùng giờ hiện tại</LinkBtn></div>
          : <LinkBtn onClick={() => setAt(`${f.today}T${hm(new Date(now).toISOString())}`)} style={{ alignSelf: 'flex-start', fontWeight: 500 }}>Làm từ trước mà quên ghi? Chọn giờ làm</LinkBtn>}
      </main>
      {tab === 2 && <div className="bar no-nav">{lack.length > 0 && <span className="small" style={warnC}>{lack.map((x) => `${x.name} thiếu ${g1(x.q - x.have)} g`).join(', ')}</span>}<button type="button" className="btn lg block" disabled={!nCups || !!busy} onClick={() => { setWhy(0); setAsk(lack.length ? { kind: 'short', msg: '' } : { kind: 'review' }); }}>{nCups ? `Chia ${nCups} ly` : 'Chọn số ly để chia'}</button></div>}
      {ask?.kind === 'off' && <Sheet t={`${ask.name} cân được ${g1(ask.q)} g?`} onClose={() => setAsk(null)}><span className="small">{g1(ask.raw)} g gốc thường ra khoảng {g1(ask.est)} g. {ask.q > ask.est * 5 ? `Số vừa nhập gấp hơn ${Math.floor(ask.q / ask.est)} lần, có thể gõ dư một số 0.` : ask.q * 5 < ask.est ? 'Số vừa nhập ít hơn nhiều, có thể gõ thiếu một số 0.' : `Số vừa nhập lệch ${Math.round((Math.abs(ask.q - ask.est) / ask.est) * 100)}%.`}</span>
        <button type="button" className="btn lg block" onClick={() => setAsk(null)}>Sửa lại số cân</button><button type="button" className="btn secondary lg block" disabled={!!busy} onClick={ask.go}>Đúng, lưu {g1(ask.q)} g</button></Sheet>}
      {ask?.kind === 'counted' && <Sheet t={`Đã kiểm kho ${ask.name}`} onClose={() => setAsk(null)}><span className="small">{ask.msg}</span><Choice on={pot === 'outside'} onClick={() => setPot('outside')} t="Chưa đếm, nồi để ra ngoài" s="Cộng số cân này vào kho" /><Choice on={pot === 'counted'} onClick={() => setPot('counted')} t="Đã đếm luôn nồi này" s="Kho giữ số vừa kiểm, không cộng thêm" /><button type="button" className="btn lg block" disabled={!!busy} onClick={() => ask.go(pot)}>Lưu</button></Sheet>}
      {ask?.kind === 'review' && <Sheet t={`Chia ${nCups} ly`} onClose={() => setAsk(null)}><section style={{ display: 'flex', flexDirection: 'column' }}><span className="strong" style={{ paddingBottom: 4 }}>Trừ hàng sẵn dùng</span>{use.map((u) => <div key={u.id} className="row between" style={{ padding: '6px 0' }}><span>{u.name}</span><span className="num">−{g1(u.q)} g</span></div>)}<div className="row between strong" style={{ padding: '6px 0', borderTop: line }}><span>Cộng vào kho ly{frozen ? ' cấp đông' : ''}</span><span className="num">+{nCups} ly</span></div></section><button type="button" className="btn lg block" disabled={!!busy} onClick={() => doSplit(false)}>{busy ? 'Đang ghi…' : `Ghi ${nCups} ly`}</button></Sheet>}
      {ask?.kind === 'short' && <Sheet t={`Không đủ hàng cho ${nCups} ly`} onClose={() => setAsk(null)}><span className="small">{ask.msg || lack.map((x) => `${x.name} cần ${g1(x.q)} g, app đang ghi ${g1(x.have)} g, thiếu ${g1(x.q - x.have)} g`).join('. ') + '.'}</span>
        <Choice on={why === 0} onClick={() => setWhy(0)} t="Có nấu thêm mà quên ghi" s="Mở bước Nấu để ghi số gốc và số cân được" /><Choice on={why === 1} onClick={() => setWhy(1)} t="Cân sai lúc nãy" s="Mở bước Nấu, hoàn tác lần cân rồi cân lại" /><Choice on={why === 2} onClick={() => setWhy(2)} t={`Vẫn chia ${nCups} ly`} s="Trừ đủ số gam. Phần thiếu để âm tới lần kiểm kho sau" />
        <button type="button" className="btn lg block" disabled={!!busy} onClick={() => { if (why === 2) doSplit(true); else { setAsk(null); setTab(1); } }}>{busy ? 'Đang ghi…' : 'Tiếp tục'}</button><button type="button" className="btn secondary lg block" onClick={() => setAsk(null)}>Sửa số ly</button></Sheet>}
      {toast.node}
    </div>
  );
}

/** CT08: từng loại đang có ở bước nào, và các lần ghi gần đây. */
type Ev = { seq: number; tbl: string; ref: string; reason: string; at: string; by: string; moves: { state: 'goc' | 'ngam' | 'san' | 'dong'; qty: number }[]; info: { cups?: number; product?: string; raw?: number; out?: number; one?: boolean; code?: string } | null };
const ST = { goc: 'Gốc', ngam: 'Đang ngâm', san: 'Sẵn dùng', dong: 'Cấp đông' };
const evTitle = (e: Ev) => { const back = e.reason === 'reversal' ? 'Hoàn tác: ' : ''; const i = e.info || {};
  if (e.tbl === 'cup_batches') return `${back}Chia ${i.cups} ly ${i.product}`;
  if (e.tbl === 'soak_batches') return `${back}Ngâm`;
  if (e.tbl === 'cook_batches') return e.moves.some((m) => m.qty > 0 && m.state === 'san') || e.moves.some((m) => m.state === 'san') ? `${back}Cân sẵn dùng${i.out ? ` ${g1(i.out)} g` : ''}` : `${back}Mang đi nấu`;
  if (e.tbl === 'stock_transfers') return `${e.reason === 'transfer_in' ? 'Nhận' : e.reason === 'reversal' ? 'Hủy' : 'Giao'} ${i.code || 'phiếu'}`;
  return ({ sale_packaging: 'Bán', waste: 'Hủy hàng hỏng', purchase: 'Nhập hàng', freeze_in: 'Cấp đông', batch_use: 'Dùng để nấu', reversal: 'Hoàn tác' } as Record<string, string>)[e.reason] || (/count|adjust/.test(e.reason) ? 'Kiểm kho' : 'Điều chỉnh'); };
export function FlowStates({ f }: { f: Flow }) {
  const { outlet } = useApp();
  const [params, setParams] = useSearchParams();
  const id = params.get('loai') || '', i = f.items.find((x) => x.id === id);
  const { data, loading } = useLoad(async (oid) => { if (!id) return []; const { data: d, error } = await supabase.rpc('fn_flow_history', { p_outlet: oid, p_raw: id }); if (error) throw error; return d as Ev[]; }, [id]);
  const cooking = (rid: string) => f.cooking.filter((c) => c.raw_id === rid).reduce((a, c) => a + c.qty, 0);
  if (!i) return (
    <div className="screen"><Header title="Đang có ở từng bước" sub={outlet?.name} back="/bep/che-bien" /><main className="main no-nav"><Card t="Bấm một loại để xem các lần ghi">
      {f.items.map((x) => <button key={x.id} type="button" onClick={() => setParams({ loai: x.id })} className="row between" style={{ width: '100%', border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', textAlign: 'left', borderTop: line, padding: '10px 0', gap: 8 }}><Col><span className="strong">{x.name}</span><span className="xs muted">Gốc {g1(x.raw)} g{x.needs_soak ? ` · ngâm ${g1(x.soaked)} g` : ''} · nấu {g1(cooking(x.id))} g · sẵn dùng {g1(x.ready)} g</span></Col><Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} /></button>)}</Card></main></div>);
  const box = (t: string, v: string, on?: boolean) => <span key={t} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '10px 2px', borderRadius: 12, background: on ? 'var(--brand)' : 'var(--bg-200)', color: on ? '#fff' : undefined }}><strong className="num" style={{ ...nw, fontSize: 13 }}>{v}</strong><span style={{ ...nw, fontSize: 11, opacity: 0.85 }}>{t}</span></span>;
  return (
    <div className="screen"><Header title={i.name} sub={outlet?.name} back={() => setParams({})} /><main className="main no-nav">
      <Card t="Đang có ở từng bước"><div className="row" style={{ gap: 4, paddingBottom: 8 }}>{box('Gốc', `${g1(i.raw)} g`)}{i.needs_soak && box('Ngâm', `${g1(i.soaked)} g`)}{!i.soak_only && box('Nấu', `${g1(cooking(i.id))} g`)}{box('Sẵn dùng', `${g1(i.ready)} g`, true)}</div></Card>
      <Card t="Đã ghi" sub="14 ngày gần đây. Sai thì hoàn tác ở màn Chế biến, từ lần mới nhất trở về trước.">{loading && !data ? <Loading /> : data?.length ? data.map((e) => <div key={`${e.seq}`} style={{ borderTop: line, padding: '9px 0' }}><Col><span className="strong small">{evTitle(e)}</span><span className="small">{e.moves.map((m) => `${ST[m.state]} ${m.qty > 0 ? '+' : ''}${g1(m.qty)} g`).join(', ')}</span><span className="xs muted">{hm(e.at)}, {dm(dayOfIso(e.at))} · {e.by}</span></Col></div>) : <span className="small muted" style={{ borderTop: line, padding: '10px 0' }}>Chưa có lần ghi nào.</span>}</Card>
      <Card t="Tỷ lệ ước lượng" r={<strong className="num">{i.ratio.toLocaleString('vi-VN')}</strong>} sub="Một gam gốc ra khoảng bấy nhiêu gam sẵn dùng. Chỉ để gợi ý lấy bao nhiêu gốc, kho luôn ghi theo số cân." />
    </main></div>);
}
