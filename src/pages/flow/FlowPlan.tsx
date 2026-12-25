import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { uuid } from '../../lib/format';
import { errorText } from '../../lib/supabase';
import { deletePlan } from '../../lib/deliveryPlan';
import { Header, Icon, reasonDialog } from '../../components/ui';
import { Card, Choice, Clock, Col, CupRow, Kp, LinkBtn, Need, Num, Seg, Sheet, Tick, addDay, dayOfIso, dayWord, dm, g1, green, hm, line, numOf, nw, plain, red, warnC } from '../../components/FlowBits';
import { canCup, cupsOfOutlet, draftOf, draftWork, fitSoaked, flowErrorText, gramRows, heldRows, hintOf, lateSoaks, livePlans, lockPayload, newDraft, pieces, planProducts, pos, powderRow, rpcFlow, soakBy, suggestCups, supplyLow, supplySuggest, surplusDraft, type Draft, type Flow, type FlowOutlet, type Form, type Surplus, type SurplusMode, type Work } from '../../lib/flow';

/**
 * Kế hoạch nấu-giao của bếp (KG01–KG05, KG07–KG10, KG14–KG16) và Kế hoạch nấu của chi nhánh (KN01, KN02).
 * Tùng 25/12: hai dạng giao là ly đong sẵn và gam đã nấu; không giao hàng gốc theo kế hoạch; cacao, matcha chỉ báo còn đủ mấy ly;
 * vật tư tùy chọn; bếp còn đồ đã nấu thì giao hết tới mức bán kịp; hạt phải ngâm đủ 8 tiếng nên lập kế hoạch từ hôm trước.
 */
type View = 'ly' | 'du' | 'xem' | 'hat' | 'bot' | 'phieu' | 'vattu';

export default function FlowPlanPage({ f, reload }: { f: Flow; reload: () => Promise<void> }) {
  const { outlet, canManage, bump } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const kit = f.kitchen, tomorrow = addDay(f.today, 1), plans = livePlans(f);
  const [day, setDay] = useState(() => { const d = params.get('ngay'); return d && d >= f.today ? d : tomorrow; });
  const [draft, setDraft] = useState<Draft>(() => newDraft(f, day));
  const [oi, setOi] = useState(0);
  const [gram, setGram] = useState(false);
  const [view, setView] = useState<View>('ly');
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  const [sheet, setSheet] = useState<'how' | 'late' | null>(null);
  const [keep, setKeep] = useState(0);
  const [sur, setSur] = useState<{ base: Draft; modes: Record<string, SurplusMode> } | null>(null);
  const [added, setAdded] = useState<Surplus[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId, setClientId] = useState(uuid);
  // Máy khác vừa chốt bản mới của ngày này: nạp bản đó để không ghi đè
  const stale = useRef(false);
  useEffect(() => { if (stale.current) { stale.current = false; setDraft(newDraft(f, day)); setAdded([]); setSeen({}); setView('ly'); } }, [f]);
  const work = useMemo(() => draftWork(f, draft), [f, draft]);
  const item = (id: string) => f.items.find((i) => i.id === id)!, prod = (id: string) => f.products.find((p) => p.id === id)!;
  if (!outlet) return null;

  const old = f.plans.find((p) => p.id === draft.id) || null;
  const title = kit ? 'Kế hoạch nấu-giao' : 'Kế hoạch nấu';
  // Chi nhánh không nhận loại nào từ bếp thì không nằm trong kế hoạch của bếp
  const outs = f.outlets.filter((o) => !kit || planProducts(f, o).length > 0), o = outs[Math.min(oi, outs.length - 1)];
  const off = kit ? f.outlets.filter((x) => !outs.includes(x)) : [];
  const total = outs.reduce((a, x) => a + cupsOfOutlet(draft, x.id), 0);
  const formOf = (x: FlowOutlet): Form => (kit ? draft.form[x.id] || 'gram' : 'cup');
  const edit = (d: Draft) => { setErr(null); setDraft({ ...d, extra: {} }); setAdded([]); setSeen({}); };
  const setCup = (id: string, n: number) => edit({ ...draft, cups: { ...draft.cups, [o.id]: { ...draft.cups[o.id], [id]: n } } });
  const goDay = (d: string) => { setDay(d); edit(newDraft(f, d)); };
  const setDays = (n: number) => { const c: Draft['cups'] = { ...draft.cups }; for (const x of outs) c[x.id] = Object.fromEntries(planProducts(f, x).map((p) => { const z = x.products.find((q) => q.id === p.id)!; return [p.id, suggestCups(z.avg, n, z.cups)]; })); edit({ ...draft, days: n, cups: c }); };
  const top = () => window.scrollTo(0, 0);
  const go = (v: View) => { setView(v); setErr(null); top(); };

  function next() {
    if (!total) return setErr('Kế hoạch chưa có món nào. Nhập số ly cho ít nhất một món rồi bấm lại.');
    if (day === f.today && lateSoaks(f, draft, Date.parse(f.now)).length) { setKeep(0); return setSheet('late'); }
    toSurplus(draft);
  }
  function toSurplus(d: Draft) {
    setSheet(null);
    const r = surplusDraft(f, d);
    if (kit && !added.length && r.rows.length) { setSur({ base: d, modes: {} }); return go('du'); }
    go(kit ? 'xem' : 'hat');
  }
  async function lock() {
    setBusy(true); setErr(null);
    try { await rpcFlow('fn_flow_lock_plan', lockPayload(f, draft, outlet!.id, clientId)); bump(); await reload(); nav('/bep/che-bien?buoc=' + (day > f.today ? 'ngam' : 'nau'), { replace: true }); }
    catch (e) { setErr(flowErrorText('Chưa chốt được', e, 'Chốt')); setClientId(uuid()); if (hintOf(e) === 'RELOAD') { stale.current = true; await reload(); } }
    finally { setBusy(false); }
  }
  async function remove() {
    const r = await reasonDialog({ title: `Xóa kế hoạch ${dm(day)}?`, text: 'Phần đã ngâm, nấu, chia ly vẫn giữ trong kho.', ok: 'Xóa', danger: true, reason: { label: 'Lý do', placeholder: 'Ví dụ: lập nhầm ngày', required: true } });
    if (!r || !old) return;
    try { await deletePlan(old.id, r); bump(); await reload(); setDraft({ ...draft, id: null }); nav('/', { replace: true }); } catch (e) { setErr(`Chưa xóa được: ${errorText(e)}`); }
  }

  const by = new Date(soakBy(f, day)).toISOString(), late = Date.parse(f.now) > Date.parse(by), needSoak = work.items.some((w) => item(w.id).needs_soak && w.raw > 0);
  const clock = needSoak && (late ? <Clock late t={`Đã qua giờ ngâm muộn nhất, ${hm(by)} ${dm(dayOfIso(by))}`} s={`Ngâm bây giờ thì ${hm(new Date(Date.parse(f.now) + f.set.soak_hours * 3600_000).toISOString())} mới đủ ${f.set.soak_hours} tiếng. Vẫn chốt được`} /> : <Clock t={`Ngâm trước ${hm(by)} ${dayWord(dayOfIso(by), f.today)}`} s={`Đủ ${f.set.soak_hours} tiếng để bắt đầu nấu lúc ${f.set.cook_start} ${dayWord(day, f.today)}`} />);
  const sum = (x: FlowOutlet) => { const n = f.products.reduce((a, p) => a + (formOf(x) === 'cup' && canCup(f, x, p) ? draft.cups[x.id]?.[p.id] || 0 : 0), 0), k = gramRows(f, draft, x).filter((r) => r.give > 0).length; return [n ? `${n} ly` : '', k ? `${k} loại đã nấu` : ''].filter(Boolean).join(', ') || '0 ly'; };
  // Luôn hiện tên chi nhánh, kể cả khi chỉ có một, để biết đang nhập cho nơi nào
  const tabs = (kit || outs.length > 1) && <div style={{ display: 'flex', borderBottom: line, margin: '-4px 0 0' }}>{outs.map((x, i) => <button key={x.id} type="button" aria-pressed={x.id === o.id} onClick={() => setOi(i)} style={{ ...plain, flex: 1, minWidth: 0, textAlign: 'center', padding: '4px 2px 9px', marginBottom: -1, borderBottom: x.id === o.id ? '2.5px solid var(--brand)' : '2.5px solid transparent', display: 'flex', flexDirection: 'column' }}><span className={`small ${x.id === o.id ? 'strong' : 'muted'}`} style={{ ...(x.id === o.id ? green : {}), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.name}</span><span className="xs muted">{sum(x)}</span></button>)}</div>;
  const errBox = err && <span className="err">{err}</span>;
  const shell = (t: string, sub: ReactNode, back: string | (() => void), main: ReactNode, bar: ReactNode, sh?: ReactNode) => <div className="screen" key={view}><Header title={t} sub={sub} back={back} right={view === 'ly' && kit ? <LinkBtn onClick={() => nav('/bep/ke-hoach/lich-su')} style={{ padding: '0 8px' }}>Lịch sử</LinkBtn> : undefined} /><main className="main no-nav with-bar">{main}</main><div className="bar no-nav">{errBox}{bar}</div>{sh}</div>;
  const seenBar = (k: string) => <button type="button" className="btn lg block" onClick={() => { setSeen({ ...seen, [k]: true }); go('xem'); }}>Đã xem</button>;

  if (!o) return <div className="screen"><Header title={title} sub={outlet.name} back="/" /><main className="main no-nav"><Kp t="Không chi nhánh nào nhận đồ nấu từ bếp" s="Mọi loại đang đặt tự nấu ở chi nhánh, nên bếp không cần kế hoạch nấu-giao." b={canManage ? 'Đổi' : undefined} onClick={() => nav('/bep/nguon')} /></main></div>;

  // ===== KG14: bếp còn đồ đã nấu =====
  if (view === 'du' && sur) {
    const r = surplusDraft(f, sur.base, sur.modes);
    const setMode = (id: string, m: SurplusMode) => setSur({ ...sur, modes: { ...sur.modes, [id]: m } });
    const oname = (id: string) => f.outlets.find((x) => x.id === id)?.name;
    return shell('Bếp còn đồ đã nấu', `${title} ${dm(day)}`, () => go('ly'), <>
      <span className="small muted">Phần đã nấu nhiều hơn kế hoạch cần. App chọn giao hết nếu chi nhánh bán kịp trước hạn.</span>
      <Card>{r.rows.map((s, i) => <div key={s.id} style={{ borderTop: i ? line : 0, padding: i ? '12px 0' : '0 0 12px' }}>
        <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}><Col><span className="strong">{item(s.id).name}</span><span className="small muted">Có {g1(s.have)} g, cần {g1(s.need)} g</span></Col>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', ...nw }}><b className="num">Giao {s.give >= s.have && s.give > s.need ? 'hết ' : ''}{g1(s.give)} g</b>
            {s.mode !== 'need' && s.give > s.need && <LinkBtn onClick={() => setMode(s.id, 'need')}>Chỉ giao {g1(s.need)} g</LinkBtn>}{s.mode !== 'fit' && <LinkBtn onClick={() => setMode(s.id, 'fit')}>Giao tới mức bán kịp</LinkBtn>}{s.mode !== 'all' && s.capped && <LinkBtn onClick={() => setMode(s.id, 'all')}>Vẫn giao hết</LinkBtn>}</span></div>
        {s.capped && s.mode === 'fit' && <span className="small" style={{ ...warnC, display: 'block', marginTop: 4 }}>Chỉ bán kịp {g1(s.give)} g{s.until ? ` trước hạn ${dm(s.until)}` : ''}, bếp giữ {g1(s.have - s.give)} g</span>}
        {s.adds.map((a) => <span key={a.outlet_id + a.product_id} className="small" style={{ display: 'block', marginTop: 4 }}>{oname(a.outlet_id)}: {prod(a.product_id).short} từ {a.from} lên <b>{a.to} ly</b></span>)}</div>)}</Card></>,
      <><span className="small muted">{outs.map((x) => { const n = cupsOfOutlet(r.draft, x.id) - cupsOfOutlet(sur.base, x.id); return n ? `${x.name} thêm ${n} ly` : ''; }).filter(Boolean).join(', ') || 'Giữ nguyên số ly'}</span><button type="button" className="btn lg block" onClick={() => { setDraft(r.draft); setAdded(r.rows); setSeen({}); go('xem'); }}>Dùng số này</button></>);
  }

  // ===== KG03, KN02: hạt cần nấu =====
  const nd = (w: Work) => { const i = item(w.id); return <div key={w.id} style={{ borderTop: line, padding: '9px 0' }}><div className="row between" style={{ gap: 8 }}><span className="strong">{i.name}</span><span className="small num" style={nw}>{w.raw ? <>lấy <b>{g1(w.raw)} g</b>{pieces(i, w.raw) && `, ${pieces(i, w.raw)}`}</> : <b style={green}>đã đủ</b>}</span></div>
    {w.short > 0 && <div className="row between"><b className="xs" style={red}>Kho gốc còn {g1(pos(i.raw))} g, thiếu {g1(w.short)} g</b><LinkBtn style={{ fontSize: 12 }} onClick={() => nav('/kho/nhap')}>Nhập hàng</LinkBtn></div>}<Col><Need w={w} /></Col></div>; };
  const lack = work.items.filter((w) => w.short > 0);
  if (view === 'hat') {
    const a = work.items.filter((w) => item(w.id).needs_soak), b = work.items.filter((w) => !item(w.id).needs_soak);
    const inc: Record<string, number> = {};
    if (!kit) for (const p of f.products) for (const r of p.recipe) if (f.items.find((i) => i.id === r.id)?.src === 'kitchen') inc[r.id] = (inc[r.id] || 0) + r.g * (draft.cups[o.id]?.[p.id] || 0);
    const incRows = Object.entries(inc).filter(([, q]) => q > 0);
    return shell(kit ? 'Hạt cần nấu' : 'Nguyên liệu cần', `${title} ${dm(day)} · ${total} ly`, () => go(kit ? 'xem' : 'ly'), <>
      <div className="row xs muted" style={{ gap: 12, flexWrap: 'wrap' }}>{[['var(--brand)', 'Sẵn dùng'], ['#9CC3AC', 'Đang ngâm, nấu'], ['#EBD3A8', 'Phải làm thêm']].map(([c, t]) => <span key={t} className="row" style={{ gap: 5 }}><span style={{ width: 14, height: 6, borderRadius: 3, background: c }} />{t}</span>)}</div>
      {clock}
      {a.length > 0 && <Card t="Phải ngâm trước" r={<span className="xs muted">{a.length} loại</span>}>{a.map(nd)}</Card>}
      {b.length > 0 && <Card t="Nấu thẳng" r={<span className="xs muted">{b.length} loại</span>}>{b.map(nd)}</Card>}
      {!work.items.length && <Card t={kit ? 'Không có loại nào phải nấu' : 'Không có loại nào tự nấu'} />}
      {incRows.length > 0 && <Card t="Nhận từ bếp, không phải nấu" sub="Theo cài đặt của chủ cơ sở">{incRows.map(([id, q]) => { const x = f.incoming.find((z) => z.raw_id === id && z.for_date === day), have = pos(f.outlets.find((z) => z.id === o.id)?.ready[id]); return <div key={id} className="row between" style={{ borderTop: line, padding: '8px 0', gap: 8 }}><Col><span className="strong small">{item(id).name}</span><span className="xs strong" style={x || have >= q ? green : warnC}>{x ? `Kế hoạch của bếp giao ${g1(x.qty)} g${x.ready ? ', bếp đã có sẵn' : ', bếp chưa nấu xong'}` : have >= q ? `Chi nhánh đang có ${g1(have)} g` : 'Bếp chưa có trong kế hoạch, báo bếp'}</span></Col><span className="num strong" style={nw}>{g1(q)} g</span></div>; })}</Card>}</>,
      kit ? seenBar('hat') : <>{lack.length > 0 && <span className="small" style={warnC}>{lack.map((w) => item(w.id).name).join(', ')} thiếu, vẫn chốt được</span>}<button type="button" className="btn lg block" disabled={busy} onClick={lock}>{busy ? 'Đang chốt…' : needSoak ? 'Chốt, bắt đầu ngâm' : 'Chốt kế hoạch'}</button></>);
  }
  // ===== KG04: cacao, matcha =====
  if (view === 'bot') return shell('Cacao và matcha', 'Chỉ để xem, không tính vào kế hoạch', () => go('xem'), <>
    {f.outlets.map((x) => { const rows = f.powders.filter((p) => x.products.some((z) => p.products?.includes(z.id))).map((p) => ({ p, r: powderRow(f, x, p) })); return rows.length > 0 && <Card key={x.id} t={x.name} r={rows.some((z) => z.r.need) ? <LinkBtn onClick={() => nav(`/giao-hang/moi?den=${x.id}&nhom=raw`)}>Lập phiếu giao</LinkBtn> : undefined}>{rows.map(({ p, r }) => <div key={p.id} className="row between" style={{ borderTop: line, padding: '9px 0', gap: 8 }}><Col><span className="strong small">{p.name}</span><span className="xs muted">{r.qty < 0 ? 'Sổ đang âm, tính như hết' : `Còn ${g1(r.qty)} g`} · bán {g1(r.avg)} ly/ngày</span></Col><span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}><strong className="num" style={nw}>đủ {g1(r.cups)} ly</strong><span className="xs strong" style={r.need ? red : green}>{r.need ? 'Cần nhập thêm' : 'Chưa cần nhập'}</span></span></div>)}</Card>; })}
    <span className="xs muted">Tính theo {f.powders.filter((p) => p.g).map((p) => `${g1(p.g!)} g ${p.name.toLowerCase()}`).join(', ')} mỗi ly. Báo cần nhập khi còn không quá {f.set.low_days} ngày bán.</span></>, seenBar('bot'));
  // ===== Phiếu từng chi nhánh =====
  if (view === 'phieu') return shell('Phiếu từng chi nhánh', `Giao ${dayWord(day, f.today)}, ${dm(day)}`, () => go('xem'), <>
    <span className="small muted">Chưa lập phiếu lúc này. Nấu, chia xong thì mở Phiếu giao, app điền sẵn theo số dưới đây.</span>
    {outs.filter((x) => cupsOfOutlet(draft, x.id) > 0).map((x) => { const cup = f.products.filter((p) => (draft.cups[x.id]?.[p.id] || 0) > 0 && formOf(x) === 'cup' && canCup(f, x, p)), gr = gramRows(f, draft, x).filter((r) => r.give > 0), pk = f.packs.filter((p) => draft.pack[x.id]?.[p.id]);
      return <Card key={x.id} t={x.name} r={<LinkBtn onClick={() => { setOi(outs.indexOf(x)); go('ly'); }}>Sửa</LinkBtn>} sub={sum(x)}>{[...cup.map((p) => [p.name, `${draft.cups[x.id][p.id]} ly`]), ...gr.map((r) => [`${item(r.raw_id).name} ${item(r.raw_id).ready_label || 'sẵn dùng'}`, `${g1(r.give)} g`]), ...pk.map((p) => [p.name, `${g1(draft.pack[x.id][p.id])} ${p.unit === 'cai' ? 'cái' : p.unit}`])].map(([a, b]) => <div key={a} className="row between small" style={{ padding: '4px 0', gap: 8 }}><span>{a}</span><b className="num" style={nw}>{b}</b></div>)}{heldRows(f, draft, x).map((r) => <span key={r.raw_id} className="xs" style={{ ...warnC, padding: '4px 0' }}>Không giao {item(r.raw_id).name}: {r.how.map((h) => `${h.cups} ly ${h.product}`).join(', ')} cần {g1(r.need)} g, chi nhánh còn {g1(pos(x.ready[r.raw_id]))} g</span>)}</Card>; })}</>, seenBar('phieu'));
  // ===== KG05: vật tư =====
  if (view === 'vattu') {
    const setP = (id: string, v: string) => { const n = numOf(v); setDraft({ ...draft, pack: { ...draft.pack, [o.id]: { ...draft.pack[o.id], [id]: Number.isNaN(n) || n == null ? 0 : n } } }); };
    const rows = f.packs.map((p) => ({ p, s: o.supplies[p.id] })), low = rows.filter((r) => supplyLow(f, r.s)), rest = rows.filter((r) => !low.includes(r)), n = Object.values(draft.pack[o.id] || {}).filter((q) => q > 0).length;
    const row = ({ p, s }: (typeof rows)[number]) => { const u = p.unit === 'cai' ? '' : ` ${p.unit}`, days = s && s.use > 0 ? Math.floor(pos(s.qty) / s.use) : null, v = draft.pack[o.id]?.[p.id] || 0; return <div key={p.id} style={{ borderTop: line, padding: '9px 0', display: 'flex', flexDirection: 'column', gap: 7 }}><div className="row between" style={{ gap: 10 }}><Col><span className="strong small">{p.name}</span><span className="xs muted">{s && s.qty < 0 ? <><b style={warnC}>Sổ đang âm {g1(-s.qty)}{u}</b>, tính như còn 0</> : `Còn ${g1(s?.qty || 0)}${u}`}{days != null ? `, đủ ${days} ngày` : ''} · bếp có {g1(p.qty)}{u}</span></Col><Num w={104} whole={p.unit === 'cai'} u={p.unit} v={v ? String(v).replace('.', ',') : ''} ph="0" set={(z) => setP(p.id, z)} label={`Giao ${p.name}`} /></div>
      {s && s.use > 0 && <div className="row" style={{ gap: 6 }}>{[7, 30].map((d) => { const q = supplySuggest(s.use, s.qty, d); return q > 0 && <button key={d} type="button" className="xs strong" onClick={() => setP(p.id, String(q))} style={{ ...plain, ...green, ...nw, border: '1px solid var(--border)', borderRadius: 10, padding: '6px 10px' }}>{d} ngày: {g1(q)}</button>; })}</div>}{v > pos(p.qty) && <b className="xs" style={warnC}>Bếp chỉ có {g1(pos(p.qty))}{u}, lúc lập phiếu phải bớt</b>}</div>; };
    return shell('Vật tư', 'Tùy chọn · gõ số bất kỳ hoặc bấm gợi ý', () => go('xem'), <>
      {outs.length > 1 && <Seg l={outs.map((x) => `${x.name} · ${f.packs.filter((p) => supplyLow(f, x.supplies[p.id])).length}`)} on={outs.indexOf(o)} set={setOi} />}
      {low.length > 0 && <Card t="Sắp hết">{low.map(row)}</Card>}<Card t={low.length ? 'Còn đủ' : 'Mọi loại còn đủ'}>{rest.map(row)}</Card></>,
      <><span className="small muted">{o.name}: {n ? `giao ${n} loại` : 'chưa chọn loại nào'}</span><div className="row" style={{ gap: 8 }}><button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={() => { setDraft({ ...draft, pack: {} }); go('xem'); }}>Không giao</button><button type="button" className="btn lg" style={{ flex: 1 }} onClick={() => go('xem')}>Thêm vào phiếu</button></div></>);
  }
  // ===== KG02: ba mục bắt buộc xem =====
  if (view === 'xem') {
    const pw = f.outlets.flatMap((x) => f.powders.filter((p) => x.products.some((z) => p.products?.includes(z.id))).map((p) => ({ x, p, r: powderRow(f, x, p) }))).filter((z) => z.r.need), lowN = outs.map((x) => ({ x, n: f.packs.filter((p) => supplyLow(f, x.supplies[p.id])).length })).filter((z) => z.n), nPack = outs.reduce((a, x) => a + Object.values(draft.pack[x.id] || {}).filter((q) => q > 0).length, 0);
    const left = ['hat', 'bot', 'phieu'].filter((k) => !seen[k]).length;
    const grp = (k: View, t: string, s: ReactNode, st: ReactNode, opt?: boolean) => <button key={k} type="button" className="card row" onClick={() => go(k)} style={{ gap: 12, flexDirection: 'row', alignItems: 'center', border: 0, font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}><span style={{ width: 26, height: 26, borderRadius: 13, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: seen[k] ? 'var(--brand)' : 'none', border: seen[k] ? 0 : opt ? '2px dashed var(--border)' : '2px solid var(--border-strong)', boxSizing: 'border-box', color: '#fff' }}>{seen[k] && <Tick />}</span><Col><span className="strong">{t}{opt && <span className="xs muted" style={{ fontWeight: 400 }}> · tùy chọn</span>}</span><span className="small muted">{s}</span><span className="small">{st}</span></Col><Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} /></button>;
    const make = work.items.filter((w) => w.raw > 0).length;
    return shell(title, `${outlet.name} · giao ${dm(day)}`, () => go('ly'), <>
      <span className="small muted">Mở xem đủ ba mục rồi chốt. Vật tư không bắt buộc.</span>
      {grp('hat', 'Hạt cần nấu', make ? `Làm thêm ${make} loại` : 'Đồ đang có đủ cho kế hoạch', lack.length ? <b style={red}>{lack.map((w) => `${item(w.id).name} thiếu ${g1(w.short)} g`).join(', ')}</b> : 'Kho gốc đủ')}
      {grp('bot', 'Cacao và matcha', 'Chỉ xem còn đủ bao nhiêu ly', pw.length ? <b style={warnC}>{pw.slice(0, 2).map((z) => `${z.x.name} còn ${z.r.cups} ly ${z.p.name.toLowerCase().replace('bột ', '')}`).join(', ')}{pw.length > 2 ? '…' : ''}</b> : 'Chưa chỗ nào cần nhập')}
      {grp('phieu', 'Phiếu từng chi nhánh', outs.map((x) => `${x.name} ${sum(x)}`).join(', '), 'Xem trước hàng sẽ giao')}
      {grp('vattu', 'Vật tư', nPack ? `Giao kèm ${nPack} loại` : 'Giao kèm lần này nếu muốn', lowN.length ? lowN.map((z) => `${z.x.name} sắp hết ${z.n} loại`).join(', ') : 'Chưa loại nào sắp hết', true)}</>,
      <>{left > 0 && <span className="small" style={warnC}>Còn {left} mục chưa xem</span>}<button type="button" className="btn lg block" disabled={left > 0 || busy} onClick={lock}>{busy ? 'Đang chốt…' : old ? 'Chốt bản sửa' : 'Chốt kế hoạch'}</button></>);
  }

  // ===== KG01, KG07–KG09, KN01: số ly =====
  const ps = planProducts(f, o), rows = gramRows(f, draft, o), isGram = kit && formOf(o) === 'gram', cur = draft.cups[o.id] || {};
  const cupSub = (id: string) => { const z = o.products.find((x) => x.id === id)!; return `Bán ${g1(z.avg)} ly/ngày, đang có ${g1(pos(z.cups))}`; };
  const extraG = added.flatMap((s) => s.adds).filter((a) => a.outlet_id === o.id);
  const gLine = (id: string) => { const n = cur[id] || 0, up = extraG.filter((a) => a.product_id === id).reduce((a, x) => a + x.to - x.from, 0); if (!n) return null; const l = prod(id).recipe.filter((r) => f.items.some((i) => i.id === r.id)), k = l.filter((r) => o.src[r.id] === 'kitchen'), s = l.filter((r) => o.src[r.id] !== 'kitchen');
    return <>{isGram && k.map((r, i) => <span key={r.id}>{i ? ' · ' : ''}<b style={{ fontWeight: s.length ? 700 : 400, color: s.length ? 'var(--ink)' : undefined }}>{item(r.id).name} {g1(r.g * n)} g</b></span>)}{isGram && s.length > 0 && <> · {s.map((r) => item(r.id).name.toLowerCase()).join(', ')} tự nấu</>}{!isGram && kit && !canCup(f, o, prod(id)) && <b style={warnC}>Có loại chi nhánh tự nấu nên giao theo gam</b>}{up > 0 && <><br /><b style={green}>Thêm {up} ly để giao hết đồ có sẵn</b></>}</>; };
  const some = kit && f.items.some((i) => o.src[i.id] === 'self');
  return shell(title, kit ? outlet.name : o.name, '/', <>
    <Seg l={[`Hôm nay ${dm(f.today)}`, `Ngày mai ${dm(tomorrow)}`]} on={day === f.today ? 0 : 1} set={(i) => goDay(i ? tomorrow : f.today)} />
    {old ? <Kp t={`Đang sửa kế hoạch đã chốt lúc ${hm(old.at)}${dayOfIso(old.at) === f.today ? '' : ` ${dm(dayOfIso(old.at))}`}`} s={`${old.by} chốt. Phần đã ngâm, nấu, chia, giao được giữ lại`} b="Xóa" onClick={remove} />
      : <Kp t={`${kit ? 'Giao' : 'Bán'} ${dayWord(day, f.today)}, ${dm(day)}`} s={late ? `Đã qua ${hm(by)}${dayOfIso(by) === f.today ? '' : ` ${dm(dayOfIso(by))}`}, hạt ngâm thêm sẽ không kịp lúc ${f.set.cook_start}` : `Chốt trước ${hm(by)} ${dayWord(dayOfIso(by), f.today)} để kịp ngâm đủ ${f.set.soak_hours} tiếng`} />}
    {added.some((s) => s.adds.length) && <Kp t={`Đã thêm ${added.reduce((a, s) => a + s.adds.reduce((b, x) => b + x.to - x.from, 0), 0)} ly để giao hết đồ có sẵn`} s={added.filter((s) => s.adds.length).map((s) => item(s.id).name).join(', ')} b="Xem" onClick={() => { if (sur) go('du'); }} />}
    {tabs}
    {off.length > 0 && <Kp t={`Chưa nhập được cho ${off.map((x) => x.name).join(', ')}`} s="Mọi loại đang đặt Tự nấu. Đổi loại nhận từ bếp thì chi nhánh hiện ở đây" b={canManage ? 'Đổi' : undefined} onClick={() => nav('/bep/nguon')} />}
    {kit ? <div className="row between" style={{ padding: '0 2px' }}><span className="small">{isGram ? 'Gam đã nấu' : 'Ly đong sẵn'}, đủ bán {draft.days} ngày</span><LinkBtn onClick={() => setSheet('how')}>Đổi</LinkBtn></div>
      : <div className="row" style={{ gap: 8 }}><span className="small muted grow">Nấu đủ bán trong</span><Seg w={210} l={['1 ngày', '2 ngày', '3 ngày']} on={draft.days - 1} set={(i) => setDays(i + 1)} /></div>}
    {isGram && gram ? <Card t="Gam đã nấu cần giao" r={<LinkBtn onClick={() => setGram(false)}>Xem theo ly</LinkBtn>} sub="Số ly × gam mỗi ly">{rows.length ? rows.map((r) => <div key={r.raw_id} className="row between" style={{ borderTop: line, padding: '8px 0', gap: 8, alignItems: 'flex-start' }}><Col><span className="strong small">{item(r.raw_id).name}</span>{r.how.map((h) => <span key={h.product} className="xs muted">{h.product} {h.cups} ly × {g1(h.g)} g = {g1(h.cups * h.g)} g</span>)}{(r.have > 0 || r.extra > 0) && <span className="xs strong" style={green}>{g1(r.need)} g{r.have > 0 ? `, trừ ${g1(r.have)} g chi nhánh đang có` : ''}{r.extra > 0 ? `, thêm ${g1(r.extra)} g còn lẻ ở bếp` : ''}</span>}</Col><strong className="num" style={nw}>{g1(r.give)} g</strong></div>) : <span className="small muted" style={{ borderTop: line, padding: '10px 0' }}>Chưa nhập số ly nào.</span>}</Card>
      : <Card t={kit ? 'Số ly từng món' : 'Số ly cần có'} r={isGram ? <LinkBtn onClick={() => setGram(true)}>Xem ra gam</LinkBtn> : undefined} sub={`Bán trung bình 7 ngày × ${draft.days} ngày, trừ số ly đang có`}>{ps.map((p) => <CupRow key={p.id} id={p.id} name={p.name} s={cupSub(p.id)} v={cur[p.id] || 0} set={(n) => setCup(p.id, n)} g={gLine(p.id)} />)}</Card>}
    {some && <Card t="Không nằm trong kế hoạch này" sub={`Món dùng toàn loại ${o.name} tự nấu. Nguyên liệu gốc giao bằng Phiếu giao, lúc nào cần thì giao.`}><LinkBtn onClick={() => nav(`/giao-hang/moi?den=${o.id}`)} style={{ padding: '4px 0 6px' }}>Mở Phiếu giao</LinkBtn></Card>}
    {!kit && f.items.some((i) => i.src === 'kitchen') && <span className="xs muted">Nhận từ bếp: {f.items.filter((i) => i.src === 'kitchen').map((i) => i.name.toLowerCase()).join(', ')}.</span>}</>,
    <>{!err && <span className="small muted">{kit ? outs.map((x) => `${x.name} ${cupsOfOutlet(draft, x.id)} ly`).join(' · ') : `${total} ly, tự nấu ${work.items.length} loại`}</span>}<button type="button" className="btn lg block" onClick={next}>Tiếp: {kit ? 'xem cần gì' : 'xem nguyên liệu'}</button></>,
    sheet === 'how' ? <Sheet t={`Cách giao cho ${o.name}`} onClose={() => setSheet(null)}>
      <Choice on={formOf(o) === 'gram'} onClick={() => edit({ ...draft, form: { ...draft.form, [o.id]: 'gram' } })} t="Gam đã nấu" s="Giao từng loại, chi nhánh tự chia ly" />
      {ps.some((p) => canCup(f, o, p)) ? <Choice on={formOf(o) === 'cup'} onClick={() => edit({ ...draft, form: { ...draft.form, [o.id]: 'cup' } })} t="Ly đong sẵn" s="Bếp chia sẵn từng hộp" /> : <span className="xs muted">Không giao theo ly được vì món nào cũng có loại {o.name} tự nấu.</span>}
      <div className="row" style={{ gap: 8 }}><span className="small muted grow">Giao đủ bán trong</span><Seg w={210} l={['1 ngày', '2 ngày', '3 ngày']} on={draft.days - 1} set={(i) => setDays(i + 1)} /></div><span className="xs muted">Đổi số ngày thì app tính lại số ly của mọi chi nhánh.</span>
      <button type="button" className="btn lg block" onClick={() => setSheet(null)}>Xong</button></Sheet>
      : sheet === 'late' ? (() => { const l = lateSoaks(f, draft, Date.parse(f.now)), fit = fitSoaked(f, draft, old ? draftOf(old, draft.days) : null), nFit = outs.reduce((a, x) => a + cupsOfOutlet(fit, x.id), 0), ready = hm(new Date(Date.parse(f.now) + f.set.soak_hours * 3600_000).toISOString()); return <Sheet t={`Không kịp ngâm thêm ${l.map((w) => item(w.id).name.toLowerCase()).join(', ')}`} onClose={() => setSheet(null)}>
        <span className="small">{l.map((w) => `${item(w.id).name} còn thiếu ${g1(w.raw)} g khô`).join(', ')}. Bây giờ là {hm(f.now)}, ngâm thêm thì {ready} mới đủ {f.set.soak_hours} tiếng.</span>
        <Choice on={keep === 0} onClick={() => setKeep(0)} t={nFit ? `Bớt còn ${nFit} ly cho hôm nay` : 'Chưa có món nào kịp cho hôm nay'} s={`${total - nFit} ly không kịp ngâm. Kế hoạch ngày mai sẽ gợi ý lại phần còn thiếu`} />
        <Choice on={keep === 1} onClick={() => setKeep(1)} t={`Vẫn để ${total} ly`} s="Khi đã có hạt nấu sẵn mà app chưa ghi, hoặc chấp nhận giao muộn" />
        <button type="button" className="btn lg block" onClick={() => { if (keep === 1) toSurplus(draft); else { setDraft(fit); setSheet(null); if (!nFit) setErr('Không còn món nào. Chọn Ngày mai để lập kế hoạch và ngâm cho kịp.'); } }}>Tiếp tục</button></Sheet>; })() : null);
}
