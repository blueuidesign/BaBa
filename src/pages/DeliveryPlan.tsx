import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnToday } from '../lib/format';
import { Empty, Header, Icon, Loading, Stepper } from '../components/ui';
import { cookTable, cupsLeft, cupsOf, defaultCups, fetchDeliveryPlan, lockDeliveryPlan, outletCups, outletExtras, syrupMl, syrupMode, syrupRaw, syrupSuggest, type PlanCups, type SyrupChoice } from '../lib/deliveryPlan';
import { qtyLabel } from '../lib/transfers';
import { sellUntil } from '../lib/cookBatch';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');

/**
 * Kế hoạch giao của bếp, hai bước theo thiết kế:
 *  BC02 (1/2): số ly từng món cho từng chi nhánh, mỗi chi nhánh một tab;
 *  BC03 (2/2): cần giao và cần nấu, hạt gốc cần lấy, bột chuyển kho không nấu; nút "Chốt, bắt đầu nấu".
 */
export default function DeliveryPlan() {
  const { outlet } = useApp();
  const nav = useNavigate();
  const [cups, setCups] = useState<PlanCups>({});
  const [tab, setTab] = useState<string>('');
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [clientId] = useState(() => uuid());
  const [syrup, setSyrup] = useState<SyrupChoice>({});
  const { data: plan, loading, error } = useLoad((oid) => fetchDeliveryPlan(oid), []);
  if (!outlet) return null;

  if (outlet.model !== 'KITCHEN')
    return (
      <div className="screen">
        <Header title="Kế hoạch giao" sub={outlet.name} back="/" />
        <main className="main no-nav">
          <Empty icon="truck" title="Kế hoạch giao chỉ lập ở bếp chính" text={`${outlet.name} là chi nhánh. Đổi sang cơ sở bếp rồi mở lại màn này.`}>
            <Link to="/co-so" className="btn secondary">Đổi cơ sở</Link>
          </Empty>
        </main>
      </div>
    );

  const outlets = plan?.outlets || [];
  const cur = outlets.find((o) => o.id === tab) || outlets[0] || null;
  const days = plan?.days || 3;
  const today = vnToday();
  // Hàng nấu hôm nay bán được từ ngày mai, đủ số ngày của kế hoạch
  const sellDays = Array.from({ length: days }, (_, i) => sellUntil(today, i + 1));
  const subDays = `Cho ${days} ngày bán: ${sellDays.map((d) => d.slice(8, 10)).join(', ')}/${sellDays[sellDays.length - 1]?.slice(5, 7)}`;
  const perOutlet = plan ? outlets.map((o) => ({ o, n: outletCups(plan, cups, o) })) : [];
  const allCups = perOutlet.reduce((t, x) => t + x.n, 0);
  const steps = (n: 1 | 2) => (
    <div className="row" style={{ gap: 6 }} aria-label={`Bước ${n} trên 2`}>
      {[1, 2].map((i) => <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= n ? 'var(--brand)' : 'var(--border)' }} />)}
    </div>
  );

  async function lock() {
    if (!plan) return;
    setBusy(true); setErr(null);
    try { await lockDeliveryPlan(outlet!.id, plan, cups, clientId, syrup); nav('/bep/me-nau'); }
    catch (e) { setErr(`Chưa chốt được kế hoạch: ${(e as Error).message}. Kiểm tra lại rồi bấm Chốt lần nữa.`); }
    finally { setBusy(false); }
  }

  if (loading && !plan) return <div className="screen"><Header title="Kế hoạch giao" sub={outlet.name} back="/" /><Loading /></div>;
  if (!plan || !cur)
    return (
      <div className="screen">
        <Header title="Kế hoạch giao" sub={outlet.name} back="/" />
        <main className="main no-nav">
          {error ? <Empty icon="warn" title="Chưa tải được kế hoạch" text="Kiểm tra mạng rồi mở lại màn này." />
            : <Empty icon="truck" title="Chưa có chi nhánh nào dùng bếp" text="Kế hoạch giao tính cho các chi nhánh bán đồ bếp nấu. Hiện chưa chi nhánh nào được bật." />}
        </main>
      </div>
    );

  // ===== Bước 2/2 · BC03 =====
  if (step === 2) {
    const table = cookTable(plan, cups);
    const short = table.filter((r) => r.short > 0);
    const extras = plan.extras.map((e) => ({ ...e, byOutlet: outlets.map((o) => outletExtras(plan, cups, o)[e.ingredient_id] || 0) }))
      .map((e) => ({ ...e, total: e.byOutlet.reduce((a, b) => a + b, 0) })).filter((e) => e.total > 0);
    const sum = (f: (r: (typeof table)[number]) => number) => table.reduce((t, r) => t + f(r), 0);
    const th: React.CSSProperties = { fontWeight: 600, textAlign: 'right', padding: '4px 0 4px 8px' };
    const td: React.CSSProperties = { textAlign: 'right', padding: '6px 0 6px 8px' };
    return (
      <div className="screen">
        <Header title="Cần giao và cần nấu" sub={`Kế hoạch ${sellDays[0].slice(8, 10)}–${ddmm(sellDays[sellDays.length - 1])} · ${allCups} ly`} back={() => { setErr(null); setStep(1); }} />
        <main className="main no-nav with-bar">
          {steps(2)}
          {short.map((r) => (
            <Link key={r.ingredient_id} to="/kho/nhap" className="alert warn small" role="alert" style={{ textDecoration: 'none', color: 'inherit' }}>
              <Icon name="warn" size={18} sw={2} />
              <span><b>{r.name} thiếu {g(r.short)} g.</b> Cần lấy {g(r.cook)} g, kho gốc còn {g(Math.max(0, r.kitchen_raw))} g. Nhập hàng ›</span>
            </Link>
          ))}
          <section className="card">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead><tr className="muted"><th style={{ ...th, textAlign: 'left', paddingLeft: 0 }}>Hạt cần nấu (g)</th>{outlets.map((o) => <th key={o.id} style={th}>{o.name}</th>)}<th style={th}>Cần nấu</th></tr></thead>
              <tbody>
                {table.map((r) => (
                  <tr key={r.ingredient_id} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={{ padding: '6px 0' }}>{r.name} {r.short > 0 && <span className="badge warn">kho thiếu</span>}</td>
                    {r.byOutlet.map((v, i) => <td key={i} className="num" style={td}>{v ? g(v) : '–'}</td>)}
                    <td className="num strong" style={td}>{g(r.cook)}</td>
                  </tr>
                ))}
                {table.length > 0 && (
                  <tr style={{ borderTop: '1.5px solid var(--border)', fontWeight: 700 }}>
                    <td style={{ padding: '6px 0' }}>Cộng {table.length} loại</td>
                    {outlets.map((o, i) => <td key={o.id} className="num" style={td}>{g(sum((r) => r.byOutlet[i]))}</td>)}
                    <td className="num" style={td}>{g(sum((r) => r.cook))}</td>
                  </tr>
                )}
              </tbody>
            </table>
            {!table.length && <span className="small muted">Chi nhánh còn đủ cho số ly đã nhập, không cần nấu thêm.</span>}
            <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>Cột chi nhánh là lượng cần giao: số ly × công thức, trừ đồ đã nấu chi nhánh còn trên sổ. Cần nấu = tổng cần giao trừ đồ đã nấu bếp đang có.</span>
          </section>
          {table.some((r) => r.cook > 0) && (
            <section className="card">
              <div className="row between" style={{ marginBottom: 4 }}><span className="strong">Hạt gốc cần lấy</span><span className="xs muted">tỷ lệ 1:1</span></div>
              {table.filter((r) => r.cook > 0).map((r) => (
                <div key={r.ingredient_id} className="row between small" style={{ padding: '3px 0' }}><span>{r.name}</span><strong className="num" style={r.short > 0 ? { color: 'var(--warn)' } : undefined}>{g(r.cook)} g</strong></div>
              ))}
              <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>Đang lấy 1 g gốc cho 1 g đã nấu. Tỷ lệ thật từng loại có ở màn Mẻ nấu sau khi bếp ghi số cân.</span>
            </section>
          )}
          {extras.length > 0 && (
            <section className="card">
              <div className="row between" style={{ marginBottom: 4 }}><span className="strong">Chuyển kho, không nấu</span><span className="xs muted">đã trừ phần chi nhánh còn</span></div>
              {extras.map((e) => (
                <div key={e.ingredient_id} className="row between small" style={{ padding: '3px 0' }}>
                  <span>{e.name}{e.kitchen_on_hand < e.total ? <span className="xs" style={{ color: 'var(--warn)' }}> · kho bếp còn {qtyLabel(Math.max(0, Math.round(e.kitchen_on_hand)), e.unit)}</span> : null}</span>
                  <strong className="num">{qtyLabel(e.total, e.unit)}</strong>
                </div>
              ))}
              <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>Bột đi cùng phiếu giao như một lần chuyển kho. Nước đường ở phần dưới; vật tư thì thêm tay ở phiếu giao.</span>
            </section>
          )}
          {plan.syrup && (() => {
            // Nước đường (0120, Tùng 09/12 15:57–16:05): mỗi chi nhánh giao syrup đã nấu hoặc nguyên liệu; app gợi ý số ml, bếp sửa được
            const sy = plan.syrup;
            const rows = outlets.map((o) => ({ o, mode: syrupMode(syrup, o.id), ml: syrupMl(plan, cups, syrup, o), sug: syrupSuggest(plan, cups, o) }));
            const cookMl = Math.max(0, rows.filter((r) => r.mode === 'syrup').reduce((t, r) => t + r.ml, 0) - Math.max(0, sy.kitchen_on_hand));
            const rawMl = rows.filter((r) => r.mode === 'raw').reduce((t, r) => t + r.ml, 0) + cookMl;
            return (
              <section className="card" style={{ display: 'grid', gap: 8 }}>
                <div className="row between"><span className="strong">Nước đường</span><span className="xs muted">gợi ý = số ly × ml syrup mỗi ly − chi nhánh còn</span></div>
                {rows.map((r) => (
                  <div key={r.o.id} style={{ display: 'grid', gap: 6, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                    <div className="row between"><span className="small strong">{r.o.name}</span><span className="xs muted">gợi ý {g(r.sug)} ml</span></div>
                    <div className="seg">
                      <button type="button" className={r.mode === 'raw' ? 'on' : ''} onClick={() => setSyrup({ ...syrup, [r.o.id]: { ...syrup[r.o.id], mode: 'raw' } })}>Giao nguyên liệu</button>
                      <button type="button" className={r.mode === 'syrup' ? 'on' : ''} onClick={() => setSyrup({ ...syrup, [r.o.id]: { ...syrup[r.o.id], mode: 'syrup' } })}>Giao syrup đã nấu</button>
                    </div>
                    <div className="row between">
                      <span className="xs muted">{r.mode === 'raw' ? syrupRaw(sy, r.ml).map((i) => `${i.name} ${qtyLabel(i.need, i.unit)}`).join(' · ') : `${g(r.ml)} ml syrup`}</span>
                      <Stepper label={`Số ml nước đường ${r.o.name}`} value={r.ml} step={50} editable onChange={(v) => setSyrup({ ...syrup, [r.o.id]: { mode: r.mode, ml: Math.max(0, v) } })} />
                    </div>
                  </div>
                ))}
                {cookMl > 0 && <span className="small">Bếp cần nấu thêm <b>{g(cookMl)} ml</b> syrup (bếp còn {g(Math.max(0, sy.kitchen_on_hand))} ml). Ghi ở Nấu nước đường.</span>}
                {rawMl > 0 && <span className="xs muted">Nguyên liệu cần lấy ở bếp: {syrupRaw(sy, rawMl).map((i) => `${i.name} ${qtyLabel(i.need, i.unit)}${i.kitchen_on_hand < i.need ? ` (kho còn ${qtyLabel(Math.max(0, Math.round(i.kitchen_on_hand)), i.unit)})` : ''}`).join(' · ')}.</span>}
              </section>
            );
          })()}
          {plan.active_plan && <span className="xs muted">Bếp đang có kế hoạch {plan.active_plan.by} chốt {timeHM(plan.active_plan.created_at)} ngày {ddmm(plan.active_plan.created_at.slice(0, 10))}. Chốt bản này thì kế hoạch đó được thay.</span>}
        </main>
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn secondary lg" style={{ flex: 1 }} onClick={() => { setErr(null); setStep(1); }}>Sửa số ly</button>
            <button className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={lock}>Chốt, bắt đầu nấu</button>
          </div>
        </div>
      </div>
    );
  }

  // ===== Bước 1/2 · BC02 =====
  return (
    <div className="screen">
      <Header title="Kế hoạch giao" sub={subDays} back="/" right={<Link to="/bep/ke-hoach/lich-su" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none' }}>Lịch sử</Link>} />
      <main className="main no-nav with-bar">
        {steps(1)}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {outlets.map((o) => <button key={o.id} type="button" className={`chip ${cur.id === o.id ? 'on' : ''}`} onClick={() => setTab(o.id)}>{o.name} · {o.products.length} món</button>)}
        </div>
        <span className="small muted">Số ly muốn chi nhánh có đủ trong {days} ngày. Mặc định {plan.cups_per_day} ly mỗi ngày × {days} ngày = {defaultCups(plan)} ly.</span>
        <section className="card tight">
          {cur.products.map((p) => {
            const left = cupsLeft(cur, p);
            const hot = p.sold_recent >= defaultCups(plan); // bán nhanh bằng hoặc hơn mức giao mặc định
            return (
              <div key={p.product_id} className="list-row">
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="strong">{p.name}</span>
                  <span className="xs muted" style={hot ? { color: 'var(--warn)', fontWeight: 600 } : undefined}>Chi nhánh còn {left ?? 0} ly · {days} ngày qua bán {p.sold_recent} ly</span>
                </span>
                <Stepper label={`Số ly ${p.name}`} value={cupsOf(plan, cups, cur.id, p.product_id)} editable
                  onChange={(v) => { setErr(null); setCups({ ...cups, [cur.id]: { ...cups[cur.id], [p.product_id]: v } }); }} />
              </div>
            );
          })}
          {!cur.products.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Chi nhánh này chưa bật món nào có nguyên liệu do bếp nấu.</span>}
        </section>
      </main>
      <div className="bar no-nav">
        {err && <span className="err">{err}</span>}
        <div className="row between small"><span className="muted">{perOutlet.map((x) => `${x.o.name} ${x.n} ly`).join(' · ')}</span><strong className="num">{allCups} ly</strong></div>
        <button className="btn lg block" onClick={() => (allCups ? setStep(2) : setErr('Kế hoạch chưa có ly nào. Nhập số ly cho ít nhất một món rồi bấm tiếp.'))}>Tính lượng cần nấu</button>
      </div>
    </div>
  );
}
