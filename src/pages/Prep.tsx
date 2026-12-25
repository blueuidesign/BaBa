import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnDay } from '../lib/format';
import { confirmDialog, Empty, Header, Loading, useToast } from '../components/ui';
import { parseWeight } from '../lib/cookBatch';
import {
  actualRatio, allCards, cupRows, cupsByOutlet, directRows, doneWord, fetchPrep, reviewRows, rpcPrep, soakedOut, STEP_LABEL, stepCount,
  type PrepBatch, type PrepCard, type ReviewRow, type Step
} from '../lib/prep';

const errMsg = (e: unknown) => (e as Error).message || 'lỗi không rõ';
const g = (n: number) => Math.round(n).toLocaleString('vi-VN');
const r2 = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
const INTRO: Record<Step, string> = {
  1: 'Các loại cần ngâm theo kế hoạch nấu-giao. Ngâm món nào thì nhập số mang đi ngâm và bấm Đã ngâm. Ngâm xong thành Sơ chế, tính theo gam khô. Ngâm lâu thì cứ để đó, lúc khác mở lại màn này làm tiếp.',
  2: 'Hạt đã ngâm: mang hết đi nấu, chỉ nhập tổng số cân sau khi nấu (nấu nhiều nồi thì cộng lại). Món lấy từ Gốc thì app lấy theo kế hoạch, bấm Sửa nếu lấy khác.',
  3: 'Có bao nhiêu mang hết đi rang hoặc tách. Làm xong nhập tổng số cân sau và bấm xác nhận.',
  4: 'So kế hoạch nấu-giao với hàng Sẵn dùng bếp đang có. Chốt rồi vẫn sửa được khi chưa lập phiếu giao.'
};

/** Màn Chế biến (thiết kế CB01–CB06; migration 0143): 4 bước Ngâm · Nấu · Rang, tách · Rà soát, theo kế hoạch nấu-giao đang chạy. */
export default function Prep() {
  const { outlet } = useApp();
  const toast = useToast();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const step = (Number(sp.get('b')) || 1) as Step;
  const go = (s: Step) => { setErr(null); setSp({ b: String(s) }, { replace: true }); window.scrollTo(0, 0); };
  // Bước 4 có hai tab (Tùng 10/12 16:07): Theo nguyên liệu (đầu, mặc định) và Theo ly; mon = chi tiết một món (CB08)
  const view = sp.get('v') === 'ly' ? 'ly' : 'nl';
  const mon = sp.get('mon');
  const setView = (v: 'nl' | 'ly') => setSp(v === 'ly' ? { b: '4', v: 'ly' } : { b: '4' }, { replace: true });
  const openMon = (k: string | null) => { setSp(k ? { b: '4', v: 'ly', mon: k } : { b: '4', v: 'ly' }); window.scrollTo(0, 0); };
  const [showOk, setShowOk] = useState<Record<string, boolean>>({});
  const [vals, setVals] = useState<Record<string, string>>({}); // ô số đang gõ, khóa: thẻ|out hoặc thẻ|raw
  const [rawOpen, setRawOpen] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<string | null>(null); // id mẻ đang sửa
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: plan, loading, reload } = useLoad((oid) => fetchPrep(oid), []);
  if (!outlet) return null;

  if (outlet.model !== 'KITCHEN')
    return (
      <div className="screen">
        <Header title="Chế biến" sub={outlet.name} back="/" />
        <main className="main no-nav">
          <Empty icon="blender" title="Chế biến chỉ làm ở bếp chính" text={`${outlet.name} là chi nhánh. Đổi sang cơ sở bếp rồi mở lại màn này.`}>
            <Link to="/co-so" className="btn secondary">Đổi cơ sở</Link>
          </Empty>
        </main>
      </div>
    );

  const head = <Header title="Chế biến" sub={plan ? `Kế hoạch ${ddmm(vnDay(plan.created_at))} · ${plan.cups} ly · ${plan.outlets.join(', ')}` : outlet.name} back="/"
    right={<Link to="/bep/me-nau" className="btn quiet">Lịch sử</Link>} />;
  if (loading && !plan) return <div className="screen">{head}<main className="main no-nav"><Loading /></main></div>;
  if (!plan)
    return (
      <div className="screen">{head}
        <main className="main no-nav">
          <Empty icon="blender" title="Chưa có kế hoạch nấu-giao" text="Màn Chế biến tính số cần ngâm, nấu, rang theo kế hoạch nấu-giao đang chạy. Lên kế hoạch trước rồi quay lại.">
            <Link to="/bep/ke-hoach" className="btn">Lên kế hoạch nấu-giao</Link>
          </Empty>
        </main>
      </div>
    );

  const cards = allCards(plan.items);
  const closed = !!plan.closed;
  const key = (c: PrepCard) => `${c.item.raw_id}|${c.part}`;
  const val = (k: string, def = '') => vals[k] ?? def;
  const setVal = (k: string, v: string) => { setErr(null); setVals({ ...vals, [k]: v }); };

  async function call(fn: Parameters<typeof rpcPrep>[0], p: Record<string, unknown>, ok: string) {
    setBusy(true); setErr(null);
    try { await rpcPrep(fn, p); toast.show(ok); await reload(); return true; }
    catch (e) { setErr(`Chưa lưu được: ${errMsg(e)}`); return false; }
    finally { setBusy(false); }
  }

  // Ghi một việc: ngâm nhập số khô (sơ chế = khô × tỷ lệ ngâm); luộc, nấu, rang, tách nhập số cân sau
  async function confirm(c: PrepCard) {
    const k = key(c);
    const i = c.item;
    if (c.part === 'pre' && !i.needs_boil) {
      const raw = parseWeight(val(`${k}|raw`, c.suggestRaw ? String(c.suggestRaw) : ''));
      if (raw == null) return setErr(`Chưa lưu: cần số gam ${i.name} mang đi ngâm, là số dương.`);
      const ok = await call('fn_post_soak_batch', { outlet_id: outlet!.id, ingredient_id: i.raw_id, raw_qty: raw, soaked_qty: soakedOut(i, raw), client_id: uuid() },
        `Đã ghi ngâm ${g(raw)} g ${i.name}. Kho khô đã trừ, Sơ chế đã cộng.`);
      if (ok) setVals((v) => { const n = { ...v }; delete n[`${k}|raw`]; return n; });
      return;
    }
    const out = parseWeight(val(`${k}|out`));
    if (out == null) return setErr(`Chưa lưu: cần tổng số cân sau khi ${c.verb.toLowerCase()} ${i.name}, là số dương.`);
    const raw = c.takeAll ? c.suggestRaw : parseWeight(val(`${k}|raw`, String(c.suggestRaw)));
    if (raw == null || raw <= 0) return setErr(`Chưa lưu: cần số gam ${i.name} lấy từ Gốc, là số dương. Bấm Sửa ở dòng Lấy từ Gốc.`);
    const ok = c.part === 'pre'
      ? await call('fn_post_soak_batch', { outlet_id: outlet!.id, ingredient_id: i.raw_id, raw_qty: raw, soaked_qty: out, client_id: uuid() }, `Đã ghi luộc ${i.name}: ${g(out)} g vào Sơ chế.`)
      : await call('fn_post_cook_batch', { outlet_id: outlet!.id, ingredient_id: i.raw_id, raw_qty: raw, cooked_qty: out, client_id: uuid() }, `Đã ghi ${c.verb.toLowerCase()} ${i.name}: ${g(out)} g vào Sẵn dùng.`);
    if (ok) setVals((v) => { const n = { ...v }; delete n[`${k}|out`]; delete n[`${k}|raw`]; return n; });
  }

  async function redo(c: PrepCard, b: PrepBatch) {
    const isSoak = c.part === 'pre' && !c.item.needs_boil;
    const raw = parseWeight(val(`${b.id}|raw`, String(b.raw_qty)));
    if (raw == null) return setErr('Chưa lưu: số gam lấy ra phải là số dương.');
    const out = isSoak ? soakedOut(c.item, raw) : parseWeight(val(`${b.id}|out`, b.out_qty == null ? '' : String(b.out_qty)));
    if (out == null) return setErr('Chưa lưu: số cân sau phải là số dương.');
    const ok = await call('fn_prep_redo', { kind: c.part === 'pre' ? 'soak' : 'cook', batch_id: b.id, raw_qty: raw, out_qty: out, client_id: uuid() },
      `Đã sửa ${c.verb.toLowerCase()} ${c.item.name}. Mẻ cũ đã hoàn tác, kho theo số mới.`);
    if (ok) setEditing(null);
  }

  const counts = ([1, 2, 3] as Step[]).map((s) => stepCount(cards, s));
  const review = reviewRows(plan.items);
  const direct = directRows(plan.direct);
  const short = [...review, ...direct].filter((r) => r.short);
  const cups = cupRows(plan);
  const byOutlet = cupsByOutlet(cups);
  const cupPlan = cups.reduce((t, r) => t + r.plan, 0);
  const cupCan = cups.reduce((t, r) => t + r.can, 0);
  const unfinished = cards.filter((c) => c.state === 'todo' || c.state === 'wait');

  async function closePrep() {
    if (short.length || unfinished.length) {
      const yes = await confirmDialog({
        title: 'Chốt lần chế biến khi còn thiếu?', tone: 'warn', ok: 'Chốt', cancel: 'Làm tiếp',
        text: <>{short.length > 0 && <>Thiếu so với kế hoạch: {short.map((r) => `${r.name} ${g(-r.diff)} g`).join(', ')}. </>}
          {unfinished.length > 0 && <>Còn {unfinished.length} việc chưa xong: {unfinished.map((c) => c.item.name).join(', ')}. </>}Phiếu giao lấy theo số đang có.</>
      });
      if (!yes) return;
    }
    if (await call('fn_prep_close', { plan_id: plan!.id }, 'Đã chốt lần chế biến. Sang Chia hàng để lập phiếu giao.')) nav('/bep/chia-hang');
  }
  async function reopen() {
    const yes = await confirmDialog({ title: 'Sửa lần chế biến này?', text: 'Mở lại để sửa các bước. Sửa xong thì rà soát và chốt lại.', ok: 'Mở lại', cancel: 'Thôi' });
    if (yes) await call('fn_prep_reopen', { plan_id: plan!.id }, 'Đã mở lại. Sửa xong thì chốt lại ở bước Rà soát.');
  }

  const badge = (c: PrepCard) => {
    if (c.state === 'done') return <span className="badge ok">{doneWord(c.verb)} {timeHM(c.batches[c.batches.length - 1].at)}</span>;
    if (c.state === 'wait') return <span className="badge warn">Chờ bước {c.fromPre && c.item.needs_boil ? 2 : 1}</span>;
    return <span className="badge muted">Chưa {c.verb.toLowerCase()}</span>;
  };
  const title = (c: PrepCard) => (c.step === 3 || c.verb === 'Luộc' ? `${c.item.name} · ${c.verb.toLowerCase()}` : c.item.name);

  function batchLine(c: PrepCard, b: PrepBatch) {
    const isSoak = c.part === 'pre' && !c.item.needs_boil;
    if (editing === b.id)
      return (
        <div key={b.id} style={{ display: 'grid', gap: 6, marginTop: 6 }}>
          <div className="row" style={{ gap: 8 }}>
            <label className="xs muted" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>{isSoak ? 'Mang đi ngâm (g)' : c.takeAll ? 'Lấy từ Sơ chế (g)' : 'Lấy từ Gốc (g)'}
              <input className="input sm" inputMode="decimal" value={val(`${b.id}|raw`, String(b.raw_qty))} onChange={(e) => setVal(`${b.id}|raw`, e.target.value)} /></label>
            {!isSoak && <label className="xs muted" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>Cân sau (g)
              <input className="input sm" inputMode="decimal" value={val(`${b.id}|out`, b.out_qty == null ? '' : String(b.out_qty))} onChange={(e) => setVal(`${b.id}|out`, e.target.value)} /></label>}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn secondary sm" style={{ flex: 1 }} onClick={() => setEditing(null)}>Thôi</button>
            <button type="button" className="btn sm" style={{ flex: 1 }} disabled={busy} onClick={() => redo(c, b)}>Lưu sửa</button>
          </div>
        </div>
      );
    const ratio = b.out_qty != null && b.raw_qty ? Math.round((b.out_qty / b.raw_qty) * 100) / 100 : null;
    const std = c.part === 'pre' ? c.item.soak_ratio : c.item.cook_ratio;
    return (
      <div key={b.id} className="row between small" style={{ gap: 8, padding: '3px 0' }}>
        <span>
          {isSoak ? <>Mang đi ngâm <strong className="num">{g(b.raw_qty)} g</strong></> : <>Cân sau <strong className="num">{g(b.out_qty || 0)} g</strong> · từ {g(b.raw_qty)} g {c.takeAll || c.part === 'ready' && b.from_pre ? 'sơ chế' : 'gốc'}</>}
          {!isSoak && ratio != null && <span className="xs muted" style={{ display: 'block', color: ratio < std ? 'var(--warn)' : undefined }}>Tỷ lệ {r2(ratio)} · chuẩn {r2(std)}</span>}
          <span className="xs muted" style={{ display: 'block' }}>{b.by} ghi {timeHM(b.at)}</span>
        </span>
        {b.can_edit && !closed && <button type="button" className="btn quiet sm" onClick={() => { setErr(null); setEditing(b.id); }}>Sửa</button>}
      </div>
    );
  }

  function card(c: PrepCard) {
    const k = key(c);
    const i = c.item;
    const isSoak = c.part === 'pre' && !i.needs_boil;
    if (c.state === 'done')
      return (
        <section key={k} className="card" style={{ display: 'grid', gap: 2 }}>
          <div className="row between"><span className="strong">{title(c)}</span>{badge(c)}</div>
          {c.batches.map((b) => batchLine(c, b))}
        </section>
      );
    if (c.state === 'wait')
      return (
        <section key={k} className="card" style={{ display: 'grid', gap: 2, opacity: 0.62 }}>
          <div className="row between"><span className="strong">{title(c)}</span>{badge(c)}</div>
          <span className="small">{i.needs_boil ? 'Chưa có bắp luộc' : 'Chưa ngâm nên chưa có hàng sơ chế'}</span>
        </section>
      );
    const unit = i.unit === 'g' ? 'g' : i.unit;
    const rawEdit = !c.takeAll && !isSoak;
    return (
      <section key={k} className="card" style={{ display: 'grid', gap: 4 }}>
        <div className="row between"><span className="strong">{title(c)}</span>{badge(c)}</div>
        {isSoak ? (
          <span className="small">Cần ngâm <strong className="num">{g(c.suggestRaw)} g</strong> khô · Sơ chế có sẵn {g(Math.max(0, i.pre_on_hand))} g · kho khô có {g(Math.max(0, i.dry_on_hand))} g</span>
        ) : c.takeAll ? (
          <span className="small">{c.verb} hết <strong className="num">{g(c.suggestRaw)} g</strong> {i.needs_boil ? 'bắp luộc' : 'đã ngâm'}{c.part === 'ready' ? ` · kế hoạch cần ra ${g(Math.max(0, i.need_qty))} g` : ''}</span>
        ) : (
          <span className="small">Lấy từ Gốc theo kế hoạch <strong className="num">{g(Number(val(`${k}|raw`, String(c.suggestRaw))) || 0)} {unit}</strong> · kho có {g(Math.max(0, i.dry_on_hand))} {unit}{' '}
            {!closed && <button type="button" className="btn quiet sm" style={{ padding: 0, minHeight: 0 }} onClick={() => setRawOpen({ ...rawOpen, [k]: !rawOpen[k] })}>Sửa</button>}</span>
        )}
        {isSoak && c.suggestRaw > Math.max(0, i.dry_on_hand) && <span className="xs" style={{ color: 'var(--danger)' }}>Kho khô không đủ: thiếu {g(c.suggestRaw - Math.max(0, i.dry_on_hand))} g. Vẫn ghi được, Rà soát sẽ báo thiếu.</span>}
        {i.needs_boil && c.part === 'pre' && <span className="xs muted">Luộc xong ra Sơ chế (bắp luộc), sang bước 3 tách hạt.</span>}
        {rawEdit && rawOpen[k] && (
          <label className="xs muted" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>Lấy từ Gốc ({unit})
            <input className="input sm" inputMode="decimal" value={val(`${k}|raw`, String(c.suggestRaw))} onChange={(e) => setVal(`${k}|raw`, e.target.value)} /></label>
        )}
        {!closed && (
          <div className="row" style={{ gap: 8, alignItems: 'flex-end', marginTop: 2 }}>
            <label className="xs muted" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
              {isSoak ? 'Mang đi ngâm (g)' : i.needs_boil && c.part === 'pre' ? 'Cân bắp luộc (g)' : `Cân sau ${c.verb.toLowerCase()} (g)`}
              {isSoak
                ? <input className="input sm" inputMode="decimal" placeholder={String(c.suggestRaw)} value={val(`${k}|raw`)} onChange={(e) => setVal(`${k}|raw`, e.target.value)} aria-label={`Mang đi ngâm ${i.name}`} />
                : <input className="input sm" inputMode="decimal" placeholder="Tổng số cân" value={val(`${k}|out`)} onChange={(e) => setVal(`${k}|out`, e.target.value)} aria-label={`Cân sau ${c.verb} ${i.name}`} />}
            </label>
            <button type="button" className="btn sm" disabled={busy} onClick={() => confirm(c)}>{doneWord(c.verb)}</button>
          </div>
        )}
      </section>
    );
  }

  const table = (rows: ReviewRow[], label: string, showProducts = false) => (
    <div style={{ display: 'grid' }}>
      <div className="xs muted strong" style={{ display: 'grid', gridTemplateColumns: '1fr 64px 64px 64px', gap: 6, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
        <span>{label}</span><span style={{ textAlign: 'right' }}>Cần</span><span style={{ textAlign: 'right' }}>Có</span><span style={{ textAlign: 'right' }}>Chênh</span>
      </div>
      {rows.map((r) => (
        <div key={r.name} className="small num" style={{ display: 'grid', gridTemplateColumns: '1fr 64px 64px 64px', gap: 6, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
          <span><strong>{r.name}</strong>{showProducts && r.short && r.products.length > 0 && <span className="xs muted" style={{ display: 'block' }}>Món: {r.products.join(', ')}</span>}</span>
          <span style={{ textAlign: 'right' }}>{g(r.need)}</span><span style={{ textAlign: 'right' }}>{g(r.have)}</span>
          <strong style={{ textAlign: 'right', color: r.short ? 'var(--danger)' : 'var(--ok)' }}>{r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}{g(Math.abs(r.diff))}</strong>
        </div>
      ))}
    </div>
  );

  const stepCards = cards.filter((c) => c.step === step);
  const shown = stepCards.filter((c) => c.state !== 'none');
  const skipped = stepCards.filter((c) => c.state === 'none');
  const blocked = plan.transfers.length > 0;

  // Chi tiết một món (CB08): công thức × số ly, phần có của từng nguyên liệu, đủ bao nhiêu ly
  const monRow = mon ? cups.find((r) => `${r.outlet_id}:${r.product_id}` === mon) : null;
  if (monRow)
    return (
      <div className="screen">
        <Header title={monRow.product} sub={`${monRow.outlet} · kế hoạch ${monRow.plan} ly`} back={() => openMon(null)} />
        <main className="main no-nav">
          <section className="card" style={{ display: 'grid', gap: 4 }}>
            <div className="row between"><span className="strong" style={{ fontSize: 16 }}>Làm được {monRow.can} / {monRow.plan} ly</span>
              <span className={`badge ${monRow.can < monRow.plan ? 'danger' : 'ok'}`}>{monRow.can < monRow.plan ? `Thiếu ${monRow.plan - monRow.can} ly` : 'Đủ'}</span></div>
            {monRow.why.length > 0 && <span className="xs muted">Do {monRow.why.map((l) => { const r = [...review, ...direct].find((x) => x.name === l.name); return r ? `${l.name}: cả kế hoạch cần ${g(r.need)} g, bếp có ${g(r.have)} g (${Math.round((r.have / Math.max(1, r.need)) * 100)}%)` : l.name; }).join('; ')}.</span>}
          </section>
          <section className="card">
            <h3 className="small strong" style={{ margin: '0 0 4px' }}>Công thức × {monRow.plan} ly</h3>
            <div className="xs muted strong" style={{ display: 'grid', gridTemplateColumns: '1fr 58px 58px 50px', gap: 6, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
              <span>Nguyên liệu</span><span style={{ textAlign: 'right' }}>Cần</span><span style={{ textAlign: 'right' }}>Phần có</span><span style={{ textAlign: 'right' }}>Đủ ly</span>
            </div>
            {monRow.lines.map((l) => (
              <div key={l.ingredient_id} className="small num" style={{ display: 'grid', gridTemplateColumns: '1fr 58px 58px 50px', gap: 6, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <span><strong>{l.name}</strong><span className="xs muted" style={{ display: 'block' }}>{r2(l.per)} g mỗi ly</span></span>
                <span style={{ textAlign: 'right' }}>{g(l.need)}</span><span style={{ textAlign: 'right' }}>{g(l.part)}</span>
                <strong style={{ textAlign: 'right', color: l.short ? 'var(--danger)' : 'var(--ok)' }}>{l.cups}</strong>
              </div>
            ))}
            <span className="xs muted" style={{ display: 'block', paddingTop: 6 }}>Phần có = phần chia cho món này khi nguyên liệu thiếu. Đủ ly = phần có ÷ gam mỗi ly, làm tròn xuống. Nguyên liệu không nằm trong kế hoạch nấu-giao (tươi, chi nhánh tự dùng) không tính.</span>
          </section>
          {monRow.why.length > 0 && unfinished.length > 0 && (
            <section className="card" style={{ display: 'grid', gap: 4 }}>
              <h3 className="small strong" style={{ margin: 0 }}>Làm gì tiếp</h3>
              <span className="small">Còn {unfinished.length} việc chưa xong; làm xong thì số ly tự tăng.</span>
              <button type="button" className="btn secondary sm" onClick={() => go(unfinished[0].step)}>Mở bước {unfinished[0].step}</button>
            </section>
          )}
        </main>
      </div>
    );

  return (
    <div className="screen">
      {head}
      {toast.node}
      <nav aria-label="Các bước chế biến" className="row" style={{ background: 'var(--surface, #fff)', borderBottom: '1px solid var(--border)', padding: '0 6px' }}>
        {([1, 2, 3, 4] as Step[]).map((s) => {
          const on = s === step;
          const c = s < 4 ? counts[s - 1] : null;
          return (
            <button key={s} type="button" aria-current={on ? 'step' : undefined} onClick={() => go(s)}
              style={{ flex: 1, minWidth: 0, background: 'none', border: 0, borderBottom: `3px solid ${on ? 'var(--brand)' : 'transparent'}`, padding: '8px 2px 6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer', font: 'inherit' }}>
              <span style={{ width: 22, height: 22, borderRadius: 11, boxSizing: 'border-box', border: '2px solid var(--brand)', background: on ? 'var(--brand)' : '#fff', color: on ? '#fff' : 'var(--brand)', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{s}</span>
              <span className="small strong" style={{ whiteSpace: 'nowrap' }}>{STEP_LABEL[s]}</span>
              <span className="xs muted">{c ? (c.total ? `${c.done}/${c.total}` : '–') : closed ? 'Đã chốt' : ' '}</span>
            </button>
          );
        })}
      </nav>
      <main className="main no-nav with-bar">
        {closed && (
          <section className="card" style={{ display: 'grid', gap: 6 }}>
            <div className="row between"><span className="strong">Đã chốt {timeHM(plan.closed!.at)}</span><span className={`badge ${blocked ? 'info' : 'ok'}`}>{blocked ? 'Đã lập phiếu giao' : 'Chưa lập phiếu giao'}</span></div>
            <span className="xs muted">{plan.closed!.by} chốt. {blocked ? `Phiếu ${plan.transfers.map((t) => t.code).join(', ')} đã lập nên không sửa được lần chế biến. Phiếu chưa nhận thì hủy ở màn Giao hàng rồi sửa.` : 'Chưa lập phiếu giao nên vẫn sửa được cả lần chế biến.'}</span>
            {!blocked && <button type="button" className="btn secondary" disabled={busy} onClick={reopen}>Sửa lần chế biến này</button>}
          </section>
        )}
        <span className="small muted">{INTRO[step]}</span>
        {step < 4 ? (
          <>
            {shown.map(card)}
            {!shown.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Bước này không có việc nào theo kế hoạch đang chạy.</span>}
            {skipped.length > 0 && <span className="xs muted">Không cần làm (bếp có sẵn đủ): {skipped.map((c) => c.item.name).join(', ')}.</span>}
          </>
        ) : (
          <>
            <div className="seg" role="tablist" aria-label="Cách rà soát">
              <button type="button" role="tab" aria-selected={view === 'nl'} className={view === 'nl' ? 'on' : ''} onClick={() => setView('nl')}>Theo nguyên liệu</button>
              <button type="button" role="tab" aria-selected={view === 'ly'} className={view === 'ly' ? 'on' : ''} onClick={() => setView('ly')}>Theo ly</button>
            </div>
            {view === 'ly' ? (
              <>
                <section className="card" style={{ display: 'grid', gap: 4 }}>
                  <div className="row between"><span className="strong" style={{ fontSize: 16 }}>Làm được {cupCan} / {cupPlan} ly</span>
                    <span className={`badge ${cupCan < cupPlan ? 'danger' : 'ok'}`}>{cupCan < cupPlan ? `Thiếu ${cupPlan - cupCan} ly` : 'Đủ'}</span></div>
                  <span className="xs muted">So với kế hoạch nấu-giao: {byOutlet.map((o) => `${o.outlet} ${o.plan} ly`).join(', ')}. Tính từ hàng Sẵn dùng bếp đang có.</span>
                  <div style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: '#f3d6d3', marginTop: 4 }}><span style={{ width: `${cupPlan ? (cupCan / cupPlan) * 100 : 100}%`, background: 'var(--brand)' }} /></div>
                </section>
                {byOutlet.map((o) => (
                  <section key={o.outlet_id} className="card" style={{ display: 'grid' }}>
                    <div className="row between"><h3 className="small strong" style={{ margin: 0 }}>{o.outlet}</h3>
                      <strong className="small num" style={{ color: o.can < o.plan ? 'var(--danger)' : 'var(--ok)' }}>{o.can} / {o.plan} ly</strong></div>
                    {o.short.map((r) => (
                      <button key={r.product_id} type="button" className="row between small" style={{ background: 'none', border: 0, borderBottom: '1px solid var(--border)', padding: '7px 0', font: 'inherit', cursor: 'pointer', textAlign: 'left', gap: 8 }} onClick={() => openMon(`${r.outlet_id}:${r.product_id}`)}>
                        <span>{r.product}<span className="xs" style={{ display: 'block', color: 'var(--danger)' }}>Thiếu {r.why.map((l) => `${l.name} ${g(l.need - l.part)} g`).join(', ')}</span></span>
                        <strong className="num" style={{ color: 'var(--danger)', whiteSpace: 'nowrap' }}>{r.can} / {r.plan} ly ›</strong>
                      </button>
                    ))}
                    {o.ok.length > 0 && (showOk[o.outlet_id]
                      ? o.ok.map((r) => (
                        <button key={r.product_id} type="button" className="row between small" style={{ background: 'none', border: 0, borderBottom: '1px solid var(--border)', padding: '6px 0', font: 'inherit', cursor: 'pointer', textAlign: 'left' }} onClick={() => openMon(`${r.outlet_id}:${r.product_id}`)}>
                          <span>{r.product}</span><strong className="num" style={{ color: 'var(--ok)' }}>{r.can} / {r.plan} ly</strong>
                        </button>))
                      : <button type="button" className="btn quiet sm" style={{ justifySelf: 'start', paddingLeft: 0 }} onClick={() => setShowOk({ ...showOk, [o.outlet_id]: true })}>{o.short.length ? `${o.ok.length} món còn lại đủ` : `Đủ cả ${o.ok.length} món`} · Xem</button>)}
                  </section>
                ))}
                {!cups.length && <span className="small muted">Kế hoạch này chưa có số ly từng món.</span>}
                {unfinished.length > 0 && (
                  <section className="card" style={{ display: 'grid' }}>
                    <h3 className="small strong" style={{ margin: '0 0 4px' }}>Chưa làm xong</h3>
                    {unfinished.map((c) => (
                      <button key={key(c)} type="button" className="row between small" style={{ background: 'none', border: 0, borderBottom: '1px solid var(--border)', padding: '6px 0', font: 'inherit', cursor: 'pointer', textAlign: 'left' }} onClick={() => go(c.step)}>
                        <span>{c.item.name} {c.verb.toLowerCase()}</span><strong>Bước {c.step} · {c.state === 'wait' ? 'chờ sơ chế' : 'chưa làm'} ›</strong>
                      </button>
                    ))}
                    <span className="xs muted" style={{ paddingTop: 4 }}>Làm xong thì số ly làm được tự cập nhật.</span>
                  </section>
                )}
                <span className="xs muted">Cách tính: mỗi món lấy công thức × số ly kế hoạch ra số gam cần. Nguyên liệu nào thiếu thì phần thiếu chia đều theo tỷ lệ cho mọi món, mọi chi nhánh dùng nó; số ly làm được của món là số nhỏ nhất trong các nguyên liệu của món. Lúc chia hàng vẫn sửa được nếu muốn dồn cho chi nhánh khác.</span>
              </>
            ) : (
          <>
            <section className="card" style={{ display: 'grid', gap: 4 }}>
              <div className="row between"><span className="strong" style={{ fontSize: 16 }}>{short.length ? `Thiếu ${short.length} / ${review.length + direct.length} loại` : 'Đủ hàng theo kế hoạch'}</span>
                <span className={`badge ${short.length ? 'danger' : 'ok'}`}>{short.length ? 'Còn thiếu' : 'Đủ'}</span></div>
              <span className="xs muted">So với kế hoạch nấu-giao {plan.outlets.join(', ')}: {plan.cups} ly. Có = Sẵn dùng bếp đang có + phần đã lập phiếu giao.</span>
            </section>
            {short.length > 0 && <section className="card"><h3 className="small strong" style={{ margin: '0 0 4px' }}>Thiếu</h3>{table(short, 'Sẵn dùng', true)}</section>}
            {unfinished.length > 0 && (
              <section className="card" style={{ display: 'grid' }}>
                <h3 className="small strong" style={{ margin: '0 0 4px' }}>Chưa làm xong</h3>
                {unfinished.map((c) => (
                  <button key={key(c)} type="button" className="row between small" style={{ background: 'none', border: 0, borderBottom: '1px solid var(--border)', padding: '6px 0', font: 'inherit', cursor: 'pointer', textAlign: 'left' }} onClick={() => go(c.step)}>
                    <span>{c.item.name} {c.verb.toLowerCase()}</span><strong>Bước {c.step} · {c.state === 'wait' ? 'chờ sơ chế' : 'chưa làm'} ›</strong>
                  </button>
                ))}
              </section>
            )}
            <section className="card">
              <h3 className="small strong" style={{ margin: '0 0 4px' }}>Thực tế ra</h3>
              {plan.items.filter((i) => i.ready.length).map((i) => {
                const a = actualRatio(i);
                return (
                  <div key={i.raw_id} className="row between small" style={{ padding: '5px 0', borderBottom: '1px solid var(--border)' }}>
                    <span>{i.name}<span className="xs muted" style={{ display: 'block' }}>{i.ready.map((b) => `${g(b.raw_qty)} → ${g(b.out_qty || 0)} g`).join(' · ')}</span></span>
                    <strong className="num" style={{ color: a != null && a < i.cook_ratio ? 'var(--warn)' : undefined }}>{a != null ? `${r2(a)} · chuẩn ${r2(i.cook_ratio)}` : '–'}</strong>
                  </div>
                );
              })}
              {!plan.items.some((i) => i.ready.length) && <span className="small muted">Chưa có mẻ nào xong.</span>}
            </section>
            <section className="card">{table(review.filter((r) => !r.short), 'Sẵn dùng đủ')}</section>
            {direct.length > 0 && <section className="card">{table(direct.filter((r) => !r.short), 'Giao thẳng, không nấu')}</section>}
          </>
            )}
          </>
        )}
      </main>
      <div className="bar no-nav">
        {err && <span className="err">{err}</span>}
        {step < 4 ? (
          <button type="button" className="btn secondary lg block" onClick={() => go((step + 1) as Step)}>Sang bước {step + 1}: {STEP_LABEL[(step + 1) as Step]}</button>
        ) : closed ? (
          <Link to="/bep/chia-hang" className="btn lg block">Sang Chia hàng</Link>
        ) : (
          <button type="button" className="btn lg block" disabled={busy} onClick={closePrep}>Chốt, sang chia hàng</button>
        )}
      </div>
    </div>
  );
}
