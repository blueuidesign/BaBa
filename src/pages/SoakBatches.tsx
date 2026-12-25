import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnToday } from '../lib/format';
import { Empty, Header, Loading, reasonDialog, useToast } from '../components/ui';
import { parseWeight, ratioLabel } from '../lib/cookBatch';
import { fetchSoak, rpcSoak, soakNeed, type SoakBatch, type SoakItem } from '../lib/soak';

const errMsg = (e: unknown) => (e as Error).message || 'lỗi không rõ';
const g = (n: number) => Math.round(n).toLocaleString('vi-VN');

/**
 * Mẻ ngâm (thiết kế KH04, Tùng 10/12 09:38–09:54; 0136): mỗi loại cần ngâm thấy kế hoạch cần bao nhiêu gam đã ngâm,
 * kho đã ngâm có sẵn bao nhiêu, cần ngâm thêm bao nhiêu. App điền sẵn số khô cần ngâm, bếp sửa được, ngâm dư được.
 * Ghi hai lần như Mẻ nấu: cân khô lấy ra rồi lưu (kho khô trừ ngay), ngâm xong cân lại (kho đã ngâm cộng).
 */
export default function SoakBatches() {
  const { outlet } = useApp();
  const toast = useToast();
  const [view, setView] = useState<'now' | 'history'>('now');
  const [vals, setVals] = useState<Record<string, { dry?: string; soaked?: string }>>({});
  const [extra, setExtra] = useState<Record<string, boolean>>({}); // loại đã đủ mà bếp muốn ngâm thêm
  const [after, setAfter] = useState<Record<string, string>>({}); // số cân sau của mẻ đang ngâm
  const [ids, setIds] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data, loading, reload } = useLoad((oid) => fetchSoak(oid), []);
  if (!outlet) return null;

  if (outlet.model !== 'KITCHEN')
    return (
      <div className="screen">
        <Header title="Mẻ ngâm" sub={outlet.name} back="/" />
        <main className="main no-nav"><Empty icon="blender" title="Mẻ ngâm chỉ ghi ở bếp chính" text={`${outlet.name} là chi nhánh. Đổi sang cơ sở bếp rồi mở lại màn này.`}><Link to="/co-so" className="btn secondary">Đổi cơ sở</Link></Empty></main>
      </div>
    );

  const items = data?.items || [];
  const dryVal = (i: SoakItem) => { const v = vals[i.ingredient_id]?.dry; if (v !== undefined) return v; const d = soakNeed(i).dry; return d > 0 ? String(d) : ''; };
  const setVal = (id: string, k: 'dry' | 'soaked', v: string) => { setErr(null); setVals((s) => ({ ...s, [id]: { ...s[id], [k]: v } })); };

  async function saveAll() {
    const jobs: { name: string; fn: 'fn_post_soak_batch' | 'fn_finish_soak_batch'; p: Record<string, unknown>; key: string }[] = [];
    for (const i of items) {
      for (const s of i.soaking) {
        const v = (after[s.id] || '').trim();
        if (!v) continue;
        const q = parseWeight(v);
        if (q == null) return setErr(`Chưa lưu: số "Ngâm xong cân" của ${i.name} phải là số dương.`);
        jobs.push({ name: i.name, fn: 'fn_finish_soak_batch', p: { batch_id: s.id, soaked_qty: q }, key: s.id });
      }
      const show = soakNeed(i).more > 0 || extra[i.ingredient_id] || (vals[i.ingredient_id]?.dry || '').trim() !== '';
      if (!show) continue;
      const dv = dryVal(i).trim(), sv = (vals[i.ingredient_id]?.soaked || '').trim();
      if (!dv && !sv) continue;
      const d = parseWeight(dv);
      if (d == null) return setErr(`Chưa lưu: ${i.name} cần số "Khô lấy ra", là số dương.`);
      const s = sv === '' ? null : parseWeight(sv);
      if (sv !== '' && s == null) return setErr(`Chưa lưu: số "Ngâm xong cân" của ${i.name} phải là số dương. Chưa ngâm xong thì để trống.`);
      jobs.push({ name: i.name, fn: 'fn_post_soak_batch', key: i.ingredient_id,
        p: { outlet_id: outlet!.id, ingredient_id: i.ingredient_id, raw_qty: d, soaked_qty: s, soaked_on: vnToday(), client_id: ids[i.ingredient_id] || (ids[i.ingredient_id] = uuid()) } });
    }
    if (!jobs.length) return setErr('Chưa có số nào để lưu. Nhập số khô lấy ra, hoặc số cân sau của mẻ đang ngâm.');
    setBusy(true); setErr(null);
    const done: string[] = [];
    try {
      for (const j of jobs) { await rpcSoak(j.fn, j.p); done.push(j.key); }
      toast.show(`Đã lưu ${jobs.length} mẻ ngâm. Kho bếp đã cập nhật.`);
    } catch (e) {
      setErr(`Chưa lưu được mẻ ${jobs[done.length].name}: ${errMsg(e)}.${done.length ? ` ${done.length} mẻ trước đó đã lưu.` : ''}`);
    } finally {
      setVals((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !done.includes(k))));
      setAfter((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !done.includes(k))));
      setIds((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !done.includes(k))));
      setExtra((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !done.includes(k))));
      setBusy(false); reload();
    }
  }
  async function reverse(b: SoakBatch) {
    const why = await reasonDialog({ title: `Hoàn tác mẻ ngâm ${b.name} ngày ${ddmm(b.soaked_on)}?`, text: 'Kho bếp cộng lại hàng khô và trừ lại hàng đã ngâm của mẻ này. Mẻ vẫn nằm trong lịch sử.', ok: 'Hoàn tác', cancel: 'Thôi', danger: true, reason: { label: 'Lý do hoàn tác', required: true } });
    if (!why) return;
    try { await rpcSoak('fn_reverse_soak_batch', { batch_id: b.id, reason: why }); toast.show('Đã hoàn tác mẻ ngâm.'); reload(); }
    catch (e) { setErr(`Chưa hoàn tác được: ${errMsg(e)}.`); }
  }

  const fld = (label: string, node: React.ReactNode) => <label className="xs muted" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>{label}{node}</label>;

  if (view === 'history')
    return (
      <div className="screen">
        <Header title="Lịch sử mẻ ngâm" sub={outlet.name} back={() => { setView('now'); setErr(null); }} />
        {toast.node}
        <main className="main no-nav">
          {err && <span className="err">{err}</span>}
          <section className="card tight">
            {(data?.batches || []).map((b) => (
              <div key={b.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', opacity: b.status === 'reversed' ? 0.55 : 1 }}>
                <div className="row between"><span className="strong">{b.name} · {ddmm(b.soaked_on)} {b.soaking && <span className="badge info">Đang ngâm</span>}</span>
                  <span className="num strong">{g(b.raw_qty)} g → {b.soaked_qty == null ? 'chưa cân' : `${g(b.soaked_qty)} g`}</span></div>
                <span className="xs muted" style={{ display: 'block' }}>{b.status === 'reversed' ? `Đã hoàn tác: "${b.reverse_reason}"` : b.ratio == null ? 'Kho khô đã trừ, chờ số cân sau' : `Tỷ lệ ${ratioLabel(b.ratio)}`} · {b.by} ghi {timeHM(b.at)}</span>
                {b.can_reverse && <button type="button" className="btn quiet" style={{ paddingLeft: 0, color: 'var(--danger)' }} onClick={() => reverse(b)}>Hoàn tác</button>}
              </div>
            ))}
            {!(data?.batches || []).length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Chưa có mẻ ngâm nào trong 30 ngày.</span>}
          </section>
        </main>
      </div>
    );

  return (
    <div className="screen">
      <Header title="Mẻ ngâm" sub={`${outlet.name} · ${ddmm(vnToday())}`} back="/" right={<button type="button" className="btn quiet" onClick={() => { setView('history'); setErr(null); }}>Lịch sử</button>} />
      {toast.node}
      <main className="main no-nav with-bar">
        {loading && !data ? <Loading /> : !items.length ? (
          <Empty icon="blender" title="Chưa có loại nào cần ngâm" text="Admin đặt loại cần ngâm ở Thiết lập, mục Ngâm và nấu từng loại hạt." />
        ) : (
          <>
            {!data!.has_plan && <span className="small muted">Chưa có kế hoạch nấu-giao đang chạy nên app chưa gợi ý số cần ngâm. Vẫn ghi mẻ ngâm được.</span>}
            {items.map((i) => {
              const n = soakNeed(i);
              const enough = data!.has_plan && n.more === 0;
              const open = n.more > 0 || !!extra[i.ingredient_id] || !data!.has_plan;
              const pct = n.need > 0 ? Math.min(100, Math.round((Math.min(n.have + n.pending, n.need) / n.need) * 100)) : 100;
              const d = parseWeight(dryVal(i));
              const over = d != null && n.dry > 0 && d > n.dry ? d - n.dry : 0;
              return (
                <section key={i.ingredient_id} className="card" style={{ display: 'grid', gap: 4 }}>
                  <div className="row between"><span className="strong">{i.name}</span>
                    {i.soaking.length ? <span className="badge info">Đang ngâm</span> : enough ? <span className="badge ok">Đủ</span> : data!.has_plan ? <span className="badge muted">Chưa ngâm</span> : null}</div>
                  {data!.has_plan && (
                    <>
                      <div style={{ display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', background: 'var(--border)', margin: '2px 0' }}>
                        <span style={{ width: `${pct}%`, background: 'var(--brand)' }} /><span style={{ width: `${100 - pct}%`, background: '#f1c27d' }} />
                      </div>
                      <div className="row between small"><span>Kế hoạch cần đã ngâm</span><strong className="num">{g(n.need)} g</strong></div>
                    </>
                  )}
                  <div className="row between small"><span>Kho đã ngâm có sẵn</span><strong className="num" style={{ color: 'var(--ok)' }}>{g(n.have)} g</strong></div>
                  {n.pending > 0 && <div className="row between small"><span>Đang ngâm (ước tính ra)</span><strong className="num">{g(n.pending)} g</strong></div>}
                  {data!.has_plan && n.more > 0 && <div className="row between small"><span>Cần ngâm thêm</span><strong className="num" style={{ color: 'var(--warn)' }}>{g(n.more)} g</strong></div>}
                  <span className="xs muted">{n.more > 0 ? `≈ ${g(n.dry)} g khô theo tỷ lệ ngâm ${i.soak_ratio.toLocaleString('vi-VN')} · ` : ''}kho khô có {g(Math.max(0, i.dry_on_hand))} g{i.ratio != null ? ` · tỷ lệ thật ${ratioLabel(i.ratio)}` : ''}</span>
                  {i.soaking.map((s) => (
                    <div key={s.id} className="row" style={{ gap: 8, marginTop: 4 }}>
                      {fld(`Khô lấy ra lúc ${timeHM(s.at)}`, <span className="input sm num" style={{ display: 'flex', alignItems: 'center', background: 'var(--bg-200)' }}>{g(s.raw_qty)} g</span>)}
                      {fld('Ngâm xong cân (g)', <input className="input sm" inputMode="decimal" placeholder="Nhập số cân" aria-label={`Ngâm xong cân ${i.name}`} value={after[s.id] || ''} onChange={(e) => { setErr(null); setAfter({ ...after, [s.id]: e.target.value }); }} />)}
                    </div>
                  ))}
                  {open ? (
                    <>
                      <div className="row" style={{ gap: 8, marginTop: 4 }}>
                        {fld('Khô lấy ra (g)', <input className="input sm" inputMode="decimal" placeholder="Chưa cân" aria-label={`Khô lấy ra ${i.name}`} value={dryVal(i)} onChange={(e) => setVal(i.ingredient_id, 'dry', e.target.value)} />)}
                        {fld('Ngâm xong cân (g)', <input className="input sm" inputMode="decimal" placeholder="Cân sau" aria-label={`Ngâm xong cân mẻ mới ${i.name}`} value={vals[i.ingredient_id]?.soaked || ''} onChange={(e) => setVal(i.ingredient_id, 'soaked', e.target.value)} />)}
                      </div>
                      <span className="xs muted">Không ngâm loại này lúc này thì xóa số ở ô Khô lấy ra. {over > 0 ? <span style={{ color: 'var(--warn)' }}>Ngâm dư {g(over)} g khô so với cần · </span> : null}{d != null && d > i.dry_on_hand ? <span style={{ color: 'var(--warn)' }}>lấy hơn kho khô có, sổ khô sẽ âm · </span> : null}để trống ô ngâm xong thì lưu là đang ngâm</span>
                    </>
                  ) : (
                    <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: '4px 0 0', textAlign: 'left' }} onClick={() => setExtra({ ...extra, [i.ingredient_id]: true })}>+ Ngâm thêm</button>
                  )}
                </section>
              );
            })}
          </>
        )}
      </main>
      {items.length > 0 && (
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <button className="btn lg block" disabled={busy} onClick={saveAll}>Lưu</button>
        </div>
      )}
    </div>
  );
}
