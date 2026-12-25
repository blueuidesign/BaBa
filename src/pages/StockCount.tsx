import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { fetchStock, useLoad } from '../lib/data';
import { unitLabel, uuid, vnToday } from '../lib/format';
import { Header, Icon, Loading, confirmDialog } from '../components/ui';
import { WeighList } from '../components/WeighStep';
import { MiniStep } from '../components/WeighParts';
import { SYRUP_DEFAULT, buildWeighs, fetchWeighBoxes, itemNet, type CupCount, type SyrupCfg, type WeighBox, type WeighInput } from '../lib/weigh';
import { fetchOrgSettings } from '../lib/settings';
import PotsSheet from '../components/PotsSheet';
import { countItems, fetchStockOverview, missingStates, supplyRows, type Pot } from '../lib/stockOverview';
import { BOTTLE_CODE, BOTTLE_PARTS, COUNT_REASONS, bottleTotal, countDraftKey, countLines, packGroups, readCountDraft, reviewOf, type BottleParts, type CountMode, type CountReason, type PreviewRow } from '../lib/stockCount';

const f1 = (n: number) => `${n < 0 ? '−' : ''}${(Math.round(Math.abs(n) * 10) / 10).toLocaleString('vi-VN')}`;
const line = '1px solid var(--border)';
const withUnit = (n: number, u: string) => `${f1(n)}${u === 'cai' ? '' : ` ${unitLabel(u)}`}`;

const OPTS: { mode: CountMode; t: string; when: string; ex: ReactNode; pop: { title: string; ok: string; l: string[] } }[] = [
  { mode: 'count', t: 'Có ghi Hao hụt', when: 'Chọn khi số trong app lâu nay vẫn đúng và muốn biết hàng mất bao nhiêu.',
    ex: <>App ghi còn 100 chai, đếm được 95. App sửa thành 95 và <b>tính 5 chai thiếu vào chi phí</b>.</>,
    pop: { title: 'Ghi phần thiếu vào Hao hụt?', ok: 'Đồng ý', l: ['Hàng thiếu so với số trong app được tính thành tiền và trừ vào lãi hôm nay.', 'Loại đếm lần đầu tiên thì chỉ lấy số mới, không tính thừa thiếu.', 'Trước khi lưu, app cho xem số tiền.'] } },
  { mode: 'reset', t: 'Không ghi, kiểm lại từ đầu', when: 'Chọn khi số trong app trước đây chưa đúng, ví dụ do đổi quy trình, và muốn theo dõi lại từ hôm nay.',
    ex: <>App ghi âm 142 chai, đếm được 180. App lấy 180 làm số mới và <b>không tính gì vào chi phí</b>.</>,
    pop: { title: 'Kiểm lại từ đầu, không ghi Hao hụt?', ok: 'Đồng ý', l: ['Số vừa đếm thành số mới. Hàng thiếu trước đây không hiện ở báo cáo nào.', 'Nếu thật sự có mất hàng thì sẽ không ai biết.', 'Hao hụt đã ghi những ngày trước vẫn giữ nguyên.'] } }
];

/**
 * Kiểm kho (Tùng 22/12 20:46, 21:07; thiết kế KO01–KO06; 0194).
 * Chủ cơ sở chọn có ghi Hao hụt hay kiểm lại từ đầu, xác nhận bằng popup; nhân viên luôn ghi Hao hụt.
 * Vật tư đếm số, nguyên liệu cân theo hộp như lúc Ghi cuối ngày. Loại để trống giữ số cũ. Số đang gõ giữ trên máy trong ngày.
 */
export default function StockCount() {
  const { outlet, catalog, canManage, bump } = useApp();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const kitchen = outlet?.model === 'KITCHEN';
  const [mode, setMode] = useState<CountMode | null>(null);
  const [pick, setPick] = useState<CountMode | null>(null);
  const [tab, setTab] = useState<0 | 1 | 2>(params.get('tab') === 'vat-tu' ? 1 : params.get('tab') === 'ly' ? 2 : 0);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [bottle, setBottle] = useState<BottleParts>({});
  const [weigh, setWeigh] = useState<Record<string, WeighInput>>({});
  const [cups, setCups] = useState<Record<string, CupCount>>({}); // có mặt nghĩa là đã đếm, kể cả 0 (0207)
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [reason, setReason] = useState<CountReason | null>(null);
  const [note, setNote] = useState('');
  const [boxes, setBoxes] = useState<WeighBox[]>([]);
  const [cfg, setCfg] = useState<SyrupCfg>(SYRUP_DEFAULT);
  const [err, setErr] = useState<string | null>(null);
  const [pots, setPots] = useState<Pot[] | null>(null); // 0224: nồi đang nấu chưa cân
  const [busy, setBusy] = useState(false);
  const [showSame, setShowSame] = useState(false);
  const [clientId] = useState(() => uuid());
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const { data, loading, error } = useLoad(async (oid) => {
    const [o, stock] = await Promise.all([fetchStockOverview(oid), fetchStock(oid)]);
    return { o, items: countItems(o, stock), pack: supplyRows(stock, o, 'packaging'), codes: Object.fromEntries(stock.map((s) => [s.ingredient_id, s.code])) as Record<string, string> };
  }, []);
  const oid = outlet?.id;
  useEffect(() => {
    if (!oid) return;
    fetchWeighBoxes(oid).then(setBoxes).catch(() => setBoxes([]));
    fetchOrgSettings(oid).then((x) => setCfg({ bottle_ml: Number(x.kitchen.syrup_bottle_ml) || 360, tare_g: Number(x.kitchen.syrup_bottle_tare_g ?? 19.9), net_g: Number(x.kitchen.syrup_bottle_net_g) || 400 })).catch(() => {});
    const d = readCountDraft(oid, vnToday());
    setVals(d?.vals || {}); setBottle(d?.bottle || {}); setWeigh(d?.weigh || {}); setCups(d?.cups || {}); setMode(canManage ? d?.mode || null : 'count'); setPreview(null); setLoadedFor(oid);
  }, [oid, canManage]);
  // Giữ số đang gõ trên máy, dùng trong ngày
  useEffect(() => {
    if (!oid || loadedFor !== oid) return;
    try { if (Object.keys(vals).length || Object.keys(weigh).length || Object.keys(cups).length) localStorage.setItem(countDraftKey(oid), JSON.stringify({ date: vnToday(), mode, vals, bottle, weigh, cups })); else localStorage.removeItem(countDraftKey(oid)); } catch { /* máy không cho lưu */ }
  }, [oid, loadedFor, mode, vals, bottle, weigh, cups]);

  const groups = useMemo(() => packGroups(data?.pack || [], data?.codes || {}), [data]);
  if (!outlet) return null;

  const done = (data?.items || []).filter((i) => itemNet(i, weigh[i.ingredient_id], cfg) != null).length;
  // Món đang có trên sổ ly đứng trước, rồi mọi món có công thức
  const onBook = (data?.o.cups || []).filter((c) => c.fresh || c.frozen || c.held);
  const cupRows = [...onBook.map((c) => ({ id: c.product_id, name: c.name, must: true })), ...(catalog?.allProducts || []).filter((p) => p.status !== 'retired' && !p.is_custom && p.recipe.length && !onBook.some((c) => c.product_id === p.id)).map((p) => ({ id: p.id, name: p.name, must: false }))];
  const nCup = Object.keys(cups).length;
  const setCup = (id: string, x: Partial<CupCount>) => { setErr(null); setCups((m) => ({ ...m, [id]: { ...(m[id] || { fresh: 0, frozen: 0 }), ...x } })); };
  const nPack = (data?.pack || []).filter((p) => (vals[p.ingredient_id] ?? '') !== '').length;
  const setVal = (id: string, v: string) => { setErr(null); setVals((m) => { const n = { ...m, [id]: v }; if (v === '') delete n[id]; return n; }); };
  const setPart = (id: string, k: keyof BottleParts, v: string) => {
    const nb = { ...bottle, [k]: v.replace(/[^0-9]/g, '') };
    setBottle(nb);
    const t = bottleTotal(nb);
    if (t !== null) setVal(id, t);
  };

  function payload(): { lines: { ingredient_id: string; qty_actual: number }[]; weighs: unknown[]; cups: { product_id: string; fresh: number; frozen: number }[] } | string {
    const l = countLines(data!.pack, vals);
    if (typeof l === 'string') return l;
    // Loại đã mở ra mà chưa gõ số thì coi như chưa cân
    const items = data!.items.filter((i) => { const w = weigh[i.ingredient_id]; return !!w && (w.empty || i.unit === 'ml' ? itemNet(i, w, cfg) != null || (w.gross || '').trim() !== '' : (w.lines || []).some((x) => (x.gross || '').trim() !== '')); });
    const b = buildWeighs(items, weigh, {}, cfg);
    if (b.error) return b.error;
    const cs = Object.entries(cups).map(([product_id, c]) => ({ product_id, fresh: c.fresh, frozen: c.frozen }));
    if (!l.length && !b.weighs.length && !cs.length) return 'Chưa có số nào. Đếm hoặc cân ít nhất một loại rồi xem lại.';
    return { lines: l, weighs: b.weighs, cups: cs };
  }
  async function review() {
    const p = payload();
    if (typeof p === 'string') return setErr(p);
    setBusy(true); setErr(null);
    const { data: d, error: e } = await supabase.rpc('fn_count_preview', { p: { outlet_id: outlet!.id, ...p } });
    setBusy(false);
    if (e) return setErr(`Chưa xem lại được: ${errorText(e).replace(/\.$/, '')}. Số đã gõ vẫn còn, bấm lại.`);
    setPreview(((d as PreviewRow[]) || []).map((r) => ({ ...r, ingredient_id: r.ingredient_id || `ly|${r.product_id}|${r.cup_state}`, book: Number(r.book), actual: Number(r.actual), money: Number(r.money) })));
  }
  async function save(out?: string[]) {
    const p = payload();
    if (typeof p === 'string') return setErr(p);
    const rv = reviewOf(preview!);
    if (mode === 'count' && (rv.lack.length || rv.extra.length) && !reason) return setErr('Chưa lưu: chọn lý do cho phần lệch.');
    if (mode === 'count' && reason === 'other' && !note.trim()) return setErr('Chưa lưu: ghi rõ lý do.');
    setBusy(true); setErr(null);
    const r = mode === 'count' ? COUNT_REASONS.find((x) => x.id === reason) : undefined;
    const { error: e } = await supabase.rpc('fn_post_count', { p: { outlet_id: outlet!.id, client_id: clientId, mode, reason: r ? r.label : mode === 'reset' ? 'Kiểm lại từ đầu' : 'Khớp sổ', note: note.trim() || null,
      lines: p.lines.map((l) => ({ ...l, reason: r?.line || null })), weighs: p.weighs, cups: p.cups, ...(out ? { pots_out: out } : {}) } });
    setBusy(false);
    if ((e as { hint?: string } | null)?.hint === 'POTS') return setPots((await fetchStockOverview(outlet!.id).catch(() => null))?.cooking || []);
    if (e) return setErr(`Chưa lưu được: ${errorText(e).replace(/\.$/, '')}. Số đã gõ vẫn còn, kiểm tra mạng rồi bấm lại.`);
    try { localStorage.removeItem(countDraftKey(outlet!.id)); } catch { /* bỏ qua */ }
    setLoadedFor(null);
    bump();
    nav('/kho', { replace: true });
  }

  // KO01–KO03: chủ cơ sở chọn cách ghi
  if (!mode) {
    const on = pick || 'count';
    const next = async () => {
      const o = OPTS.find((x) => x.mode === on)!;
      const ok = await confirmDialog({ title: o.pop.title, tone: on === 'count' ? 'info' : 'warn', ok: o.pop.ok, cancel: 'Chọn lại',
        text: <span style={{ display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left' }}>{o.pop.l.map((x) => <span key={x} className="row small" style={{ gap: 8, alignItems: 'flex-start' }}><span aria-hidden style={{ width: 5, height: 5, borderRadius: 3, background: 'var(--ink-muted)', marginTop: 8, flexShrink: 0 }} /><span>{x}</span></span>)}</span> });
      if (ok) setMode(on);
    };
    return (
      <div className="screen">
        <Header title="Kiểm kho" sub={outlet.name} back="/kho" />
        <main className="main no-nav with-bar">
          <span className="strong" style={{ fontSize: 17 }}>Có ghi Hao hụt không?</span>
          <span className="small muted">Hao hụt là chi phí của phần hàng bị thiếu so với số trong app. Khoản này bị trừ vào lãi.</span>
          {OPTS.map((o) => (
            <button key={o.mode} type="button" className="card" aria-pressed={on === o.mode} onClick={() => setPick(o.mode)} style={{ gap: 8, textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer', border: `2px solid ${on === o.mode ? 'var(--brand)' : 'transparent'}` }}>
              <span className="row" style={{ gap: 10 }}>
                <span style={{ width: 22, height: 22, borderRadius: 11, border: `2px solid ${on === o.mode ? 'var(--brand)' : 'var(--border-strong)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{on === o.mode && <span style={{ width: 11, height: 11, borderRadius: 6, background: 'var(--brand)' }} />}</span>
                <span className="strong">{o.t}</span></span>
              <span className="small">{o.when}</span>
              <span className="small" style={{ background: 'var(--bg-200)', borderRadius: 10, padding: '9px 11px', display: 'block' }}>{o.ex}</span>
            </button>
          ))}
        </main>
        <div className="bar no-nav"><button type="button" className="btn lg block" onClick={next}>Tiếp tục</button></div>
      </div>
    );
  }

  const modeRow = (
    <div className="row between small" style={{ background: 'var(--bg-200)', borderRadius: 12, padding: '10px 14px', gap: 8 }}>
      <span>{mode === 'reset' ? <><b>Kiểm lại từ đầu</b>, không ghi Hao hụt</> : <b>Có ghi Hao hụt</b>}</span>
      {canManage && <button type="button" className="strong small" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: 0 }} onClick={() => { setPick(mode); setMode(null); setPreview(null); setErr(null); }}>Đổi</button>}
    </div>
  );

  // KO05, KO06: xem lại
  if (preview) {
    const rv = reviewOf(preview);
    const skipped = [...[...data!.items, ...data!.pack].filter((x) => !preview.some((r) => r.ingredient_id === x.ingredient_id)), ...onBook.filter((c) => !cups[c.product_id]).map((c) => ({ name: `Ly ${c.name}` }))];
    const wipe = data!.items.map((i) => ({ i, t: missingStates(data!.o.items.find((x) => x.ingredient_id === i.ingredient_id), weigh[i.ingredient_id]) })).filter((x) => x.t && preview.some((r) => r.ingredient_id === x.i.ingredient_id));
    const left = skipped.length > 0 && (
      <section className="card" style={{ gap: 4 }}><div className="row between"><span className="strong">Chưa đếm, giữ số cũ</span><span className="xs muted">{skipped.length} loại</span></div><span className="small muted">{skipped.map((x) => x.name).join(', ')}</span></section>
    );
    const res = (r: PreviewRow, c: string, sub: string, red?: boolean, d?: string) => (
      <div key={r.ingredient_id} className="row between" style={{ borderTop: line, padding: '8px 0', gap: 8 }}>
        <span style={{ display: 'flex', flexDirection: 'column' }}><span>{r.name}</span><span className="xs muted">{sub}</span></span>
        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}><strong className="num" style={{ whiteSpace: 'nowrap', color: red ? 'var(--danger)' : undefined }}>{c}</strong>{d && <span className="xs muted num">{d}</span>}</span>
      </div>
    );
    const g = (r: PreviewRow) => (data!.items.some((i) => i.ingredient_id === r.ingredient_id && (i.states || []).length > 1) ? ' (quy gốc)' : '');
    const off = (r: PreviewRow) => res(r, `${r.actual < r.book ? 'thiếu' : 'thừa'} ${withUnit(Math.abs(r.actual - r.book), r.unit)}`, `App ghi ${withUnit(r.book, r.unit)}, đếm được ${withUnit(r.actual, r.unit)}${g(r)}`, r.actual < r.book, r.priced ? `${f1(Math.abs(r.money))} đ` : 'chưa có giá');
    const fresh = (r: PreviewRow) => res(r, withUnit(r.actual, r.unit), r.baseline && Math.abs(r.book) < 0.05 ? 'Chưa có số cũ' : `Số cũ ${withUnit(r.book, r.unit)}${g(r)}`);
    return (
      <div className="screen">
        <Header title="Xem lại" sub={`Kiểm kho · ${outlet.name}`} back={() => { setPreview(null); setErr(null); }} />
        <main className="main no-nav with-bar">
          {modeRow}
          {wipe.length > 0 && (
            <section className="card" style={{ gap: 6, background: 'var(--warn-bg)' }}><span className="strong" style={{ color: 'var(--warn)' }}>Có phần chưa cân, sẽ về 0</span>
              {wipe.map((x) => <span key={x.i.ingredient_id} className="small"><b>{x.i.name}</b>: app đang ghi {x.t} nhưng chưa cân.</span>)}
              <span className="xs muted">Còn hàng thì bấm Đếm lại và cân thêm. Hết thật thì cứ lưu.</span></section>
          )}
          {mode === 'reset' ? (
            <>
              <section className="card" style={{ gap: 2 }}><span className="small muted">Ghi vào chi phí Hao hụt</span><strong style={{ fontSize: 20 }}>Không ghi</strong><span className="xs muted">Từ lúc lưu, app trừ và cộng tiếp từ số mới dưới đây.</span></section>
              <section className="card" style={{ gap: 0, paddingBottom: 6 }}><div className="row between" style={{ paddingBottom: 8 }}><span className="strong">Số mới</span><span className="xs muted">{preview.length} loại</span></div>{preview.map(fresh)}</section>
            </>
          ) : (
            <>
              <section className="card" style={{ gap: 2 }}><span className="small muted">{rv.loss < 0 ? 'Giảm chi phí Hao hụt hôm nay' : 'Ghi vào chi phí Hao hụt hôm nay'}</span><strong className="num" style={{ fontSize: 24 }}>{f1(Math.abs(rv.loss))} đ</strong>
                <span className="xs muted">{[rv.lack.length ? `${rv.lack.length} loại thiếu` : '', rv.extra.length ? `${rv.extra.length} loại thừa` : '', rv.same.length ? `${rv.same.length} loại đúng số` : '', rv.first.length ? `${rv.first.length} loại đếm lần đầu` : ''].filter(Boolean).join(', ')}</span></section>
              {(rv.lack.length > 0 || rv.extra.length > 0) && (
                <section className="card" style={{ gap: 0, paddingBottom: 6 }}>
                  <span className="strong" style={{ paddingBottom: 8 }}>{rv.lack.length && rv.extra.length ? 'Thiếu và thừa' : rv.lack.length ? 'Thiếu' : 'Thừa'}</span>
                  {rv.lack.map(off)}{rv.extra.map(off)}
                  <div style={{ borderTop: line, padding: '10px 0 6px', display: 'flex', flexDirection: 'column', gap: 8 }}><span className="small strong">Lý do {rv.lack.length ? 'thiếu' : 'thừa'}</span>
                    <div className="chips wrap">{COUNT_REASONS.map((r) => <button key={r.id} type="button" className={`chip ${reason === r.id ? 'on' : ''}`} onClick={() => { setReason(r.id); setErr(null); }}>{r.label}</button>)}</div>
                    <input className="input sm" placeholder={reason === 'other' ? 'Ghi rõ lý do' : 'Ghi thêm (không bắt buộc)'} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></div>
                </section>
              )}
              {rv.first.length > 0 && <section className="card" style={{ gap: 0, paddingBottom: 6 }}><span className="strong">Đếm lần đầu</span><span className="xs muted" style={{ paddingBottom: 8 }}>Chỉ lấy số mới, không tính thừa thiếu.</span>{rv.first.map(fresh)}</section>}
              {rv.same.length > 0 && (
                <section className="card" style={{ gap: 0 }}>
                  <button type="button" className="row between" style={{ border: 0, background: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer' }} onClick={() => setShowSame(!showSame)}><span className="strong">Đúng số</span><span className="row small muted" style={{ gap: 4 }}>{rv.same.length} loại <Icon name="chev" size={16} style={{ transform: `rotate(${showSame ? -90 : 90}deg)` }} /></span></button>
                  {showSame && <div style={{ paddingTop: 8 }}>{rv.same.map((r) => res(r, withUnit(r.actual, r.unit), 'Khớp số trong app'))}</div>}
                </section>
              )}
            </>
          )}
          {left}
        </main>
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={() => { setPreview(null); setErr(null); }}>Đếm lại</button>
            {pots && <PotsSheet pots={pots} onClose={() => setPots(null)} onOut={() => { const ids = pots.map((x) => x.id); setPots(null); save(ids); }} />}
            <button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={() => save()}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
          </div>
        </div>
      </div>
    );
  }

  // KO04: đếm
  const input = (a: string, v: string, set: (v: string) => void, u: string, sub?: string, whole = true) => (
    <div key={a} className="row between" style={{ borderTop: line, padding: '7px 0', gap: 8 }}>
      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span>{a}</span>{sub && <span className="xs muted">{sub}</span>}</span>
      <span className="row" style={{ gap: 6, flexShrink: 0 }}><input className="input sm num" inputMode={whole ? 'numeric' : 'decimal'} placeholder="Số đếm" aria-label={`Số đếm ${a}`} style={{ width: 96, textAlign: 'right' }} value={v} onChange={(e) => set(whole ? e.target.value.replace(/[^0-9]/g, '') : e.target.value.replace(/[^0-9.,]/g, ''))} /><span className="xs muted" style={{ width: 22 }}>{unitLabel(u)}</span></span>
    </div>
  );
  return (
    <div className="screen">
      <Header title="Kiểm kho" sub={outlet.name} back="/kho" />
      <main className="main no-nav with-bar">
        {modeRow}
        <div className="seg">{[`Nguyên liệu · ${done}/${data?.items.length ?? 0}`, `Vật tư · ${nPack}/${data?.pack.length ?? 0}`, `Theo ly · ${nCup}`].map((t, i) => <button key={i} type="button" className={tab === i ? 'on' : ''} style={{ fontSize: 13, whiteSpace: 'nowrap', padding: '0 6px' }} onClick={() => setTab(i as 0 | 1 | 2)}>{t}</button>)}</div>
        {!data ? (loading ? <Loading /> : <section className="card"><span className="strong">Chưa tải được danh sách</span><span className="small muted">{error}. Kiểm tra mạng rồi mở lại màn này.</span></section>) : tab === 0 ? (
          <>
            <span className="xs muted">{kitchen ? 'Bấm một loại để cân. Loại nào có cả gốc, sơ chế, sẵn dùng, cấp đông thì cân đủ từng phần.' : 'Cân khi không còn chai pha sẵn chưa bán. Ly chia sẵn đếm riêng ở tab Theo ly, không cân vào đây.'} <b>Hết</b>: không còn chút nào.</span>
            <WeighList items={data.items} input={weigh} setInput={(v) => { setErr(null); setWeigh(v); }} boxes={boxes} cfg={cfg} otherLabel="Bột, đường, syrup" />
          </>
        ) : tab === 2 ? (
          <>
            <span className="xs muted">Đếm số ly chia sẵn còn lại. <b>Hết</b>: không còn ly nào. Món để trống thì app giữ số cũ.</span>
            <section className="card tight">{cupRows.map((r) => { const c = cups[r.id]; return (
              <div key={r.id} className="row" style={{ gap: 8, padding: '8px 0', borderTop: line }}>
                <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="strong small">{r.name}</span>
                  {!c ? (r.must ? <span className="row" style={{ gap: 6 }}><span className="xs strong" style={{ color: 'var(--warn)' }}>Chưa đếm</span><button type="button" className="btn secondary" style={{ minHeight: 30, padding: '0 10px', fontSize: 13 }} onClick={() => setCup(r.id, {})}>Hết</button></span> : null)
                    : <button type="button" className="xs" style={{ border: 0, background: 'none', padding: 0, textAlign: 'left', color: 'var(--ink-muted)', cursor: 'pointer' }} onClick={() => setCups((m) => { const n = { ...m }; delete n[r.id]; return n; })}>{c.fresh + c.frozen ? '' : 'Hết · '}Bỏ số đếm</button>}</span>
                <MiniStep v={c?.fresh || 0} label="Sẵn dùng" set={(n) => setCup(r.id, { fresh: n })} /><MiniStep v={c?.frozen || 0} label="Cấp đông" set={(n) => setCup(r.id, { frozen: n })} />
              </div>); })}</section>
          </>
        ) : groups.map((gr) => gr.bottle ? (
          <section key={gr.name} className="card" style={{ gap: 0, paddingBottom: 6 }}>
            <div className="row between" style={{ paddingBottom: 8 }}><span className="strong">{gr.rows[0].name}</span><span className="small">{(vals[gr.rows[0].ingredient_id] ?? '') === '' ? <span className="muted">chưa đếm</span> : <>Cộng <strong className="num">{f1(Number(vals[gr.rows[0].ingredient_id]))}</strong></>}</span></div>
            {BOTTLE_PARTS.map((p) => input(p.label, bottle[p.key] ?? '', (v) => setPart(gr.rows[0].ingredient_id, p.key, v), 'cai', p.sub))}
          </section>
        ) : (
          <section key={gr.name} className="card" style={{ gap: 0, paddingBottom: 6 }}>
            <span className="strong" style={{ paddingBottom: 8 }}>{gr.name}</span>
            {gr.rows.map((r) => input(r.name, vals[r.ingredient_id] ?? '', (v) => setVal(r.ingredient_id, v), r.unit, r.unit === 'm' ? 'Đo theo mét, cuộn nguyên lấy số mét trên nhãn' : undefined, r.unit === 'cai'))}
          </section>
        ))}
        <span className="xs muted">Loại nào chưa đếm thì để trống, app giữ số cũ của loại đó. Số đang gõ được giữ trên máy này tới hết hôm nay.</span>
      </main>
      <div className="bar no-nav">
        {err && <span className="err">{err}</span>}
        <span className="small muted">Đã đếm {nPack}/{data?.pack.length ?? 0} loại vật tư, {done}/{data?.items.length ?? 0} nguyên liệu{nCup ? `, ${nCup} món theo ly` : ''}</span>
        <button type="button" className="btn lg block" disabled={busy || !data || (!done && !nPack && !nCup)} onClick={review}>{busy ? 'Đang tính…' : 'Xem lại trước khi lưu'}</button>
      </div>
    </div>
  );
}
