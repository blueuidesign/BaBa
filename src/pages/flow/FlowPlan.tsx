import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../lib/app';
import { uuid } from '../../lib/format';
import { errorText } from '../../lib/supabase';
import { deletePlan } from '../../lib/deliveryPlan';
import { Header, Icon, reasonDialog } from '../../components/ui';
import { Card, Col, CupRow, Kp, LinkBtn, Need, Num, Seg, Sheet, Tick, dayOfIso, dm, g1, green, hm, line, numOf, nw, plain, red, warnC, rawText } from '../../components/FlowBits';
import { canCup, cupsOfOutlet, draftWork, flowErrorText, gramRows, heldRows, hintOf, lockPayload, newDraft, openPlan, hasPre, planProducts, pos, powderRow, powderStock, powderSuggest, rpcFlow, suggestCups, supplyLow, supplySuggest, surplusDraft, type Draft, type Flow, type FlowOutlet, type Form, type Surplus, type SurplusMode, type Work } from '../../lib/flow';
import { useFinishPlan } from '../../components/FinishPlan';
import { clearPlanDraft, loadPlanDraft, planKey, savePlanDraft } from '../../lib/planDraft';

/**
 * Kế hoạch nấu-giao của bếp (KG01–KG05, KG07–KG10, KG14–KG16) và Kế hoạch nấu của chi nhánh (KN01, KN02).
 * Tùng 25/12: hai cách giao là ly đong sẵn và từng nguyên liệu; không giao hàng gốc theo kế hoạch;
 * từ Tùng 28/12 14:16 cacao, matcha chọn giao kèm ngay ở đây, không lập phiếu riêng; vật tư tùy chọn; bếp còn đồ đã nấu thì giao hết tới mức bán kịp.
 * Tùng 25/12 17:58, 18:02: kế hoạch không gắn với hôm nay hay ngày mai, mỗi lúc chỉ một kế hoạch, bấm Hoàn thành rồi mới lập bản mới.
 * Tùng 25/12 16:06: màn đầu chỉ tính số ly bán, chọn ly đong sẵn hay gam ở Phiếu từng chi nhánh; không nhắc giờ ngâm; giữ số đang nhập khi rời màn.
 */
type View = 'ly' | 'du' | 'xem' | 'hat' | 'bot' | 'phieu' | 'vattu';

const cupsTotal = (d: Draft) => Object.keys(d.cups).reduce((a, id) => a + cupsOfOutlet(d, id), 0);

export default function FlowPlanPage({ f, reload }: { f: Flow; reload: () => Promise<void> }) {
  const { outlet, canManage, bump, session } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const kit = f.kitchen, key = planKey(session?.user.id || '', outlet?.id || '');
  const [kept, setKept] = useState(() => loadPlanDraft(key, f));
  const [draft, setDraft] = useState<Draft>(() => kept?.draft || newDraft(f));
  const day = draft.for_date, finish = useFinishPlan(f, reload);
  const [oid, setOid] = useState<string | null>(kept?.outlet || null);
  // Quay lại từ Nhập hàng, Cài đặt thì mở đúng mục đang xem dở
  const [view, setView] = useState<View>(() => { const m = params.get('muc') as View | null; return m && kept && (m !== 'du' || kept.sur) && cupsTotal(kept.draft) > 0 ? m : 'ly'; });
  const [byIng, setByIng] = useState(false);
  const [seen, setSeen] = useState<Record<string, boolean>>(kept?.seen || {});
  const [sheet, setSheet] = useState<'days' | null>(null);
  const [sur, setSur] = useState<{ base: Draft; modes: Record<string, SurplusMode> } | null>(kept?.sur || null);
  const [added, setAdded] = useState<Surplus[]>(kept?.added || []);
  // Đã sửa số thì mới giữ; số gợi ý để nguyên thì lần sau tính lại
  const dirty = useRef(!!kept);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId, setClientId] = useState(uuid);
  // Máy khác vừa chốt bản mới: nạp bản đó để không ghi đè
  const stale = useRef(false);
  useEffect(() => { if (stale.current) { stale.current = false; restart(); setView('ly'); } }, [f]);
  useEffect(() => { if (dirty.current) savePlanDraft(key, { draft, added, sur, seen, outlet: oid, at: Date.now() }); }, [draft, added, sur, seen, oid]);
  const work = useMemo(() => draftWork(f, draft), [f, draft]);
  const item = (id: string) => f.items.find((i) => i.id === id)!, prod = (id: string) => f.products.find((p) => p.id === id)!;
  function restart() { dirty.current = false; clearPlanDraft(key); setKept(null); setDraft(newDraft(f)); setAdded([]); setSur(null); setSeen({}); setErr(null); }
  if (!outlet) return null;

  const old = f.plans.find((p) => p.id === draft.id) || null, open = openPlan(f);
  const title = kit ? 'Kế hoạch nấu-giao' : 'Kế hoạch nấu', named = old ? `${title} ${dm(old.for_date)}` : title;
  // Màn đầu có mọi chi nhánh; các bước sau chỉ có nơi nhận ít nhất một loại từ bếp
  const outs = f.outlets.filter((o) => !kit || planProducts(f, o).length > 0), o = f.outlets.find((x) => x.id === oid) || outs[0] || f.outlets[0];
  const total = outs.reduce((a, x) => a + cupsOfOutlet(draft, x.id), 0);
  const formOf = (x: FlowOutlet): Form => (kit ? draft.form[x.id] || 'gram' : 'cup');
  const touch = () => { dirty.current = true; };
  const edit = (d: Draft) => { touch(); setErr(null); setDraft({ ...d, extra: {} }); setAdded([]); setSeen({}); };
  const setCup = (id: string, n: number) => edit({ ...draft, cups: { ...draft.cups, [o.id]: { ...draft.cups[o.id], [id]: n } } });
  /** Sang màn khác rồi quay lại đúng chỗ, số đang nhập còn nguyên. */
  const here = `/bep/ke-hoach?muc=${view}`;
  const leave = (to: string) => { touch(); savePlanDraft(key, { draft, added, sur, seen, outlet: o?.id || null, at: Date.now() }); nav(here, { replace: true }); nav(`${to}${to.includes('?') ? '&' : '?'}ve=${encodeURIComponent(here)}`); };
  const setForm = (id: string, v: Form) => { touch(); setErr(null); const d = { ...draft, form: { ...draft.form, [id]: v }, extra: { ...draft.extra, [id]: {} } }, raw = (x: Draft) => JSON.stringify(draftWork(f, x).items.map((w) => [w.id, w.raw])); if (raw(d) !== raw(draft)) setSeen({ ...seen, hat: false }); setDraft(d); };
  const setDays = (n: number) => { const c: Draft['cups'] = { ...draft.cups }; for (const x of outs) c[x.id] = Object.fromEntries(planProducts(f, x).map((p) => { const z = x.products.find((q) => q.id === p.id)!; return [p.id, suggestCups(z.avg, n, z.cups)]; })); edit({ ...draft, days: n, cups: c }); };
  const top = () => window.scrollTo(0, 0);
  // Mục đang xem nằm trên đường dẫn, nên tải lại trang hay bấm quay lại từ màn khác vẫn đúng chỗ
  const go = (v: View) => { setView(v); setErr(null); nav(`/bep/ke-hoach${v === 'ly' ? '' : `?muc=${v}`}`, { replace: true }); top(); };

  function next() {
    if (!total) return setErr('Kế hoạch chưa có món nào. Nhập số ly cho ít nhất một món rồi bấm lại.');
    if (kit && !added.length && surplusDraft(f, draft).rows.length) { setSur({ base: draft, modes: {} }); return go('du'); }
    go(kit ? 'xem' : 'hat');
  }
  async function lock() {
    setBusy(true); setErr(null);
    try { await rpcFlow('fn_flow_lock_plan', lockPayload(f, draft, outlet!.id, clientId)); dirty.current = false; clearPlanDraft(key); bump(); await reload(); nav(`/bep/ke-hoach/xong${old ? '?sua=1' : ''}`, { replace: true }); }
    catch (e) { setErr(flowErrorText('Chưa chốt được', e, 'Chốt')); setClientId(uuid()); if (hintOf(e) === 'RELOAD') { stale.current = true; await reload(); } }
    finally { setBusy(false); }
  }
  async function remove() {
    const r = await reasonDialog({ title: `Xóa kế hoạch ${dm(day)}?`, text: 'Phần đã ngâm, nấu, chia ly vẫn giữ trong kho.', ok: 'Xóa', danger: true, reason: { label: 'Lý do', placeholder: 'Ví dụ: lập nhầm', required: true } });
    if (!r || !old) return;
    try { await deletePlan(old.id, r); dirty.current = false; clearPlanDraft(key); bump(); await reload(); nav('/', { replace: true }); } catch (e) { setErr(`Chưa xóa được: ${errorText(e)}`); }
  }

  const sum = (x: FlowOutlet) => { const n = f.products.reduce((a, p) => a + (formOf(x) === 'cup' && canCup(f, x, p) ? draft.cups[x.id]?.[p.id] || 0 : 0), 0), k = gramRows(f, draft, x).filter((r) => r.give > 0).length; return [n ? `${n} ly` : '', k ? `${k} loại nguyên liệu` : ''].filter(Boolean).join(', ') || '0 ly'; };
  // Luôn hiện tên chi nhánh, kể cả khi chỉ có một, để biết đang nhập cho nơi nào
  const tabs = kit && <div style={{ display: 'flex', borderBottom: line, margin: '-4px 0 0' }}>{f.outlets.map((x) => <button key={x.id} type="button" aria-pressed={x.id === o.id} onClick={() => setOid(x.id)} style={{ ...plain, flex: 1, minWidth: 0, textAlign: 'center', padding: '4px 2px 9px', marginBottom: -1, borderBottom: x.id === o.id ? '2.5px solid var(--brand)' : '2.5px solid transparent', display: 'flex', flexDirection: 'column' }}><span className={`small ${x.id === o.id ? 'strong' : 'muted'}`} style={{ ...(x.id === o.id ? green : {}), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.name}</span><span className="xs muted">{outs.includes(x) ? `${cupsOfOutlet(draft, x.id)} ly` : 'tự nấu'}</span></button>)}</div>;
  /** Vật tư và bột giao kèm: đi chung một chỗ trong kế hoạch. */
  const kem = [...f.powders.map((p) => ({ id: p.id, name: p.name, unit: 'g' })), ...f.packs];
  const errBox = err && <span className="err">{err}</span>;
  const shell = (t: string, sub: ReactNode, back: string | (() => void), main: ReactNode, bar: ReactNode, sh?: ReactNode) => <div className="screen" key={view}><Header title={t} sub={sub} back={back} right={view === 'ly' && kit ? <LinkBtn onClick={() => nav('/bep/ke-hoach/lich-su')} style={{ padding: '0 8px' }}>Lịch sử</LinkBtn> : undefined} /><main className="main no-nav with-bar">{main}</main><div className="bar no-nav">{errBox}{bar}</div>{sh}</div>;
  const seenBar = (k: string) => <button type="button" className="btn lg block" onClick={() => { setSeen({ ...seen, [k]: true }); go('xem'); }}>Đã xem</button>;

  if (!o) return <div className="screen"><Header title={title} sub={outlet.name} back="/" /><main className="main no-nav"><Kp t="Chưa có chi nhánh nào nhận hàng từ bếp này" s="Admin gắn chi nhánh vào bếp ở Thiết lập." b="Mở Thiết lập" onClick={() => nav('/thiet-lap')} /></main></div>;

  // ===== KG14: bếp còn đồ đã nấu =====
  if (view === 'du' && sur) {
    const r = surplusDraft(f, sur.base, sur.modes);
    const setMode = (id: string, m: SurplusMode) => setSur({ ...sur, modes: { ...sur.modes, [id]: m } });
    const oname = (id: string) => f.outlets.find((x) => x.id === id)?.name;
    return shell('Bếp còn đồ đã nấu', named, () => go('ly'), <>
      <span className="small muted">Phần đã nấu nhiều hơn kế hoạch cần. App chọn giao hết nếu chi nhánh bán kịp trước hạn.</span>
      <Card>{r.rows.map((s, i) => <div key={s.id} style={{ borderTop: i ? line : 0, padding: i ? '12px 0' : '0 0 12px' }}>
        <div className="row between" style={{ gap: 8, alignItems: 'flex-start' }}><Col><span className="strong">{item(s.id).name}</span><span className="small muted">Có {g1(s.have)} g, cần {g1(s.need)} g</span></Col>
          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', ...nw }}><b className="num">Giao {s.give >= s.have && s.give > s.need ? 'hết ' : ''}{g1(s.give)} g</b>
            {s.mode !== 'need' && s.give > s.need && <LinkBtn onClick={() => setMode(s.id, 'need')}>Chỉ giao {g1(s.need)} g</LinkBtn>}{s.mode !== 'fit' && <LinkBtn onClick={() => setMode(s.id, 'fit')}>Giao tới mức bán kịp</LinkBtn>}{s.mode !== 'all' && s.capped && <LinkBtn onClick={() => setMode(s.id, 'all')}>Vẫn giao hết</LinkBtn>}</span></div>
        {s.capped && s.mode === 'fit' && <span className="small" style={{ ...warnC, display: 'block', marginTop: 4 }}>Chỉ bán kịp {g1(s.give)} g{s.until ? ` trước hạn ${dm(s.until)}` : ''}, bếp giữ {g1(s.have - s.give)} g</span>}
        {s.adds.map((a) => <span key={a.outlet_id + a.product_id} className="small" style={{ display: 'block', marginTop: 4 }}>{oname(a.outlet_id)}: {prod(a.product_id).short} từ {a.from} lên <b>{a.to} ly</b></span>)}</div>)}</Card></>,
      <><span className="small muted">{outs.map((x) => { const n = cupsOfOutlet(r.draft, x.id) - cupsOfOutlet(sur.base, x.id); return n ? `${x.name} thêm ${n} ly` : ''; }).filter(Boolean).join(', ') || 'Giữ nguyên số ly'}</span><button type="button" className="btn lg block" onClick={() => { touch(); setDraft(r.draft); setAdded(r.rows); setSeen({}); go('xem'); }}>Dùng số này</button></>);
  }

  // ===== KG03, KN02: hạt cần nấu =====
  const nd = (w: Work) => { const i = item(w.id); return <div key={w.id} style={{ borderTop: line, padding: '9px 0' }}><div className="row between" style={{ gap: 8 }}><span className="strong">{i.name}</span><span className="small num" style={nw}>{w.raw ? <>lấy <b>{rawText(i, w.raw, true)}</b></> : <b style={green}>đã đủ</b>}</span></div>
    {w.short > 0 && <div className="row between"><b className="xs" style={red}>Kho còn {rawText(i, pos(i.raw))} gốc, thiếu {rawText(i, w.short, true)}</b><LinkBtn style={{ fontSize: 12 }} onClick={() => leave(`/kho/nhap?vt=${w.id}`)}>Nhập hàng</LinkBtn></div>}<Col><Need w={w} /></Col></div>; };
  const lack = work.items.filter((w) => w.short > 0);
  if (view === 'hat') {
    const a = work.items.filter((w) => hasPre(item(w.id))), b = work.items.filter((w) => !hasPre(item(w.id)));
    const inc: Record<string, number> = {};
    if (!kit) for (const p of f.products) for (const r of p.recipe) if (f.items.find((i) => i.id === r.id)?.src === 'kitchen') inc[r.id] = (inc[r.id] || 0) + r.g * (draft.cups[o.id]?.[p.id] || 0);
    const incRows = Object.entries(inc).filter(([, q]) => q > 0);
    return shell(kit ? 'Hạt cần nấu' : 'Nguyên liệu cần', `${named} · ${total} ly`, () => go(kit ? 'xem' : 'ly'), <>
      <div className="row xs muted" style={{ gap: 12, flexWrap: 'wrap' }}>{[['var(--brand)', 'Sẵn dùng'], ['#9CC3AC', 'Đang ngâm, nấu'], ['#EBD3A8', 'Phải làm thêm']].map(([c, t]) => <span key={t} className="row" style={{ gap: 5 }}><span style={{ width: 14, height: 6, borderRadius: 3, background: c }} />{t}</span>)}</div>
      {a.length > 0 && <Card t="Loại phải ngâm, luộc trước" r={<span className="xs muted">{a.length} loại</span>}>{a.map(nd)}</Card>}
      {b.length > 0 && <Card t="Nấu thẳng" r={<span className="xs muted">{b.length} loại</span>}>{b.map(nd)}</Card>}
      {!work.items.length && <Card t={kit ? 'Không có loại nào phải nấu' : 'Không có loại nào tự nấu'} />}
      {incRows.length > 0 && <Card t="Nhận từ bếp, không phải nấu" sub="Theo cài đặt của chủ cơ sở">{incRows.map(([id, q]) => { const x = f.incoming.find((z) => z.raw_id === id), have = pos(f.outlets.find((z) => z.id === o.id)?.ready[id]); return <div key={id} className="row between" style={{ borderTop: line, padding: '8px 0', gap: 8 }}><Col><span className="strong small">{item(id).name}</span><span className="xs strong" style={x || have >= q ? green : warnC}>{x ? `Kế hoạch của bếp giao ${g1(x.qty)} g${x.ready ? ', bếp đã có sẵn' : ', bếp chưa nấu xong'}` : have >= q ? `Chi nhánh đang có ${g1(have)} g` : 'Bếp chưa có trong kế hoạch, báo bếp'}</span></Col><span className="num strong" style={nw}>{g1(q)} g</span></div>; })}</Card>}</>,
      kit ? seenBar('hat') : <>{lack.length > 0 && <span className="small" style={warnC}>{lack.map((w) => item(w.id).name).join(', ')} thiếu, vẫn chốt được</span>}<button type="button" className="btn lg block" disabled={busy} onClick={lock}>{busy ? 'Đang chốt…' : 'Chốt kế hoạch'}</button></>);
  }
  // ===== KG04, KG31: cacao, matcha: chọn có giao kèm hay không, số gam đi vào phiếu giao của kế hoạch (Tùng 28/12 14:16) =====
  if (view === 'bot') {
    const setP = (x: string, id: string, v: number | null) => { touch(); setErr(null); const m = { ...draft.pack[x] }; if (v == null) delete m[id]; else m[id] = v; setDraft({ ...draft, pack: { ...draft.pack, [x]: m } }); };
    const okBot = () => { const no = f.outlets.flatMap((x) => f.powders.filter((p) => draft.pack[x.id]?.[p.id] === 0).map((p) => `${x.name} ${p.name}`)); if (no.length) return setErr(`${no.join(', ')}: gõ số gam giao kèm, hoặc tắt Giao kèm.`); setSeen({ ...seen, bot: true }); go('xem'); };
    return shell('Cacao và matcha', 'Bật Giao kèm thì có trong phiếu giao', () => go('xem'), <>
      {f.outlets.map((x) => { const rows = f.powders.filter((p) => x.products.some((z) => p.products?.includes(z.id))).map((p) => ({ p, r: powderRow(f, x, p) })); return rows.length > 0 && <Card key={x.id} t={x.name}>{rows.map(({ p, r }) => { const v = draft.pack[x.id]?.[p.id], on = v != null, kho = powderStock(f, p.id), all = f.outlets.reduce((a, z) => a + (draft.pack[z.id]?.[p.id] || 0), 0); return <div key={p.id} style={{ borderTop: line, padding: '10px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="row between" style={{ gap: 8 }}><Col><span className="strong small">{p.name}</span><span className="xs muted">{r.qty < 0 ? 'Sổ đang âm, tính như hết' : `Còn ${g1(r.qty)} g`} · bán {g1(r.avg)} ly/ngày</span></Col><span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}><strong className="num" style={nw}>đủ {g1(r.cups)} ly</strong><span className="xs strong" style={r.need ? red : green}>{r.need ? 'Sắp hết' : 'Còn đủ'}</span></span></div>
        <div className="row between" style={{ gap: 10, minHeight: 40 }}><span className="row" style={{ gap: 10 }}><button type="button" role="switch" aria-checked={on} aria-label={`Giao kèm ${p.name} cho ${x.name}`} className={`switch ${on ? 'on' : ''}`} onClick={() => setP(x.id, p.id, on ? null : powderSuggest(f, draft, x, p))} /><span className={`small ${on ? 'strong' : 'muted'}`}>Giao kèm</span></span>{on && <Num w={120} v={v ? String(v).replace('.', ',') : ''} ph="0" set={(z) => { const n = numOf(z); setP(x.id, p.id, Number.isNaN(n) || n == null ? 0 : n); }} label={`Số gam ${p.name} giao ${x.name}`} />}</div>
        {on && all > kho + 0.05 && <b className="xs" style={warnC}>Bếp chỉ có {g1(kho)} g{all > (v || 0) ? `, các chi nhánh cộng lại ${g1(all)} g` : ''}. Lúc lập phiếu phải bớt.</b>}</div>; })}</Card>; })}
      <span className="xs muted">Tính theo {f.powders.filter((p) => p.g).map((p) => `${g1(p.g!)} g ${p.name.toLowerCase()}`).join(', ')} mỗi ly. Số điền sẵn đủ cho kế hoạch này và ít nhất 7 ngày bán. Báo sắp hết khi còn không quá {f.set.low_days} ngày bán.</span></>,
      <button type="button" className="btn lg block" onClick={okBot}>Đã xem</button>);
  }
  // ===== KG32–KG34: phiếu từng chi nhánh (Tùng 28/12 14:18): đổi cách xem theo ly hoặc theo nguyên liệu, số giao không đổi; cách giao là lựa chọn riêng của từng chi nhánh =====
  if (view === 'phieu') {
    const nameOf = (id: string) => f.items.find((i) => i.id === id)?.name || kem.find((k) => k.id === id)?.name || f.others.find((k) => k.id === id)?.name || '';
    const row = (a: string, b: string, h?: string) => <div key={a} className="row between small" style={{ borderTop: line, padding: '7px 0', gap: 8, alignItems: 'flex-start' }}><Col><span>{a}</span>{h && <span className="xs muted">{h}</span>}</Col><b className="num" style={nw}>{b}</b></div>;
    const part = (t: string) => <span className="xs strong muted" style={{ paddingTop: 8 }}>{t}</span>;
    return shell('Phiếu từng chi nhánh', named, () => go('xem'), <>
      <Seg l={['Xem theo ly', 'Xem theo nguyên liệu']} on={byIng ? 1 : 0} set={(i) => setByIng(i === 1)} />
      <span className="small muted">{byIng ? 'Tổng gam từng nguyên liệu bếp phải có cho mỗi nơi.' : 'Mỗi nơi bán được bao nhiêu ly từng món.'} Đổi cách xem không đổi số giao.</span>
      {f.outlets.filter((x) => cupsOfOutlet(draft, x.id) > 0 || kem.some((p) => draft.pack[x.id]?.[p.id] > 0)).map((x) => {
        const n = (p: { id: string }) => draft.cups[x.id]?.[p.id] || 0, ps = f.products.filter((p) => n(p) > 0), isCup = (p: (typeof ps)[number]) => formOf(x) === 'cup' && canCup(f, x, p), cup = ps.filter(isCup), loose = ps.filter((p) => !isCup(p)), can = ps.some((p) => canCup(f, x, p));
        const gr = gramRows(f, draft, x).filter((r) => r.give > 0), pk = kem.filter((p) => draft.pack[x.id]?.[p.id] > 0), held = heldRows(f, draft, x), selfOf = (p: (typeof ps)[number]) => p.recipe.filter((r) => f.items.some((i) => i.id === r.id) && x.src[r.id] !== 'kitchen').map((r) => item(r.id).name.toLowerCase());
        const inCup: Record<string, { q: number; how: string[] }> = {}; for (const p of cup) for (const r of p.recipe) { const z = (inCup[r.id] ||= { q: 0, how: [] }); z.q += r.g * n(p); z.how.push(`${p.short} ${n(p)} ly × ${g1(r.g)} g`); }
        return <Card key={x.id} t={x.name} r={ps.length > 0 && <LinkBtn onClick={() => { setOid(x.id); go('ly'); }}>Sửa số ly</LinkBtn>} sub={ps.length ? `${cupsOfOutlet(draft, x.id)} ly theo kế hoạch` : 'Chỉ giao kèm, không có ly nào trong kế hoạch'}>
          {ps.length > 0 && <div className="row between small" style={{ borderTop: line, padding: '8px 0', gap: 8 }}><Col><span>Bếp giao: <b>{formOf(x) === 'cup' && cup.length ? 'ly đong sẵn' : 'từng nguyên liệu'}</b></span><span className="xs muted">{formOf(x) === 'cup' && cup.length ? 'Bếp chia sẵn vào từng ly' : can ? 'Giao gam sẵn dùng, chi nhánh tự đong' : `Món nào cũng có loại ${x.name} tự nấu nên không đong sẵn được`}</span></Col>{can && <LinkBtn onClick={() => setForm(x.id, formOf(x) === 'cup' ? 'gram' : 'cup')}>{formOf(x) === 'cup' ? 'Đổi sang nguyên liệu' : 'Đổi sang ly đong sẵn'}</LinkBtn>}</div>}
          {!byIng ? <>{cup.length > 0 && part('Ly đong sẵn')}{cup.map((p) => row(p.name, `${n(p)} ly`))}
            {loose.length > 0 && part('Chi nhánh tự đong từ nguyên liệu bếp giao')}{loose.map((p) => row(p.name, `${n(p)} ly`, selfOf(p).length ? `${x.name} tự nấu ${selfOf(p).join(', ')}` : undefined))}</>
            : <>{cup.length > 0 && part('Nằm trong ly đong sẵn')}{Object.entries(inCup).map(([id, z]) => row(nameOf(id), `${g1(z.q)} g`, z.how.join(' + ')))}
              {gr.length > 0 && part('Giao rời từng nguyên liệu')}{gr.map((r) => row(`${item(r.raw_id).name} ${item(r.raw_id).ready_label || 'sẵn dùng'}`, `${g1(r.give)} g`, `${r.how.map((h) => `${h.product} ${h.cups} ly × ${g1(h.g)} g`).join(' + ')}${r.have > 0 ? `, trừ ${g1(r.have)} g đang có` : ''}${r.extra > 0 ? `, thêm ${g1(r.extra)} g còn lẻ` : ''}`))}
              {held.map((r) => <span key={r.raw_id} className="xs" style={{ ...warnC, padding: '6px 0' }}>Không giao {item(r.raw_id).name}: {r.how.map((h) => `${h.cups} ly ${h.product}`).join(', ')} cần {g1(r.need)} g, chi nhánh còn {g1(pos(x.ready[r.raw_id]))} g</span>)}</>}
          {pk.length > 0 && part('Giao kèm')}{pk.map((p) => row(p.name, `${g1(draft.pack[x.id][p.id])} ${p.unit === 'cai' ? 'cái' : p.unit}`))}</Card>; })}
      <span className="xs muted">Phiếu giao lập sau khi chế biến xong, app điền sẵn theo số này. Lúc đó vẫn giao thêm hàng khác được.</span></>, seenBar('phieu'));
  }
  // ===== KG05: vật tư =====
  if (view === 'vattu') {
    const o = outs.find((x) => x.id === oid) || outs[0]; // chi nhánh tự nấu hết không nằm trong kế hoạch
    const setP = (id: string, v: string) => { const n = numOf(v); touch(); setDraft({ ...draft, pack: { ...draft.pack, [o.id]: { ...draft.pack[o.id], [id]: Number.isNaN(n) || n == null ? 0 : n } } }); };
    const rows = f.packs.map((p) => ({ p, s: o.supplies[p.id] })), low = rows.filter((r) => supplyLow(f, r.s)), rest = rows.filter((r) => !low.includes(r)), n = f.packs.filter((p) => draft.pack[o.id]?.[p.id] > 0).length;
    const row = ({ p, s }: (typeof rows)[number]) => { const u = p.unit === 'cai' ? '' : ` ${p.unit}`, days = s && s.use > 0 ? Math.floor(pos(s.qty) / s.use) : null, v = draft.pack[o.id]?.[p.id] || 0; return <div key={p.id} style={{ borderTop: line, padding: '9px 0', display: 'flex', flexDirection: 'column', gap: 7 }}><div className="row between" style={{ gap: 10 }}><Col><span className="strong small">{p.name}</span><span className="xs muted">{s && s.qty < 0 ? <><b style={warnC}>Sổ đang âm {g1(-s.qty)}{u}</b>, tính như còn 0</> : `Còn ${g1(s?.qty || 0)}${u}`}{days != null ? `, đủ ${days} ngày` : ''} · bếp có {g1(p.qty)}{u}</span></Col><Num w={104} whole={p.unit === 'cai'} u={p.unit} v={v ? String(v).replace('.', ',') : ''} ph="0" set={(z) => setP(p.id, z)} label={`Giao ${p.name}`} /></div>
      {s && s.use > 0 && <div className="row" style={{ gap: 6 }}>{[7, 30].map((d) => { const q = supplySuggest(s.use, s.qty, d); return q > 0 && <button key={d} type="button" className="xs strong" onClick={() => setP(p.id, String(q))} style={{ ...plain, ...green, ...nw, border: '1px solid var(--border)', borderRadius: 10, padding: '6px 10px' }}>{d} ngày: {g1(q)}</button>; })}</div>}{v > pos(p.qty) && <b className="xs" style={warnC}>Bếp chỉ có {g1(pos(p.qty))}{u}, lúc lập phiếu phải bớt</b>}</div>; };
    return shell('Vật tư', 'Tùy chọn · gõ số bất kỳ hoặc bấm gợi ý', () => go('xem'), <>
      {outs.length > 1 && <Seg l={outs.map((x) => `${x.name} · ${f.packs.filter((p) => supplyLow(f, x.supplies[p.id])).length}`)} on={outs.indexOf(o)} set={(i) => setOid(outs[i].id)} />}
      {low.length > 0 && <Card t="Sắp hết">{low.map(row)}</Card>}<Card t={low.length ? 'Còn đủ' : 'Mọi loại còn đủ'}>{rest.map(row)}</Card></>,
      <><span className="small muted">{o.name}: {n ? `giao ${n} loại` : 'chưa chọn loại nào'}</span><div className="row" style={{ gap: 8 }}><button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={() => { touch(); setDraft({ ...draft, pack: Object.fromEntries(Object.entries(draft.pack).map(([x, m]) => [x, Object.fromEntries(Object.entries(m).filter(([id]) => f.powders.some((p) => p.id === id)))])) }); go('xem'); }}>Không giao</button><button type="button" className="btn lg" style={{ flex: 1 }} onClick={() => go('xem')}>Thêm vào phiếu</button></div></>);
  }
  // ===== KG02: ba mục bắt buộc xem =====
  if (view === 'xem') {
    const pw = f.outlets.flatMap((x) => f.powders.filter((p) => x.products.some((z) => p.products?.includes(z.id))).map((p) => ({ x, p, r: powderRow(f, x, p) }))).filter((z) => z.r.need), lowN = outs.map((x) => ({ x, n: f.packs.filter((p) => supplyLow(f, x.supplies[p.id])).length })).filter((z) => z.n), nPack = outs.reduce((a, x) => a + f.packs.filter((p) => draft.pack[x.id]?.[p.id] > 0).length, 0), botN = f.outlets.map((x) => ({ x, l: f.powders.filter((p) => draft.pack[x.id]?.[p.id] > 0) })).filter((z) => z.l.length);
    const left = ['hat', 'bot', 'phieu'].filter((k) => !seen[k]).length;
    const grp = (k: View, t: string, s: ReactNode, st: ReactNode, opt?: boolean) => <button key={k} type="button" className="card row" onClick={() => go(k)} style={{ gap: 12, flexDirection: 'row', alignItems: 'center', border: 0, font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}><span style={{ width: 26, height: 26, borderRadius: 13, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: seen[k] ? 'var(--brand)' : 'none', border: seen[k] ? 0 : opt ? '2px dashed var(--border)' : '2px solid var(--border-strong)', boxSizing: 'border-box', color: '#fff' }}>{seen[k] && <Tick />}</span><Col><span className="strong">{t}{opt && <span className="xs muted" style={{ fontWeight: 400 }}> · tùy chọn</span>}</span><span className="small muted">{s}</span><span className="small">{st}</span></Col><Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} /></button>;
    const make = work.items.filter((w) => w.raw > 0).length;
    return shell(title, `${outlet.name} · ${total} ly`, () => go('ly'), <>
      <span className="small muted">Mở xem đủ ba mục rồi chốt. Vật tư không bắt buộc.</span>
      {grp('hat', 'Hạt cần nấu', make ? `Làm thêm ${make} loại` : 'Đồ đang có đủ cho kế hoạch', lack.length ? <b style={red}>{lack.map((w) => `${item(w.id).name} thiếu ${g1(w.short)} g`).join(', ')}</b> : 'Kho gốc đủ')}
      {grp('bot', 'Cacao và matcha', botN.length ? `Giao kèm ${botN.map((z) => `${z.x.name} ${z.l.map((p) => `${g1(draft.pack[z.x.id][p.id])} g ${p.name.toLowerCase().replace('bột ', '')}`).join(', ')}`).join('; ')}` : 'Chọn có giao kèm hay không', pw.length ? <b style={warnC}>{pw.slice(0, 2).map((z) => `${z.x.name} còn ${z.r.cups} ly ${z.p.name.toLowerCase().replace('bột ', '')}`).join(', ')}{pw.length > 2 ? '…' : ''}</b> : 'Chưa chỗ nào sắp hết')}
      {grp('vattu', 'Vật tư', nPack ? `Giao kèm ${nPack} loại` : 'Giao kèm lần này nếu muốn', lowN.length ? lowN.map((z) => `${z.x.name} sắp hết ${z.n} loại`).join(', ') : 'Chưa loại nào sắp hết', true)}
      {grp('phieu', 'Phiếu từng chi nhánh', outs.map((x) => `${x.name} ${sum(x)}`).join(', '), 'Xem theo ly hoặc theo nguyên liệu')}</>,
      <>{left > 0 && <span className="small" style={warnC}>Còn {left} mục chưa xem</span>}<button type="button" className="btn lg block" disabled={left > 0 || busy} onClick={lock}>{busy ? 'Đang chốt…' : old ? 'Chốt bản sửa' : 'Chốt kế hoạch'}</button></>);
  }

  // ===== KG01, KG07–KG09, KN01: số ly =====
  const ps = planProducts(f, o), cur = draft.cups[o.id] || {};
  const cupSub = (id: string) => { const z = o.products.find((x) => x.id === id)!; return `Bán ${g1(z.avg)} ly/ngày, đang có ${g1(pos(z.cups))}`; };
  const extraG = added.flatMap((s) => s.adds).filter((a) => a.outlet_id === o.id);
  const gLine = (id: string) => { const up = extraG.filter((a) => a.product_id === id).reduce((a, x) => a + x.to - x.from, 0), self = kit ? prod(id).recipe.filter((r) => f.items.some((i) => i.id === r.id) && o.src[r.id] !== 'kitchen') : [];
    return up || self.length ? <>{self.length > 0 && <>{o.name} tự nấu {self.map((r) => item(r.id).name.toLowerCase()).join(', ')}</>}{up > 0 && <>{self.length > 0 && <br />}<b style={green}>Thêm {up} ly để giao hết đồ có sẵn</b></>}</> : null; };
  // Món toàn loại chi nhánh tự nấu: bếp không phải làm gì nên không có ô nhập, nhưng nói rõ món nào
  const selfOnly = kit ? f.products.filter((p) => o.products.some((x) => x.id === p.id) && !ps.includes(p)) : [];
  // Tùng 28/12 14:08: chọn loại nhận từ bếp chỉ nằm trong Thiết lập; ở đây chỉ nói đổi ở đâu
  const where = canManage ? ' Muốn đổi thì vào Tài khoản → Thiết lập → Tự nấu hay nhận từ bếp.' : ' Chủ cơ sở đổi được trong Thiết lập.';
  return shell(title, kit ? outlet.name : o.name, '/', <>
    {kept && <Kp t={`Đang giữ số bạn nhập dở lúc ${hm(new Date(kept.at).toISOString())}`} b="Nhập lại từ đầu" onClick={restart} />}
    {old && open && <section className="card" style={{ gap: 8 }}><Col><b className="small">Đang chạy kế hoạch lập {dm(old.for_date)}</b><span className="xs muted">{old.by} chốt lúc {hm(old.at)}{dayOfIso(old.at) === f.today ? '' : ` ${dm(dayOfIso(old.at))}`}. Sửa số ở dưới thì phần đã ngâm, chế biến, chia, giao được giữ lại. Muốn lập kế hoạch mới thì hoàn thành bản này trước.</span></Col>
      <div className="row" style={{ gap: 8 }}><button type="button" className="btn secondary" style={{ flex: 1 }} onClick={remove}>Xóa</button><button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => finish(open)}>Hoàn thành</button></div></section>}
    {added.some((s) => s.adds.length) && <Kp t={`Đã thêm ${added.reduce((a, s) => a + s.adds.reduce((b, x) => b + x.to - x.from, 0), 0)} ly để giao hết đồ có sẵn`} s={added.filter((s) => s.adds.length).map((s) => item(s.id).name).join(', ')} b="Xem" onClick={() => { if (sur) go('du'); }} />}
    {tabs}
    {!kit && <div className="row" style={{ gap: 8 }}><span className="small muted grow">Nấu đủ bán trong</span><Seg w={210} l={['1 ngày', '2 ngày', '3 ngày']} on={draft.days - 1} set={(i) => setDays(i + 1)} /></div>}
    {ps.length > 0 && <Card t={kit ? 'Số ly từng món' : 'Số ly cần có'} r={kit ? <LinkBtn onClick={() => setSheet('days')}>Đổi số ngày</LinkBtn> : undefined} sub={`Bán trung bình 7 ngày × ${draft.days} ngày, trừ số ly đang có`}>{ps.map((p) => <CupRow key={p.id} id={p.id} name={p.name} s={cupSub(p.id)} v={cur[p.id] || 0} set={(n) => setCup(p.id, n)} g={gLine(p.id)} />)}</Card>}
    {kit && !ps.length && <Card t={`${o.name} đang tự nấu mọi loại`} sub={`Bếp không nấu gì cho ${o.name} nên không có số ly để nhập.${where}`} />}
    {kit && ps.length > 0 && selfOnly.length > 0 && <span className="xs muted">{o.name} tự nấu, không nhập ở đây: {selfOnly.map((p) => p.name).join(', ')}.{where}</span>}
    {!kit && f.items.some((i) => i.src === 'kitchen') && <span className="xs muted">Nhận từ bếp: {f.items.filter((i) => i.src === 'kitchen').map((i) => i.name.toLowerCase()).join(', ')}.</span>}</>,
    <>{!err && <span className="small muted">{kit ? outs.map((x) => `${x.name} ${cupsOfOutlet(draft, x.id)} ly`).join(' · ') : `${total} ly, tự nấu ${work.items.length} loại`}</span>}<button type="button" className="btn lg block" onClick={next}>Tiếp: {kit ? 'xem cần gì' : 'xem nguyên liệu'}</button></>,
    sheet === 'days' ? <Sheet t="Gợi ý số ly theo mấy ngày bán" onClose={() => setSheet(null)}>
      <Seg l={['1 ngày', '2 ngày', '3 ngày']} on={draft.days - 1} set={(i) => setDays(i + 1)} /><span className="xs muted">Đổi thì app tính lại số ly của mọi chi nhánh, số đã sửa tay sẽ mất.</span>
      <button type="button" className="btn lg block" onClick={() => setSheet(null)}>Xong</button></Sheet> : null);
}
