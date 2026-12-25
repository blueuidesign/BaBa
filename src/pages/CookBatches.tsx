import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnToday } from '../lib/format';
import { Empty, Header, Loading, reasonDialog, useToast } from '../components/ui';
import { cookRatio, defaultRaw, ratioOf, fetchCookBatches, parseWeight, per100, planProgress, ratioLabel, rowState, rpcCook, sellUntil, type CookBatch, type PlanRow } from '../lib/cookBatch';
import { qtyLabel, unitLabel } from '../lib/transfers';

const errMsg = (e: unknown) => (e as Error).message || 'lỗi không rõ';

/**
 * Mẻ nấu ở bếp (thiết kế BC04, KH05): danh sách từng loại theo kế hoạch đã chốt, mỗi loại ghi số lấy ra và "Nấu xong cân được".
 * Loại cần ngâm lấy từ kho đã ngâm, loại khác lấy từ khô (0136, Tùng 10/12 09:54); thấy kho có bao nhiêu, lấy dư được.
 * Ba trạng thái: Chưa nấu, Đang nấu, Xong. Kho bếp trừ hàng lấy ra lúc lưu số cân trước, cộng hàng đã nấu lúc có số cân sau.
 * "Lịch sử" (góc phải): các mẻ 30 ngày, hoàn tác, và ghi mẻ ngoài kế hoạch.
 */
export default function CookBatches() {
  const { outlet } = useApp();
  const toast = useToast();
  const nav = useNavigate();
  const [view, setView] = useState<'plan' | 'history'>('plan');
  const [vals, setVals] = useState<Record<string, { raw?: string; cooked?: string }>>({}); // số đang gõ của từng dòng kế hoạch
  const [more, setMore] = useState<Record<string, boolean>>({}); // dòng đã xong mà bếp muốn nấu thêm một mẻ
  const [ids, setIds] = useState<Record<string, string>>({});
  const [pick, setPick] = useState('');
  const [raw, setRaw] = useState('');
  const [cooked, setCooked] = useState('');
  const [day, setDay] = useState(vnToday());
  const [note, setNote] = useState('');
  const [find, setFind] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId, setClientId] = useState(() => uuid());
  const [after, setAfter] = useState<Record<string, string>>({}); // số cân sau của các mẻ đang nấu
  const { data, loading, reload } = useLoad((oid) => fetchCookBatches(oid), []);
  if (!outlet) return null;

  if (outlet.model !== 'KITCHEN')
    return (
      <div className="screen">
        <Header title="Mẻ nấu" sub={outlet.name} back="/tai-khoan" />
        <main className="main no-nav">
          <Empty icon="blender" title="Mẻ nấu chỉ ghi ở bếp chính" text={`${outlet.name} là chi nhánh. Đổi sang cơ sở bếp rồi mở lại màn này.`}>
            <Link to="/co-so" className="btn secondary">Đổi cơ sở</Link>
          </Empty>
        </main>
      </div>
    );

  const items = data?.items || [];
  const soakOf = (rawId: string) => items.find((i) => i.ingredient_id === rawId);
  const src = (rawId: string) => (soakOf(rawId)?.needs_soak ? 'Đã ngâm' : 'Khô');
  const item = items.find((i) => i.ingredient_id === pick) || null;
  const q = find.trim().toLowerCase();
  const shown = items.filter((i) => !q || i.name.toLowerCase().includes(q));
  const rq = parseWeight(raw);
  const cq = parseWeight(cooked);

  async function save() {
    if (!item) return setErr('Chưa lưu: chưa chọn nguyên liệu. Bấm một dòng trong danh sách.');
    if (rq == null) return setErr('Chưa lưu: cần số cân trước khi nấu, là số dương.');
    if (cooked.trim() !== '' && cq == null) return setErr('Chưa lưu: số cân sau khi nấu phải là số dương. Chưa nấu xong thì để trống ô này.');
    setBusy(true); setErr(null);
    try {
      await rpcCook('fn_post_cook_batch', { outlet_id: outlet!.id, ingredient_id: item.ingredient_id, raw_qty: rq, cooked_qty: cq, cooked_on: day, note, client_id: clientId });
      toast.show(cq == null ? `Đã ghi mẻ ${item.name} đang nấu. Kho bếp đã trừ hàng ${src(item.ingredient_id).toLowerCase()}. Nấu xong thì ghi số cân sau.` : `Đã ghi mẻ ${item.name}. Kho bếp đã trừ hàng ${src(item.ingredient_id).toLowerCase()} và cộng hàng đã nấu.`);
      setPick(''); setRaw(''); setCooked(''); setNote(''); setClientId(uuid());
      reload();
    } catch (e) {
      setErr(`Chưa ghi được mẻ nấu: ${errMsg(e)}. Kiểm tra lại rồi bấm Lưu lần nữa.`);
    } finally { setBusy(false); }
  }
  async function finish(b: CookBatch) {
    const v = parseWeight(after[b.id] || '');
    if (v == null) return setErr(`Chưa lưu: cần số cân sau khi nấu của mẻ ${b.name}, là số dương.`);
    setBusy(true); setErr(null);
    try { await rpcCook('fn_finish_cook_batch', { batch_id: b.id, cooked_qty: v }); toast.show(`Mẻ ${b.name} đã xong. Kho bếp đã cộng hàng đã nấu.`); setAfter({ ...after, [b.id]: '' }); reload(); }
    catch (e) { setErr(`Chưa ghi được số cân sau: ${errMsg(e)}. Tải lại màn rồi thử lần nữa.`); }
    finally { setBusy(false); }
  }
  async function reverse(b: CookBatch) {
    const why = await reasonDialog({ title: `Hoàn tác mẻ ${b.name} ngày ${ddmm(b.cooked_on)}?`, text: `Kho bếp cộng lại hàng ${b.from_soaked ? 'đã ngâm' : 'khô'} và trừ lại hàng đã nấu của mẻ này. Mẻ vẫn nằm trong lịch sử.`, ok: 'Hoàn tác', cancel: 'Thôi', danger: true, reason: { label: 'Lý do hoàn tác', required: true } });
    if (!why) return;
    try { await rpcCook('fn_reverse_cook_batch', { batch_id: b.id, reason: why }); toast.show('Đã hoàn tác mẻ nấu.'); reload(); }
    catch (e) { setErr(`Chưa hoàn tác được: ${errMsg(e)}. Tải lại màn rồi thử lần nữa.`); }
  }

  const plan = data?.plan || null;
  const prog = planProgress(plan?.rows || []);
  const rawUsed = (plan?.rows || []).reduce((t, r) => t + r.raw_done, 0);
  const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
  const setVal = (id: string, k: 'raw' | 'cooked', v: string) => { setErr(null); setVals((s) => ({ ...s, [id]: { ...s[id], [k]: v } })); };
  /** Dòng đang mở ô nhập mẻ mới: chưa nấu, hoặc đã xong mà bếp bấm "Nấu thêm". */
  const isNew = (r: PlanRow) => rowState(r) === 'todo' || (rowState(r) !== 'cooking' && !!more[r.raw_id]);
  /** Số đang hiện ở ô: bếp gõ thì theo số gõ; chưa gõ thì điền sẵn theo kế hoạch và tỷ lệ nấu (Tùng 09/12 16:11). */
  const rawVal = (r: PlanRow) => { const v = vals[r.raw_id]?.raw; if (v !== undefined) return v; const d = isNew(r) ? defaultRaw(r) : 0; return d > 0 ? String(d) : ''; };
  // Số cân sau để trống cho bếp cân thật (Tùng 09/12 16:36): chỉ có hạt gốc thì lưu thành mẻ đang nấu, có đủ hai số thì lưu Xong.
  const cookedVal = (r: PlanRow) => vals[r.raw_id]?.cooked ?? '';

  /** "Lưu mẻ nấu": lưu mọi dòng đang có số. Dòng chỉ có số cân trước thành "Đang nấu"; dòng đang nấu có số cân sau thành "Xong". */
  async function saveAll(only?: PlanRow) {
    if (!plan) return;
    const jobs: { r: PlanRow; fn: 'fn_post_cook_batch' | 'fn_finish_cook_batch'; p: Record<string, unknown> }[] = [];
    for (const r of only ? [only] : plan.rows) {
      const raw = rawVal(r).trim(), ck = cookedVal(r).trim();
      if (r.cooking) {
        if (ck === '') { if (only) return setErr(`Chưa đánh dấu xong được: ${r.name} chưa có số cân sau khi nấu. Cân rồi nhập vào ô "Nấu xong cân được".`); continue; }
        const c = parseWeight(ck);
        if (c == null) return setErr(`Chưa lưu: số "Nấu xong cân được" của ${r.name} phải là số dương.`);
        jobs.push({ r, fn: 'fn_finish_cook_batch', p: { batch_id: r.cooking.id, cooked_qty: c } });
      } else if (isNew(r) && (raw !== '' || ck !== '')) {
        const q = parseWeight(raw);
        if (q == null) return setErr(`Chưa lưu: ${r.name} cần số "${src(r.raw_id)} lấy ra", là số dương.`);
        const c = ck === '' ? null : parseWeight(ck);
        if (ck !== '' && c == null) return setErr(`Chưa lưu: số "Nấu xong cân được" của ${r.name} phải là số dương. Chưa nấu xong thì để trống.`);
        jobs.push({ r, fn: 'fn_post_cook_batch', p: { outlet_id: outlet!.id, ingredient_id: r.raw_id, raw_qty: q, cooked_qty: c, cooked_on: vnToday(), client_id: ids[r.raw_id] || (ids[r.raw_id] = uuid()) } });
      }
    }
    if (!jobs.length) return setErr('Chưa có số nào để lưu. Nhập số cân cho ít nhất một loại rồi bấm Lưu mẻ nấu.');
    setBusy(true); setErr(null);
    const done: string[] = [];
    try {
      for (const j of jobs) { await rpcCook(j.fn, j.p); done.push(j.r.raw_id); }
      toast.show(`Đã lưu ${jobs.length} mẻ. Kho bếp đã cập nhật.`);
    } catch (e) {
      setErr(`Chưa lưu được mẻ ${jobs[done.length].r.name}: ${errMsg(e)}.${done.length ? ` ${done.length} mẻ trước đó đã lưu.` : ''} Kiểm tra lại rồi bấm Lưu lần nữa.`);
    } finally {
      setVals((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !done.includes(k))));
      setMore((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !done.includes(k))));
      setIds((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !done.includes(k))));
      setBusy(false); reload();
    }
  }

  const fld = (label: string, node: React.ReactNode) => <label className="xs muted" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>{label}{node}</label>;
  const fixed = (text: string) => <span className="input sm num" style={{ display: 'flex', alignItems: 'center', background: 'var(--bg-200)', color: 'var(--ink)' }}>{text}</span>;

  if (view === 'history')
    return (
      <div className="screen">
        <Header title="Lịch sử mẻ nấu" sub={outlet.name} back={() => { setView('plan'); setErr(null); setPick(''); }} />
        {toast.node}
        <main className="main no-nav">
          <div className="h2">Ghi mẻ ngoài kế hoạch</div>
            {!item ? (
              <>
                <input className="input sm" placeholder="Tìm nguyên liệu để nấu" value={find} onChange={(e) => setFind(e.target.value)} />
                <section className="card tight">
                  <div className="h2" style={{ padding: '12px 0 2px' }}>Chọn nguyên liệu</div>
                  {shown.map((i) => (
                    <button key={i.ingredient_id} type="button" className="list-row" style={{ border: 0, background: 'none', width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={() => { setPick(i.ingredient_id); setErr(null); }}>
                      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                        <span className="strong">{i.name}</span>
                        <span className="xs muted">
                          {i.needs_soak ? <>Đã ngâm còn <span style={(i.soaked_on_hand || 0) < 0 ? { color: 'var(--danger)' } : undefined}>{qtyLabel(Math.round(i.soaked_on_hand || 0), i.unit)}</span></>
                            : <>Khô còn <span style={i.raw_on_hand < 0 ? { color: 'var(--danger)' } : undefined}>{qtyLabel(Math.round(i.raw_on_hand), i.unit)}</span></>}
                          {i.cooked_id ? ` · đã nấu còn ${qtyLabel(Math.round(i.cooked_on_hand), i.unit)}` : ' · chưa nấu lần nào'}
                          {i.ratio != null ? ` · tỷ lệ thật ${ratioLabel(i.ratio)} (${i.batch_count} mẻ)` : ''}
                        </span>
                      </span>
                      <span className="small strong" style={{ color: 'var(--ink-brand)' }}>Nấu</span>
                    </button>
                  ))}
                  {!shown.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>{items.length ? 'Không có nguyên liệu nào khớp. Xóa ô tìm để xem tất cả.' : 'Chưa có nguyên liệu nào được đánh dấu do bếp nấu. Nhắn admin để thêm.'}</span>}
                  {items.length > 0 && <span className="xs muted" style={{ display: 'block', padding: '8px 0' }}>Danh sách gồm các nguyên liệu chính trong công thức của chi nhánh dùng bếp. Thiếu loại nào thì nhắn admin thêm.</span>}
                </section>
              </>
            ) : (
              <section className="card" style={{ display: 'grid', gap: 10 }}>
                <div className="row between"><span className="strong">{item.name}</span><button type="button" className="btn quiet" onClick={() => setPick('')}>Đổi nguyên liệu</button></div>
                <span className="xs muted">Sổ kho bếp: {item.needs_soak ? `đã ngâm còn ${qtyLabel(Math.round(item.soaked_on_hand || 0), item.unit)}` : `khô còn ${qtyLabel(Math.round(item.raw_on_hand), item.unit)}`}{item.cooked_id ? `, đã nấu còn ${qtyLabel(Math.round(item.cooked_on_hand), item.unit)}` : ''}.</span>
                <div className="row" style={{ gap: 8 }}>
                  <label className="xs muted" style={{ flex: 1 }}>Cân trước khi nấu ({unitLabel(item.unit)})
                    <input className="input sm" inputMode="decimal" autoFocus placeholder="0" value={raw} onChange={(e) => { setRaw(e.target.value); setErr(null); }} /></label>
                  <label className="xs muted" style={{ flex: 1 }}>Cân sau khi nấu ({unitLabel(item.unit)}), chưa xong thì để trống
                    <input className="input sm" inputMode="decimal" placeholder="0" value={cooked} onChange={(e) => { setCooked(e.target.value); setErr(null); }} /></label>
                </div>
                <label className="xs muted">Ngày nấu
                  <input type="date" className="input sm" max={vnToday()} min={vnToday(-6)} value={day} onChange={(e) => setDay(e.target.value)} /></label>
                <input className="input sm" placeholder="Ghi chú (không bắt buộc)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
                {rq != null && cq != null && (
                  <span className="small">Tỷ lệ mẻ này {ratioLabel(cookRatio(rq, cq))}. Bán được tới hết ngày {ddmm(sellUntil(day, data?.sell_days ?? 2))}.</span>
                )}
                {err && <span className="xs" style={{ color: 'var(--danger)', fontWeight: 700 }}>{err}</span>}
                <div className="row" style={{ gap: 8 }}>
                  <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={() => { setPick(''); setErr(null); }}>Thôi</button>
                  <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={save}>{cooked.trim() === '' ? 'Lưu, đang nấu' : 'Lưu mẻ đã xong'}</button>
                </div>
                <span className="xs muted">Cân {item.needs_soak ? 'hạt đã ngâm' : 'hạt khô'} trước khi nấu rồi lưu: kho bếp trừ {item.needs_soak ? `${item.name} (đã ngâm)` : item.name} ngay. Nấu xong cân lại và ghi số cân sau: kho bếp cộng "{item.name} (đã nấu)".</span>
              </section>
            )}
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Mẻ đã ghi trong 30 ngày</div>
              {err && !item && <span className="xs" style={{ color: 'var(--danger)', fontWeight: 700, display: 'block', padding: '4px 0' }}>{err}</span>}
              {(data?.batches || []).map((b) => (
                <div key={b.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', opacity: b.status === 'reversed' ? 0.55 : 1 }}>
                  <div className="row between"><span className="strong">{b.name} · {ddmm(b.cooked_on)} {b.cooking && <span className="badge warn">Đang nấu</span>}{!b.cooking && b.status === 'active' && <span className="badge ok">Xong</span>}</span><span className="num strong">{qtyLabel(b.raw_qty, b.unit)} → {b.cooked_qty == null ? 'chưa cân' : qtyLabel(b.cooked_qty, b.unit)}</span></div>
                  <span className="xs muted" style={{ display: 'block' }}>
                    {b.status === 'reversed' ? `Đã hoàn tác: "${b.reverse_reason}"` : b.ratio == null ? `Kho ${b.from_soaked ? 'đã ngâm' : 'khô'} đã trừ, chờ số cân sau` : `Tỷ lệ ${ratioLabel(b.ratio)}`} · {b.by} ghi {timeHM(b.at)}{b.note ? ` · "${b.note}"` : ''}
                  </span>
                  {b.cooking && (
                    <div className="row" style={{ gap: 8, marginTop: 6 }}>
                      <input className="input sm" inputMode="decimal" placeholder={`Nấu xong cân được (${unitLabel(b.unit)})`} style={{ flex: 1 }} value={after[b.id] || ''} onChange={(e) => { setAfter({ ...after, [b.id]: e.target.value }); setErr(null); }} />
                      <button type="button" className="btn" style={{ minHeight: 44 }} disabled={busy} onClick={() => finish(b)}>Xong</button>
                    </div>
                  )}
                  {b.can_reverse && <button type="button" className="btn quiet" style={{ paddingLeft: 0, color: 'var(--danger)' }} onClick={() => reverse(b)}>Hoàn tác</button>}
                </div>
              ))}
              {!(data?.batches || []).length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Chưa có mẻ nào. Chọn một nguyên liệu ở trên để ghi mẻ đầu tiên.</span>}
            </section>
        </main>
      </div>
    );

  const allDone = !!plan && prog.total > 0 && prog.done === prog.total;
  const typed = Object.values(vals).some((v) => (v.raw || '').trim() !== '' || (v.cooked || '').trim() !== '');
  const planTo = plan ? sellUntil(plan.date, plan.days) : '';
  return (
    <div className="screen">
      <Header title="Mẻ nấu" sub={plan ? `Ngày nấu ${ddmm(vnToday())} · theo kế hoạch ${sellUntil(plan.date, 1).slice(8, 10)}–${ddmm(planTo)}` : outlet.name} back="/"
        right={<button type="button" className="btn quiet" onClick={() => { setView('history'); setErr(null); }}>Lịch sử</button>} />
      {toast.node}
      <main className={`main no-nav ${plan ? 'with-bar' : ''}`}>
        {loading && !data ? <Loading /> : !plan ? (
          <Empty icon="blender" title="Chưa có kế hoạch nấu" text="Mẻ nấu đi theo kế hoạch nấu-giao: bếp nhập số ly từng món cho từng chi nhánh, app tính ra từng loại cần nấu bao nhiêu gam.">
            <Link to="/bep/ke-hoach" className="btn">Lên kế hoạch nấu-giao</Link>
          </Empty>
        ) : (
          <>
            <span className="small muted">Cân hạt lấy ra trước khi nấu, cân lại sau khi nấu. Loại cần ngâm lấy từ kho đã ngâm, loại khác lấy từ khô. Lấy dư được.</span>
            <section className="card tight">
              {plan.rows.map((r) => {
                const st = rowState(r);
                const v = vals[r.raw_id] || {};
                const open = isNew(r);
                return (
                  <div key={r.raw_id} style={{ padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
                    <div className="row between" style={{ gap: 8 }}>
                      <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                        <span className="strong">{r.name}</span>
                        {(() => {
                          const it = soakOf(r.raw_id);
                          if (it?.needs_soak) {
                            // KH05: loại cần ngâm thấy cần lấy bao nhiêu đã ngâm, kho đã ngâm có bao nhiêu
                            const need = defaultRaw(r), have = Math.round(it.soaked_on_hand || 0);
                            return <span className="xs muted">Cần {g(r.need_qty)} g đã nấu · đã ngâm cần lấy {g(need)} g · kho đã ngâm có <span style={have < need && st !== 'done' ? { color: 'var(--warn)', fontWeight: 600 } : { color: 'var(--ok)' }}>{g(have)} g</span></span>;
                          }
                          return <span className="xs muted">Cần {g(r.need_qty)} g đã nấu{r.raw_on_hand < r.need_qty - r.raw_done && st !== 'done' && st !== 'none' ? <span style={{ color: 'var(--warn)' }}> · kho khô còn {g(Math.max(0, r.raw_on_hand))} g</span> : <> · kho khô có {g(Math.max(0, r.raw_on_hand))} g</>}</span>;
                        })()}
                      </span>
                      {st === 'done' && <span className="badge ok">✓ Xong {r.done_at ? timeHM(r.done_at) : ''}</span>}
                      {st === 'cooking' && <><span className="badge warn">Đang nấu</span><button type="button" className="btn secondary" style={{ minHeight: 32, padding: '0 10px', fontSize: 13 }} disabled={busy} onClick={() => saveAll(r)}>Đánh dấu xong</button></>}
                      {st === 'todo' && <span className="badge muted">Chưa nấu</span>}
                      {st === 'none' && <span className="badge muted">Bếp có sẵn đủ</span>}
                    </div>
                    {st === 'none' && !open ? (
                      <span className="xs muted" style={{ display: 'block', marginTop: 4 }}>Cần giao {g(r.deliver_qty)} g, bếp đang có {g(r.cooked_on_hand)} g đã nấu. <button type="button" className="btn quiet" style={{ padding: 0, minHeight: 0, fontSize: 12 }} onClick={() => setMore({ ...more, [r.raw_id]: true })}>Vẫn nấu thêm</button></span>
                    ) : (
                      <>
                        {(st === 'done' || st === 'cooking') && (
                          <div className="row" style={{ gap: 8, marginTop: 6 }}>
                            {fld(`${src(r.raw_id)} lấy ra`, fixed(`${g(r.raw_done)} g`))}
                            {fld('Nấu xong cân được', st === 'cooking'
                              ? <input className="input sm" inputMode="decimal" placeholder="Chưa cân" aria-label={`Nấu xong cân được ${r.name}`} value={cookedVal(r)} onChange={(e) => setVal(r.raw_id, 'cooked', e.target.value)} />
                              : fixed(`${g(r.cooked_done)} g`))}
                          </div>
                        )}
                        {st === 'done' && r.raw_done > 0 && <span className="xs muted" style={{ display: 'block', marginTop: 4 }}>100 g {src(r.raw_id).toLowerCase()} ra {per100(r.raw_done, r.cooked_done)} g đã nấu · tỷ lệ dùng để tính {ratioOf(r).toLocaleString('vi-VN')}{r.cooked_done < r.need_qty ? <span style={{ color: 'var(--warn)' }}> · còn thiếu {g(r.need_qty - r.cooked_done)} g</span> : null}</span>}
                        {st === 'done' && !open && <button type="button" className="btn quiet" style={{ padding: 0, minHeight: 28, fontSize: 12 }} onClick={() => setMore({ ...more, [r.raw_id]: true })}>Nấu thêm một mẻ</button>}
                        {open && (
                          <div className="row" style={{ gap: 8, marginTop: 6 }}>
                            {fld(st === 'todo' ? `${src(r.raw_id)} lấy ra` : `Mẻ thêm: ${src(r.raw_id).toLowerCase()} lấy ra`, <input className="input sm" inputMode="decimal" placeholder="Chưa cân" aria-label={`${src(r.raw_id)} lấy ra ${r.name}`} value={rawVal(r)} onChange={(e) => setVal(r.raw_id, 'raw', e.target.value)} />)}
                            {fld('Nấu xong cân được', <input className="input sm" inputMode="decimal" placeholder="Chưa cân" aria-label={`Nấu xong cân được ${r.name}`} value={cookedVal(r)} onChange={(e) => setVal(r.raw_id, 'cooked', e.target.value)} />)}
                          </div>
                        )}
                        {open && (() => {
                          // Lấy dư được (Tùng 09:47): ghi rõ dư bao nhiêu; lấy hơn kho có thì sổ âm, nhắc ghi mẻ ngâm hoặc nhập hàng
                          const q = parseWeight(rawVal(r)); if (q == null) return null;
                          const it = soakOf(r.raw_id), need = defaultRaw(r), have = it?.needs_soak ? (it.soaked_on_hand || 0) : r.raw_on_hand;
                          const over = need > 0 && q > need ? q - need : 0;
                          return (over > 0 || q > have) ? <span className="xs" style={{ display: 'block', marginTop: 4, color: 'var(--warn)' }}>
                            {over > 0 ? `Lấy dư ${g(over)} g so với cần` : ''}{over > 0 && q > have ? ' · ' : ''}{q > have ? `lấy hơn kho ${src(r.raw_id).toLowerCase()} có, sổ sẽ âm${it?.needs_soak ? '; ghi mẻ ngâm trước' : ''}` : ''}</span> : null;
                        })()}
                      </>
                    )}
                  </div>
                );
              })}
              {!plan.rows.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Kế hoạch này không có loại nào cần nấu. Sang Chia hàng để lập phiếu giao.</span>}
            </section>
            <span className="xs muted">Kế hoạch {plan.cups} ly, {plan.by} chốt {timeHM(plan.created_at)} ngày {ddmm(plan.date)}. <Link to="/bep/ke-hoach">Lập lại kế hoạch</Link></span>
          </>
        )}
      </main>
      {plan && (
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <div className="bar-row">
            <div className="bar-total"><span className="strong small">Xong {prog.done} / {prog.total} mẻ{prog.cooking ? ` · ${prog.cooking} đang nấu` : ''}</span><span className="label">Đã lấy ra {g(rawUsed)} g</span></div>
            {(allDone || !plan.rows.length) && !typed
              ? <button className="btn lg" onClick={() => nav('/bep/chia-hang')}>Chia hàng</button>
              : <button className="btn lg" disabled={busy} onClick={() => saveAll()}>Lưu mẻ nấu</button>}
          </div>
        </div>
      )}
    </div>
  );
}
