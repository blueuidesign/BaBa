import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { supabase, errorText } from '../lib/supabase';
import { fetchStock, useLoad, type StockRow } from '../lib/data';
import { unitLabel, uuid, vnToday } from '../lib/format';
import { Header, Loading, confirmDialog } from '../components/ui';
import { BOTTLE_CODE, BOTTLE_PARTS, bottleTotal, countDiffs, COUNT_REASONS, type BottleParts, type CountReason } from '../lib/stockCount';

type Tab = 'packaging' | 'additive' | 'raw' | 'frozen' | 'all';
const g = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
const draftKey = (oid: string) => `baba.count.draft.${oid}`;

/**
 * Kiểm kho (thiết kế BK21 đếm, BK22 xem lệch và lưu). Vật tư không đếm hằng ngày (biên bản 08/12 mục 9) nên cuối tháng đếm một lần.
 * Chi nhánh có tab Vật tư, Bột và syrup; bếp có thêm Hạt gốc và Cấp đông. Lưu thì sổ kho chỉnh về số đếm bằng một dòng điều chỉnh, sổ cũ không bị sửa.
 */
export default function StockCount() {
  const { outlet, bump } = useApp();
  const nav = useNavigate();
  const kitchen = outlet?.model === 'KITCHEN';
  const [tab, setTab] = useState<Tab>('packaging');
  const [vals, setVals] = useState<Record<string, string>>({});
  const [bottle, setBottle] = useState<BottleParts>({}); // đối chiếu chai: ba phần cộng lại thành số đếm của chai
  const [step, setStep] = useState<1 | 2>(1);
  const [reason, setReason] = useState<CountReason | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [clientId] = useState(() => uuid());
  const { data } = useLoad(async (oid) => {
    const [stock, links, costs] = await Promise.all([
      fetchStock(oid),
      supabase.from('ingredients').select('id,cooked_of,frozen_of'),
      // Giá chuẩn chỉ chủ cơ sở đọc được; nhân viên thì cột Tiền để trống
      supabase.from('ingredient_std_costs').select('ingredient_id,cost_per_unit,valid_from').lte('valid_from', vnToday()).order('valid_from', { ascending: false })
    ]);
    const kind: Record<string, 'cooked' | 'frozen'> = {};
    for (const r of (links.data || []) as { id: string; cooked_of: string | null; frozen_of: string | null }[]) { if (r.frozen_of) kind[r.id] = 'frozen'; else if (r.cooked_of) kind[r.id] = 'cooked'; }
    const cost: Record<string, number> = {};
    for (const c of (costs.data || []) as { ingredient_id: string; cost_per_unit: number }[]) if (cost[c.ingredient_id] == null) cost[c.ingredient_id] = Number(c.cost_per_unit);
    return { stock: stock.filter((s) => s.enabled && kind[s.ingredient_id] !== 'cooked'), kind, cost };
  }, []);
  useEffect(() => { if (!outlet) return; try { const d = localStorage.getItem(draftKey(outlet.id)); if (d) setVals(JSON.parse(d)); const b = localStorage.getItem(draftKey(outlet.id) + '.chai'); if (b) setBottle(JSON.parse(b)); } catch { /* không có nháp */ } }, [outlet]);
  if (!outlet) return null;

  const tabOf = (s: StockRow): Tab => (data?.kind[s.ingredient_id] === 'frozen' ? 'frozen' : s.grp === 'packaging' ? 'packaging' : s.grp === 'main' ? 'raw' : 'additive');
  const tabs: [Tab, string][] = kitchen ? [['packaging', 'Vật tư'], ['additive', 'Bột, syrup'], ['raw', 'Hạt khô'], ['frozen', 'Cấp đông'], ['all', 'Tất cả']]
    : [['packaging', 'Vật tư'], ['additive', 'Bột, syrup'], ['all', 'Tất cả']];
  // Đồ đã nấu không đếm ở đây (chi nhánh cân lúc ghi cuối ngày); chi nhánh không có tab Cấp đông
  const all = (data?.stock || []).filter((s) => kitchen || tabOf(s) !== 'frozen');
  const rows = all.filter((s) => tab === 'all' || tabOf(s) === tab);
  const diffs = countDiffs(all, vals, data?.cost || {});
  const counted = diffs.length;
  const off = diffs.filter((d) => d.diff !== 0);
  const total = off.reduce((t, d) => t + (d.money ?? 0), 0);
  const hasMoney = off.some((d) => d.money != null);
  const setPart = (id: string, k: keyof BottleParts, v: string) => {
    const nb = { ...bottle, [k]: v.replace(/[^0-9]/g, '') };
    setBottle(nb);
    const t = bottleTotal(nb);
    if (t !== null) setVal(id, t);
  };
  const setVal = (id: string, v: string) => { setErr(null); setVals((m) => { const n = { ...m, [id]: v }; if (v === '') delete n[id]; return n; }); };

  function saveDraft() {
    try { localStorage.setItem(draftKey(outlet!.id), JSON.stringify(vals)); localStorage.setItem(draftKey(outlet!.id) + '.chai', JSON.stringify(bottle)); setErr(null); } catch { setErr('Máy này không lưu nháp được. Đếm xong thì lưu luôn.'); return; }
    nav('/kho');
  }
  async function save() {
    if (off.length && !reason) return setErr('Chưa lưu: chọn lý do cho phần lệch.');
    if (!(await confirmDialog({ title: `Lưu kiểm kho ${counted} mặt hàng?`, text: off.length ? `Sổ kho chỉnh về đúng số đếm ở ${off.length} dòng lệch. Sổ cũ không bị sửa, app thêm một dòng điều chỉnh.` : 'Mọi dòng khớp sổ, app chỉ ghi lại lần kiểm.', ok: 'Lưu kiểm kho', cancel: 'Xem lại' }))) return;
    setBusy(true); setErr(null);
    const r = COUNT_REASONS.find((x) => x.id === reason);
    const { error } = await supabase.rpc('fn_post_count', {
      p: { outlet_id: outlet!.id, client_id: clientId, reason: r ? r.label : 'Khớp sổ', note: note.trim() || null,
        lines: diffs.map((d) => ({ ingredient_id: d.ingredient_id, qty_actual: d.counted, reason: d.diff !== 0 && r ? r.line : null })) }
    });
    setBusy(false);
    if (error) return setErr(`Chưa lưu được: ${errorText(error)}. Kiểm tra mạng rồi bấm lại.`);
    try { localStorage.removeItem(draftKey(outlet!.id)); localStorage.removeItem(draftKey(outlet!.id) + '.chai'); } catch { /* bỏ qua */ }
    bump();
    nav('/kho', { replace: true });
  }

  const sub = `${outlet.name} · ${kitchen ? 'kiểm kê' : 'cuối tháng'} ${vnToday().slice(5, 7)}/${vnToday().slice(0, 4)}`;
  if (step === 2)
    return (
      <div className="screen">
        <Header title="Kiểm kho" sub={`${sub} · kết quả`} back={() => setStep(1)} />
        <main className="main no-nav with-bar">
          <section className="card">
            <div className="strong" style={{ marginBottom: 6 }}>Lệch khi kiểm kho</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, whiteSpace: 'nowrap' }}>
              <thead><tr className="muted"><th style={{ textAlign: 'left', fontWeight: 600 }}>Mặt hàng</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Lẽ ra</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Đếm</th><th style={{ textAlign: 'right', fontWeight: 600 }}>Lệch</th>{hasMoney && <th style={{ textAlign: 'right', fontWeight: 600 }}>Tiền</th>}</tr></thead>
              <tbody>{diffs.map((d) => { const c = d.diff ? { color: 'var(--danger)' } : undefined; return (
                <tr key={d.ingredient_id} style={{ borderTop: '1px solid var(--border)' }}>
                  <td style={{ padding: '6px 6px 6px 0', whiteSpace: 'normal' }}>{d.name}</td><td className="num" style={{ textAlign: 'right' }}>{g(d.book)}</td><td className="num" style={{ textAlign: 'right', paddingLeft: 6 }}>{g(d.counted)}</td>
                  <td className="num" style={{ textAlign: 'right', paddingLeft: 6, ...c }}>{d.diff ? `${d.diff > 0 ? '+' : '−'}${g(Math.abs(d.diff))}` : '0'}</td>
                  {hasMoney && <td className="num" style={{ textAlign: 'right', paddingLeft: 6, ...c }}>{d.diff && d.money != null ? `${d.money > 0 ? '+' : '−'}${g(Math.abs(d.money))}` : ''}</td>}
                </tr>); })}</tbody>
            </table>
            {hasMoney && <div className="row between small strong" style={{ borderTop: '1.5px solid var(--border)', marginTop: 6, paddingTop: 6 }}><span>Cộng</span><span className="num" style={{ color: total < 0 ? 'var(--danger)' : undefined }}>{total > 0 ? '+ ' : total < 0 ? '− ' : ''}{g(Math.abs(total))} đ</span></div>}
          </section>
          {off.length > 0 && (
            <section className="card" style={{ display: 'grid', gap: 8 }}>
              <span className="strong">Lý do <span className="small muted" style={{ fontWeight: 400 }}>bắt buộc cho dòng lệch</span></span>
              <div className="chips wrap">{COUNT_REASONS.map((r) => <button key={r.id} type="button" className={`chip ${reason === r.id ? 'on' : ''}`} onClick={() => { setReason(r.id); setErr(null); }}>{r.label}</button>)}</div>
              <input className="input sm" placeholder="Ghi thêm (không bắt buộc)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
            </section>
          )}
          <span className="small muted">Lưu xong, app chỉnh sổ kho về đúng số đếm và ghi phần lệch vào Hao hụt chênh lệch của {outlet.name}. Sổ cũ không bị sửa, app thêm một dòng điều chỉnh.</span>
        </main>
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn secondary lg" style={{ flex: 1 }} onClick={() => setStep(1)}>Đếm lại</button>
            <button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu kiểm kho'}</button>
          </div>
        </div>
      </div>
    );

  return (
    <div className="screen">
      <Header title="Kiểm kho" sub={sub} back="/kho" />
      <main className="main no-nav with-bar">
        <div className="seg">{tabs.map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <span className="small muted">Đếm từng loại rồi gõ số. Dòng nào chưa đếm thì để trống. "Lẽ ra còn" là số trên sổ: đã nhận trừ đã dùng theo số bán.</span>
        {!data ? <Loading /> : (
          <section className="card tight">
            {rows.map((s) => {
              const v = vals[s.ingredient_id] ?? '';
              const n = v === '' ? null : Number(v.replace(',', '.'));
              const off2 = n != null && Number.isFinite(n) && Math.abs(n - s.qty_on_hand) > 0.0001;
              if (s.code === BOTTLE_CODE) return (
                <div key={s.ingredient_id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                  <div className="row between"><span>{s.name}</span><span className="xs muted">Lẽ ra còn {g(s.qty_on_hand)}{off2 ? <b style={{ color: 'var(--warn)' }}> · lệch {n! - s.qty_on_hand > 0 ? '+' : '−'}{g(Math.abs(n! - s.qty_on_hand))}</b> : null}</span></div>
                  <span className="xs muted" style={{ display: 'block', marginTop: 2 }}>Đối chiếu chai: đếm cả chai rỗng, chai còn sữa nguyên và chai đựng sữa dư, vì sổ chỉ trừ chai khi bán hoặc hủy.</span>
                  {BOTTLE_PARTS.map((p) => (
                    <div key={p.key} className="row" style={{ gap: 8, marginTop: 6 }}>
                      <span className="grow small">{p.label}</span>
                      <input className="input sm num" inputMode="numeric" placeholder="Số đếm" aria-label={`${p.label}`} style={{ width: 100, textAlign: 'right' }} value={bottle[p.key] ?? ''} onChange={(e) => setPart(s.ingredient_id, p.key, e.target.value)} />
                      <span className="xs muted" style={{ width: 24 }}>{unitLabel(s.unit)}</span>
                    </div>
                  ))}
                  <div className="row between small" style={{ marginTop: 6 }}><span className="strong">Cộng</span><span className="strong num">{v === '' ? 'chưa đếm' : `${g(n!)} ${unitLabel(s.unit)}`}</span></div>
                </div>
              );
              return (
                <div key={s.ingredient_id} className="row" style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span>{s.name}</span>
                    <span className="xs muted">Lẽ ra còn {g(s.qty_on_hand)}{s.unit === 'cai' ? '' : ` ${unitLabel(s.unit)}`}{off2 ? <b style={{ color: 'var(--warn)' }}> · lệch {n! - s.qty_on_hand > 0 ? '+' : '−'}{g(Math.abs(n! - s.qty_on_hand))}</b> : null}</span>
                  </span>
                  <input className="input sm num" inputMode="decimal" placeholder="Số đếm" aria-label={`Số đếm ${s.name}`} style={{ width: 100, textAlign: 'right' }} value={v} onChange={(e) => setVal(s.ingredient_id, e.target.value)} />
                  <span className="xs muted" style={{ width: 24 }}>{unitLabel(s.unit)}</span>
                </div>
              );
            })}
            {!rows.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Không có mặt hàng nào ở nhóm này.</span>}
          </section>
        )}
      </main>
      <div className="bar no-nav">
        {err && <span className="err">{err}</span>}
        <div className="bar-row">
          <div className="bar-total"><span className="strong small">Đã đếm {counted} / {all.length}</span><span className="label">{off.length ? `${off.length} loại lệch` : 'chưa có dòng lệch'}</span></div>
          <button type="button" className="btn secondary" style={{ minHeight: 48 }} disabled={!counted} onClick={saveDraft}>Lưu nháp</button>
          <button type="button" className="btn lg" disabled={!counted} onClick={() => setStep(2)}>Xem lệch</button>
        </div>
      </div>
    </div>
  );
}
