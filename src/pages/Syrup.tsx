import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useBack } from '../lib/back';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { errorText } from '../lib/supabase';
import { ddmm, uuid } from '../lib/format';
import { qtyLabel } from '../lib/transfers';
import { boxesNet, cancelSyrupPlan, diffOf, diffText, dropDraft, fetchSyrupState, finishSyrup, loadDraft, parseMl, r1, saveDraft, saveSyrupPlan, syrupUse, type Diff, type SyrupDraft, type SyrupItem } from '../lib/syrup';
import { fetchWeighBoxes, syrupNetOf, type WeighBox, type WeighInput, type WeighLine } from '../lib/weigh';
import { BoxLine, SyrupCount, loadBox, saveBox } from '../components/WeighParts';
import { Header, Loading, useToast } from '../components/ui';

const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
const localDay = (iso: string) => ddmm(new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 10));
const linkBtn = { border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: 0 } as const;

const Row = ({ a, b, color, strong }: { a: string; b: string; color?: string; strong?: boolean }) => (
  <div className="row between small"><span>{a}</span><span className="num" style={{ color, fontWeight: strong ? 700 : undefined }}>{b}</span></div>
);
function Steps({ n }: { n: number }) {
  return (
    <div className="row" style={{ gap: 6 }}>
      {['Kế hoạch nấu', 'Đã nấu', 'Nguyên liệu còn'].map((t, i) => (
        <span key={t} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ height: 4, borderRadius: 2, background: i < n ? 'var(--brand)' : 'var(--border)' }} />
          <span className={`xs ${i === n - 1 ? 'strong' : 'muted'}`} style={i === n - 1 ? { color: 'var(--ink-brand)' } : undefined}>{i + 1}. {t}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * Nấu nước đường (Tùng 22/12 14:31, 14:54; thiết kế ND01–ND05), chung cho chi nhánh và bếp.
 * 1. Kế hoạch nấu (chưa đụng kho) → 2. Đã nấu: ghi phần còn dư từ trước, số ml nấu được → 3. Cân đường thốt nốt, hoa nhài còn lại.
 * Lệch trên mức chỉ nhắc và ghi vào Cần xử lý, không chặn lưu.
 */
export default function Syrup() {
  const { outlet, bump } = useApp();
  const toast = useToast();
  const back = useBack('/');
  const [params] = useSearchParams();
  const [ver, setVer] = useState(0);
  const { data, loading, error } = useLoad((oid) => fetchSyrupState(oid), [ver]);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [ml, setMl] = useState('');
  const [left, setLeft] = useState<WeighInput>({});
  const [cooked, setCooked] = useState('');
  const [weigh, setWeigh] = useState<Record<string, WeighInput>>({});
  const [note, setNote] = useState('');
  const [boxes, setBoxes] = useState<WeighBox[]>([]);
  const [clientId, setClientId] = useState(() => uuid());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const oid = outlet?.id;
  const planId = data?.plan?.id;
  useEffect(() => { if (oid) fetchWeighBoxes(oid).then(setBoxes).catch(() => setBoxes([])); }, [oid]);
  // Có kế hoạch đang chạy: nạp số ml dự tính và số đang gõ dở trên máy
  useEffect(() => {
    if (!data) return;
    const d = data.plan ? loadDraft(data.plan.id) : null;
    setMl(data.plan ? String(data.plan.ml).replace('.', ',') : '');
    setStep(d?.step || (data.plan && params.get('buoc') === '2' ? 2 : 1)); setLeft(d?.left || {}); setCooked(d?.cooked || ''); setWeigh(d?.items || {}); setNote(d?.note || ''); setErr(null);
  }, [oid, planId]);
  useEffect(() => { if (planId && step > 1) saveDraft(planId, { step: step as SyrupDraft['step'], left, cooked, items: weigh, note }); }, [planId, step, left, cooked, weigh, note]);
  if (!outlet) return null;

  const hist = <Link to="/nuoc-duong/lich-su" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none', whiteSpace: 'nowrap' }}>Lịch sử</Link>;
  const shell = (body: React.ReactNode, bar?: React.ReactNode, onBack: () => void = back) => (
    <div className="screen">
      <Header title="Nấu nước đường" sub={outlet.name} back={onBack} right={hist} />
      {toast.node}
      <main className="main no-nav with-bar">{body}</main>
      {bar && <div className="bar no-nav">{err && <span className="err">{err}</span>}{bar}</div>}
    </div>
  );
  if (loading && !data) return shell(<Loading />);
  if (!data) return shell(<p className="err">Chưa tải được: {error || 'mất kết nối'}. Kiểm tra mạng rồi mở lại.</p>);
  if (!data.recipe_ml || !data.items.length) return shell(<p className="err">Chưa có công thức nước đường. Báo admin thêm công thức rồi mở lại.</p>);

  const recipe = data.recipe_ml;
  const plan = data.plan;
  const n = parseMl(ml);
  const nOk = n != null && n > 0;
  const leftMl = syrupNetOf(left, data.bottle);
  const cookedMl = parseMl(cooked);
  const cookedOk = cookedMl != null && cookedMl > 0;

  async function run(what: string, fn: () => Promise<void>) {
    setBusy(true); setErr(null);
    try { await fn(); } catch (e) { setErr(`${what}: ${errorText(e as Error)}. Kiểm tra mạng rồi bấm lại.`); } finally { setBusy(false); }
  }
  const savePlan = () => run('Chưa lưu được kế hoạch', async () => {
    await saveSyrupPlan(outlet.id, n!, clientId);
    setClientId(uuid()); setVer((v) => v + 1); bump();
    toast.show(`Đã lưu kế hoạch ${f1(n!)} ml. Nấu xong thì vào đây bấm Đã nấu.`);
  });
  const toCooked = () => run('Chưa sang bước sau được', async () => {
    if (n !== plan!.ml) await saveSyrupPlan(outlet.id, n!, uuid());
    setStep(2); setVer((v) => v + 1);
  });
  const dropPlan = () => run('Chưa bỏ được kế hoạch', async () => { await cancelSyrupPlan(plan!.id); dropDraft(plan!.id); setVer((v) => v + 1); bump(); toast.show('Đã bỏ kế hoạch nấu. Kho không thay đổi.'); });

  // ===== Bước 1: kế hoạch =====
  if (!plan || step === 1) {
    const need = data.items.map((i) => ({ ...i, need: nOk ? syrupUse(i, n!, recipe) : 0 }));
    const short = nOk ? need.filter((i) => i.need > i.book) : [];
    const days = nOk && data.avg_day > 0 ? n! / data.avg_day : 0;
    const bad = () => setErr('Chưa lưu: gõ số ml dự tính nấu, lớn hơn 0.');
    return shell(
      <>
        <Steps n={1} />
        <section className="card" style={{ display: 'grid', gap: 6 }}>
          <label className="h2" htmlFor="syrup-ml">Dự tính nấu bao nhiêu (ml)</label>
          <input id="syrup-ml" className="input" inputMode="decimal" placeholder={`Ví dụ ${f1(recipe * 2)}`} value={ml} onChange={(e) => { setMl(e.target.value.replace(/[^0-9.,]/g, '')); setErr(null); }} />
          {data.avg_day > 0 && <span className="xs muted">7 ngày qua trung bình mỗi ngày {data.kitchen ? 'giao chi nhánh' : 'dùng'} khoảng {f1(data.avg_day)} ml{days >= 1 ? `, nên ${f1(n!)} ml đủ cho khoảng ${Math.floor(days)} ngày` : ''}.</span>}
        </section>
        <section className="card" style={{ display: 'grid', gap: 6 }}>
          <span className="h2">Nguyên liệu cần lấy</span>
          {need.map((i) => <Row key={i.ingredient_id} a={i.name} b={nOk ? qtyLabel(i.need, i.unit) : '–'} strong color={nOk && i.need > i.book ? 'var(--warn)' : undefined} />)}
          <span className="xs muted">Tính theo công thức mẻ.{nOk && !short.length ? ' Kho đủ cho mẻ này.' : ''}</span>
          {short.map((i) => <span key={i.ingredient_id} className="xs" style={{ color: 'var(--warn)' }}>{i.name}: sổ kho {i.book > 0 ? `chỉ có ${qtyLabel(i.book, i.unit)}` : 'chưa có hàng'}. Có hàng về mà chưa ghi thì ghi nhập kho hoặc nhận phiếu giao trước khi bấm Đã nấu. Vẫn nấu được.</span>)}
        </section>
        <section className="card" style={{ background: 'var(--ok-bg)', display: 'grid', gap: 4 }}>
          <span className="strong small">Để riêng nước đường cũ</span>
          <span className="small">Nấu xong mới kiểm phần cũ còn dư. Đừng đổ chung với phần mới trước khi kiểm.</span>
        </section>
        <span className="xs muted">{plan ? `${plan.by} lên kế hoạch ${localDay(plan.at)}. ` : ''}App giữ kế hoạch này, thoát ra vẫn còn. Chưa ghi xong bước Đã nấu thì kho chưa thay đổi.</span>
      </>,
      plan ? (
        <div className="row" style={{ gap: 8 }}>
          <button className="btn secondary lg" style={{ flex: 1 }} disabled={busy} onClick={dropPlan}>Bỏ kế hoạch</button>
          <button className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={() => (nOk ? toCooked() : bad())}>Đã nấu</button>
        </div>
      ) : <button className="btn lg block" disabled={busy} onClick={() => (nOk ? savePlan() : bad())}>Lưu kế hoạch nấu</button>
    );
  }

  // ===== Bước 2: còn dư từ trước và số ml nấu được =====
  const sd = leftMl == null ? null : diffOf(leftMl, data.syrup.book, data.syrup.used, !data.last, data.pct, data.min);
  if (step === 2) {
    const next = () => {
      if (leftMl == null) return setErr('Chưa ghi nước đường còn dư: gõ số chai nguyên, cân chai dở, hoặc bấm Hết, không còn.');
      if (!cookedOk) return setErr('Chưa ghi số ml nấu được, lớn hơn 0.');
      setErr(null); setStep(3); window.scrollTo(0, 0);
      setWeigh((w) => { const x = { ...w }; for (const i of data.items) if (!x[i.ingredient_id]) x[i.ingredient_id] = { lines: [newLine(i)] }; return x; });
    };
    const other = data.last ? r1(data.syrup.book - data.last.after_ml + (data.kitchen ? data.syrup.sent : data.syrup.sold)) : 0;
    return shell(
      <>
        <Steps n={2} />
        <section className="card" style={{ display: 'grid', gap: 4 }}>
          <div className="row between"><span className="h2">Còn dư từ trước</span><strong className="num" style={{ color: leftMl == null ? 'var(--ink-muted)' : 'var(--ink-brand)' }}>{leftMl == null ? 'chưa ghi' : `${f1(leftMl)} ml`}</strong></div>
          {left.empty ? (
            <div className="row between small" style={{ marginTop: 6 }}><span className="muted">Hết, không còn</span><button type="button" className="btn secondary sm" onClick={() => setLeft({})}>Còn, ghi lại</button></div>
          ) : (
            <>
              <SyrupCount w={left} cfg={data.bottle} onChange={(patch) => { setErr(null); setLeft({ ...left, ...patch }); }} />
              <button type="button" className="small" style={{ ...linkBtn, color: 'var(--ink-muted)', textAlign: 'right', paddingTop: 6 }} onClick={() => { setErr(null); setLeft({ empty: true }); }}>Hết, không còn</button>
            </>
          )}
          {sd && (
            <div style={{ border: sd.over ? '1.5px solid var(--danger)' : '1px solid var(--border-strong)', borderRadius: 12, padding: 12, display: 'grid', gap: 4, marginTop: 12 }}>
              {sd.kind === 'first' ? <><span className="strong">Lần kiểm đầu tiên</span><span className="xs muted">App lấy số này làm mốc, chưa so lệch. Từ lần nấu sau mới biết thừa hay thiếu.</span></>
                : sd.kind === 'no_stock' ? <><span className="strong">Sổ kho chưa có đủ nước đường</span><span className="xs muted">Có mẻ nấu hoặc phiếu giao chưa ghi vào app, nên lần này không so lệch. App lấy số vừa kiểm làm mốc mới.</span></>
                : <>
                  <div className="row between"><span className="strong" style={{ color: sd.over ? 'var(--danger)' : undefined }}>{diffText(sd.diff, 'ml')}{sd.over ? ', cần chú ý' : ''}</span>{sd.pct != null && sd.diff !== 0 && <span className={`badge ${sd.over ? 'danger' : 'ok'}`}>Lệch {sd.pct}%</span>}</div>
                  <Row a={`Sau lần nấu trước (${localDay(data.last!.at)})`} b={`${f1(data.last!.after_ml)} ml`} />
                  {data.kitchen ? <Row a="Đã giao chi nhánh" b={`− ${f1(data.syrup.sent)} ml`} /> : <Row a={`Đã bán ${data.last!.cups} ly, chai theo công thức`} b={`− ${f1(data.syrup.sold)} ml`} />}
                  {Math.abs(other) >= 0.1 && <Row a="Nhập, nhận, hủy, kiểm kho" b={`${other > 0 ? '+' : '−'} ${f1(Math.abs(other))} ml`} />}
                  <Row a="Lẽ ra còn" b={`${f1(sd.expected)} ml`} strong />
                  {sd.over && <>
                    <span className="xs muted">Lệch trên {f1(data.pct)}% lượng đã dùng. Vẫn lưu được, app ghi vào Cần xử lý cho chủ xem.</span>
                    <input className="input sm" placeholder="Ghi chú (không bắt buộc)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
                  </>}
                </>}
            </div>
          )}
        </section>
        <section className="card" style={{ display: 'grid', gap: 6 }}>
          <label className="h2" htmlFor="syrup-cooked">Nấu được (ml)</label>
          <input id="syrup-cooked" className="input" inputMode="decimal" placeholder="Đo bằng bình có vạch ml" value={cooked} onChange={(e) => { setErr(null); setCooked(e.target.value.replace(/[^0-9.,]/g, '')); }} />
          <span className="xs muted">Dự tính {f1(plan.ml)} ml. Chỉ ghi phần mới nấu, không cộng phần còn dư.</span>
        </section>
      </>,
      <button className="btn lg block" onClick={next}>Tiếp: cân nguyên liệu còn</button>,
      () => { setErr(null); setStep(1); }
    );
  }

  // ===== Bước 3: nguyên liệu còn lại =====
  const cml = cookedMl || 0;
  const rows = data.items.map((i) => {
    const w = weigh[i.ingredient_id], net = boxesNet(w), use = syrupUse(i, cml, recipe);
    return { i, w, net, use, d: net == null ? null : diffOf(net, i.book - use, i.used + use, i.first, data.pct, data.min) };
  });
  const setW = (i: SyrupItem, patch: Partial<WeighInput>) => { setErr(null); setWeigh((x) => ({ ...x, [i.ingredient_id]: { ...(x[i.ingredient_id] || {}), ...patch } })); };
  const setLine = (i: SyrupItem, k: number, patch: Partial<WeighLine>) => {
    const ls = [...(weigh[i.ingredient_id]?.lines || [])]; const l = { ...ls[k], ...patch }; ls[k] = l;
    if (patch.box !== undefined || patch.tare !== undefined || patch.n !== undefined) saveBox(`${i.ingredient_id}#goc`, { box: l.box, label: l.boxLabel, tare: l.tare, n: l.n });
    setW(i, { lines: ls, empty: false });
  };
  const save = () => {
    const miss = rows.filter((r) => r.net == null).map((r) => r.i.name);
    if (miss.length) return setErr(`Chưa cân ${miss.join(', ')}. Chọn hộp, gõ tổng cân, hoặc bấm Hết, không còn.`);
    if (leftMl == null || !cookedOk) { setStep(2); return setErr('Thiếu số còn dư hoặc số ml nấu được. Ghi lại rồi bấm Tiếp.'); }
    run('Chưa lưu được mẻ nấu', async () => {
      const r = await finishSyrup({ id: plan.id, left_ml: leftMl, left_parts: left.empty ? [{ empty: true }] : [{ full: left.full || '0', open: [{ gross: left.gross, n: left.n || '1' }, ...(left.more || [])] }],
        cooked_ml: cml, note, items: rows.map((x) => ({ ingredient_id: x.i.ingredient_id, net: x.net!, parts: x.w?.empty ? [{ empty: true }] : (x.w?.lines || []) })) });
      dropDraft(plan.id); setStep(1); setVer((v) => v + 1); bump();
      toast.show(`Đã lưu mẻ ${f1(cml)} ml.${r.over ? ' Phần lệch đã ghi vào Cần xử lý.' : ''}`);
    });
  };
  return shell(
    <>
      <Steps n={3} />
      <section className="card" style={{ paddingBottom: 12 }}>
        <div className="h2">Nguyên liệu còn lại sau khi nấu</div>
        <div className="xs muted" style={{ padding: '2px 0 10px' }}>Cân phần chưa dùng.</div>
        {rows.map(({ i, w, use, d }) => (
          <div key={i.ingredient_id} style={{ padding: '12px 0', borderTop: '1px solid var(--border)' }}>
            <div className="row between"><span className="strong">{i.name}</span><span className="xs muted">mẻ này dùng {qtyLabel(use, i.unit)}</span></div>
            {w?.empty ? (
              <div className="row between small" style={{ marginTop: 6 }}><span className="muted">Hết, không còn</span><button type="button" className="btn secondary sm" onClick={() => setW(i, { empty: false, lines: [newLine(i)] })}>Còn, cân lại</button></div>
            ) : (
              <>
                {(w?.lines || []).map((l, k) => <BoxLine key={k} l={l} unit={i.unit} boxes={boxes} onChange={(patch) => setLine(i, k, patch)}
                  onRemove={(w?.lines || []).length > 1 ? () => setW(i, { lines: w!.lines!.filter((_, j) => j !== k) }) : undefined} />)}
                <div className="row between" style={{ paddingTop: 8 }}>
                  <button type="button" className="small strong" style={linkBtn} onClick={() => setW(i, { lines: [...(w?.lines || []), newLine(i)] })}>+ Thêm hộp khác</button>
                  <button type="button" className="small" style={{ ...linkBtn, color: 'var(--ink-muted)' }} onClick={() => setW(i, { empty: true, lines: [] })}>Hết, không còn</button>
                </div>
              </>
            )}
            {d && <ItemDiff d={d} unit={i.unit} pct={data.pct} />}
          </div>
        ))}
      </section>
      <section className="card">
        <div className="row between"><span className="strong">Nước đường sau khi nấu</span><strong className="num">{f1((leftMl || 0) + cml)} ml</strong></div>
        <span className="xs muted">{f1(leftMl || 0)} ml còn dư + {f1(cml)} ml nấu được</span>
      </section>
      <span className="xs muted">Lưu xong, sổ kho chỉnh về đúng số vừa kiểm.</span>
    </>,
    <button className="btn lg block" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu mẻ nấu'}</button>,
    () => { setErr(null); setStep(2); }
  );
}

/** Dòng cân mới: nhớ hộp dùng lần trước của nguyên liệu này trên máy. */
function newLine(i: SyrupItem): WeighLine {
  const m = loadBox()[`${i.ingredient_id}#goc`];
  return { state: 'goc', box: m?.box || '', boxLabel: m?.label, tare: m?.tare || '', n: m?.n || 1, gross: '' };
}
function ItemDiff({ d, unit, pct }: { d: Diff; unit: string; pct: number }) {
  if (d.kind === 'first') return <span className="xs muted" style={{ display: 'block', paddingTop: 8 }}>Lần cân đầu tiên: app lấy số này làm mốc, chưa so lệch.</span>;
  if (d.kind === 'no_stock') return <span className="xs" style={{ display: 'block', paddingTop: 8, color: 'var(--warn)' }}>Chưa ghi hàng vào: sổ kho không đủ cho mẻ này nên không so lệch. Lần sau có hàng về thì ghi nhập kho hoặc nhận phiếu giao trước khi nấu.</span>;
  return (
    <div style={{ display: 'grid', gap: 4, paddingTop: 8 }}>
      <Row a="Lẽ ra còn" b={`${f1(d.expected)} ${unit}`} />
      <Row a="Lệch" b={`${diffText(d.diff, unit)}${d.pct != null && d.diff !== 0 ? ` · ${d.pct}%` : ''}`} strong color={d.over ? 'var(--danger)' : 'var(--ok)'} />
      {d.over && <span className="xs muted">Lệch trên {f1(pct)}% lượng đã dùng, cần chú ý. Vẫn lưu được, app ghi vào Cần xử lý.</span>}
    </div>
  );
}
