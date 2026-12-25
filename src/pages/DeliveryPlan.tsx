import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/app';
import { useLoad } from '../lib/data';
import { ddmm, timeHM, uuid, vnToday, vnDay } from '../lib/format';
import { Empty, Header, Icon, Loading, Stepper } from '../components/ui';
import { applyDefault, cookTable, cupsOf, fetchDeliveryPlan, fetchPlanCups, lockDeliveryPlan, type FreshSkip, outletCups, outletExtras, productHint, syrupMl, syrupMode, syrupRaw, syrupSuggest, type PackChoice, type PlanCups, type SyrupChoice } from '../lib/deliveryPlan';
import { qtyLabel } from '../lib/transfers';
import { sellUntil } from '../lib/cookBatch';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');

/**
 * Kế hoạch nấu-giao của bếp, hai bước theo thiết kế:
 *  BC02 (1/2): số ly từng món cho từng chi nhánh, mỗi chi nhánh một tab;
 *  BC03 (2/2): cần giao và cần nấu, hạt gốc cần lấy, bột chuyển kho không nấu; nút "Chốt, bắt đầu nấu".
 */
export default function DeliveryPlan() {
  const { outlet } = useApp();
  const nav = useNavigate();
  const [cups, setCups] = useState<PlanCups>({});
  const [tab, setTab] = useState<string>('');
  const [step, setStep] = useState<1 | 2 | 3>(1); // 3: màn giải thích cách tính (Tùng 09/12 16:11)
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [clientId] = useState(() => uuid());
  const [syrup, setSyrup] = useState<SyrupChoice>({});
  // Nguyên liệu tươi (0132): mặc định bếp giao; bỏ chọn thì chi nhánh tự dùng hàng có sẵn
  const [skip, setSkip] = useState<FreshSkip>({});
  // Mặc định từng chi nhánh (Tùng 10/12 09:38, KH01): số ngày × số chai mỗi món mỗi ngày; áp dụng xong vẫn sửa từng món
  const [defs, setDefs] = useState<Record<string, { days: string; per: string; applied?: number }>>({});
  // Vật tư gửi kèm (KH02): bếp gõ tay từng chi nhánh
  const [pack, setPack] = useState<PackChoice>({});
  const [packTab, setPackTab] = useState('');
  const [packMore, setPackMore] = useState(false);
  // Sửa kế hoạch đã chốt (0132): ?sua=<id> nạp lại số ly của kế hoạch đó; chốt thì thay kế hoạch cũ, mẻ nấu và phiếu giao đi theo
  const [sp] = useSearchParams();
  const editOf = sp.get('sua');
  const [editLoaded, setEditLoaded] = useState(false);
  const { data: plan, loading, error } = useLoad((oid) => fetchDeliveryPlan(oid), []);
  useEffect(() => {
    if (!editOf || !plan || editLoaded) return;
    fetchPlanCups(editOf, plan).then((c) => { setCups(c); setEditLoaded(true); }).catch((e) => setErr(`Chưa nạp được kế hoạch cần sửa: ${(e as Error).message}`));
  }, [editOf, plan, editLoaded]);
  if (!outlet) return null;

  if (outlet.model !== 'KITCHEN')
    return (
      <div className="screen">
        <Header title="Kế hoạch nấu-giao" sub={outlet.name} back="/" />
        <main className="main no-nav">
          <Empty icon="truck" title="Kế hoạch nấu-giao chỉ lập ở bếp chính" text={`${outlet.name} là chi nhánh. Đổi sang cơ sở bếp rồi mở lại màn này.`}>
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
    try { await lockDeliveryPlan(outlet!.id, plan, cups, clientId, syrup, skip, editOf, pack); nav(editOf ? '/bep/ke-hoach/lich-su' : '/bep/che-bien'); }
    catch (e) { setErr(`Chưa chốt được kế hoạch: ${(e as Error).message}. Kiểm tra lại rồi bấm Chốt lần nữa.`); }
    finally { setBusy(false); }
  }

  if (loading && !plan) return <div className="screen"><Header title="Kế hoạch nấu-giao" sub={outlet.name} back="/" /><Loading /></div>;
  if (!plan || !cur)
    return (
      <div className="screen">
        <Header title="Kế hoạch nấu-giao" sub={outlet.name} back="/" />
        <main className="main no-nav">
          {error ? <Empty icon="warn" title="Chưa tải được kế hoạch" text="Kiểm tra mạng rồi mở lại màn này." />
            : <Empty icon="truck" title="Chưa có chi nhánh nào dùng bếp" text="Kế hoạch nấu-giao tính cho các chi nhánh bán đồ bếp nấu. Hiện chưa chi nhánh nào được bật." />}
        </main>
      </div>
    );

  // ===== Cách tính: mở từ bước 2, chỉ ra từng phép tính theo công thức đang áp dụng =====
  if (step === 3) return <PlanExplain plan={plan} cups={cups} back={() => setStep(2)} />;

  // ===== Bước 2/2 · BC03 =====
  if (step === 2) {
    const table = cookTable(plan, cups);
    const short = table.filter((r) => r.short > 0);
    const allExtras = plan.extras.map((e) => ({ ...e, byOutlet: outlets.map((o) => outletExtras(plan, cups, o)[e.ingredient_id] || 0) }))
      .map((e) => ({ ...e, total: e.byOutlet.reduce((a, b) => a + b, 0) })).filter((e) => e.total > 0);
    const extras = allExtras.filter((e) => !e.fresh);
    const fresh = allExtras.filter((e) => e.fresh);
    const sum = (f: (r: (typeof table)[number]) => number) => table.reduce((t, r) => t + f(r), 0);
    const th: React.CSSProperties = { fontWeight: 600, textAlign: 'right', padding: '4px 0 4px 8px' };
    const td: React.CSSProperties = { textAlign: 'right', padding: '6px 0 6px 8px' };
    return (
      <div className="screen">
        <Header title="Cần giao và cần nấu" sub={`Kế hoạch ${sellDays[0].slice(8, 10)}–${ddmm(sellDays[sellDays.length - 1])} · ${allCups} ly`} back={() => { setErr(null); setStep(1); }} />
        <main className="main no-nav with-bar">
          {steps(2)}
          <button type="button" className="list-row card tight" style={{ border: 0, width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={() => setStep(3)}>
            <span className="grow small">Vì sao ra các số này? Xem cách tính theo công thức</span><Icon name="chev" size={18} style={{ color: 'var(--ink-muted)' }} />
          </button>
          {short.map((r) => (
            <Link key={r.ingredient_id} to="/kho/nhap" className="alert warn small" role="alert" style={{ textDecoration: 'none', color: 'inherit' }}>
              <Icon name="warn" size={18} sw={2} />
              <span><b>{r.name} thiếu {g(r.short)} g khô.</b> Cần lấy {g(r.dry)} g khô{r.needs_soak ? ' để ngâm' : ''}, kho khô còn {g(Math.max(0, r.kitchen_raw))} g. Nhập hàng ›</span>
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
            // 0136 (KH03): loại cần ngâm tính đã ngâm cần lấy, kho đã ngâm có sẵn, cần ngâm thêm; loại khác tính khô cần lấy
            <section className="card">
              <div className="row between" style={{ marginBottom: 4 }}><span className="strong">Hạt cần lấy</span><span className="xs muted">= cần nấu ÷ tỷ lệ nấu</span></div>
              {table.filter((r) => r.cook > 0).map((r) => {
                const have = Math.max(0, r.kitchen_soaked || 0);
                const pct = r.raw > 0 ? Math.min(100, Math.round((Math.min(have, r.raw) / r.raw) * 100)) : 100;
                return (
                  <div key={r.ingredient_id} style={{ padding: '6px 0', borderTop: '1px solid var(--border)' }}>
                    <div className="row between small"><span className="strong">{r.name}</span><span className="num">cần nấu {g(r.cook)} g</span></div>
                    {r.needs_soak ? (
                      <>
                        <span className="xs muted" style={{ display: 'block' }}>Đã ngâm cần lấy {g(r.raw)} g · kho đã ngâm có {g(have)} g</span>
                        <div style={{ display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', background: 'var(--border)', margin: '4px 0' }}>
                          <span style={{ width: `${pct}%`, background: 'var(--brand)' }} /><span style={{ width: `${100 - pct}%`, background: '#f1c27d' }} />
                        </div>
                        {r.soakMore > 0
                          ? <span className="xs" style={{ color: 'var(--warn)' }}><b>Cần ngâm thêm {g(r.soakMore)} g đã ngâm</b> ≈ {g(r.dry)} g khô (tỷ lệ ngâm {(r.soak_ratio || 1).toLocaleString('vi-VN')}) · kho khô có {g(Math.max(0, r.kitchen_raw))} g</span>
                          : <span className="xs" style={{ color: 'var(--ok)' }}><b>Đủ, không cần ngâm thêm</b>{have > r.raw ? ` · dư ${g(have - r.raw)} g` : ''}</span>}
                      </>
                    ) : (
                      <span className="xs muted" style={{ display: 'block', ...(r.short > 0 ? { color: 'var(--warn)' } : {}) }}>Không ngâm · khô cần lấy {g(r.raw)} g · kho khô có {g(Math.max(0, r.kitchen_raw))} g</span>
                    )}
                  </div>
                );
              })}
              <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>Loại cần ngâm: đã ngâm cần lấy = cần nấu ÷ tỷ lệ nấu; trừ đã ngâm kho có ra cần ngâm thêm; khô = cần ngâm thêm ÷ tỷ lệ ngâm. Tỷ lệ sửa ở Thiết lập.</span>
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
              <span className="xs muted" style={{ display: 'block', marginTop: 6 }}>Bột đi cùng phiếu giao như một lần chuyển kho. Nước đường và vật tư ở phần dưới.</span>
            </section>
          )}
          {fresh.length > 0 && (
            // Nguyên liệu tươi không nấu (Tùng 09/12 21:10): vẫn ra để bếp chuẩn bị; bếp chọn giao hoặc để chi nhánh tự dùng hàng có sẵn
            <section className="card" style={{ display: 'grid', gap: 6 }}>
              <div className="row between"><span className="strong">Nguyên liệu dùng ngay, không nấu</span><span className="xs muted">đã trừ phần chi nhánh còn</span></div>
              {fresh.map((e) => {
                const give = e.byOutlet.reduce((t, v, i) => t + (skip[`${outlets[i].id}:${e.ingredient_id}`] ? 0 : v), 0);
                return (
                  <div key={e.ingredient_id} style={{ display: 'grid', gap: 4, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                    <div className="row between small">
                      <span className="strong">{e.name}{give > 0 && e.kitchen_on_hand < give ? <span className="xs" style={{ color: 'var(--warn)', fontWeight: 400 }}> · kho bếp còn {qtyLabel(Math.max(0, Math.round(e.kitchen_on_hand)), e.unit)}</span> : null}</span>
                      <span className="num">bếp chuẩn bị {qtyLabel(give, e.unit)}</span>
                    </div>
                    {outlets.map((o, i) => e.byOutlet[i] > 0 && (
                      <label key={o.id} className="row between small" style={{ cursor: 'pointer' }}>
                        <span className="row" style={{ gap: 6 }}>
                          <input type="checkbox" checked={!skip[`${o.id}:${e.ingredient_id}`]} onChange={(ev) => setSkip({ ...skip, [`${o.id}:${e.ingredient_id}`]: !ev.target.checked })} />
                          {o.name}
                        </span>
                        <span className="num muted">{skip[`${o.id}:${e.ingredient_id}`] ? 'chi nhánh tự dùng hàng có sẵn' : `giao ${qtyLabel(e.byOutlet[i], e.unit)}`}</span>
                      </label>
                    ))}
                  </div>
                );
              })}
              <span className="xs muted">Bỏ chọn chi nhánh nào thì bếp không giao loại đó cho chi nhánh ấy; chi nhánh tự dùng hàng có sẵn.</span>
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
          {outlets.some((o) => (o.pack || []).length) && (() => {
            // Vật tư gửi kèm (Tùng 10/12 09:4x, KH02): bếp gõ tay; mỗi dòng ghi chi nhánh còn, bếp còn. Chốt thì vào phiếu giao ở Chia hàng
            const po = outlets.find((o) => o.id === packTab) || outlets[0];
            const items = po.pack || [];
            const entered = (id: string) => (pack[`${po.id}:${id}`] || '').trim() !== '';
            const shown = packMore ? items : items.filter((x, i) => i < 5 || entered(x.ingredient_id));
            const n = (oid: string) => Object.keys(pack).filter((k) => k.startsWith(`${oid}:`) && Number(pack[k]) > 0).length;
            return (
              <section className="card" style={{ display: 'grid', gap: 6 }}>
                <div className="row between"><span className="strong">Vật tư gửi kèm</span><span className="xs muted">bếp gõ tay, để trống là không gửi</span></div>
                {outlets.length > 1 && <div className="seg">{outlets.map((o) => <button key={o.id} type="button" className={po.id === o.id ? 'on' : ''} onClick={() => setPackTab(o.id)}>{o.name}{n(o.id) ? ` · ${n(o.id)}` : ''}</button>)}</div>}
                {shown.map((x) => (
                  <div key={x.ingredient_id} className="row between" style={{ gap: 8, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}><span className="small">{x.name}</span>
                      <span className="xs muted">{po.name} còn {g(x.on_hand)} · bếp còn {g(x.kitchen_on_hand)}</span></span>
                    <input className="input sm num" inputMode="numeric" placeholder="0" aria-label={`Số ${x.name} gửi ${po.name}`} style={{ width: 80, textAlign: 'right' }}
                      value={pack[`${po.id}:${x.ingredient_id}`] || ''} onChange={(e) => setPack({ ...pack, [`${po.id}:${x.ingredient_id}`]: e.target.value.replace(/[^0-9]/g, '') })} />
                  </div>
                ))}
                {items.length > 5 && <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: 0, textAlign: 'left' }} onClick={() => setPackMore((v) => !v)}>
                  {packMore ? 'Thu gọn ▴' : `Xem thêm ${items.length - shown.length} loại vật tư ›`}</button>}
                <span className="xs muted">Số vật tư nằm trong kế hoạch; sang Chia hàng thì điền sẵn vào phiếu giao, sửa được trước khi gửi. Kho bếp trừ lúc lập phiếu.</span>
              </section>
            );
          })()}
          {editOf && <span className="xs muted">Đang sửa một kế hoạch đã chốt. Chốt bản này thì bản cũ được thay; mẻ nấu và phiếu giao của bản cũ chuyển sang bản này.</span>}
          {!editOf && plan.active_plan && <span className="xs muted">Bếp đang có kế hoạch {plan.active_plan.by} chốt {timeHM(plan.active_plan.created_at)} ngày {ddmm(vnDay(plan.active_plan.created_at))}. Chốt bản này thì kế hoạch đó được thay.</span>}
        </main>
        <div className="bar no-nav">
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn secondary lg" style={{ flex: 1 }} onClick={() => { setErr(null); setStep(1); }}>Sửa số ly</button>
            <button className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={lock}>{editOf ? 'Lưu kế hoạch đã sửa' : 'Chốt, bắt đầu chế biến'}</button>
          </div>
        </div>
      </div>
    );
  }

  // ===== Bước 1/2 · BC02 =====
  return (
    <div className="screen">
      <Header title={editOf ? 'Sửa kế hoạch nấu-giao' : 'Kế hoạch nấu-giao'} sub={subDays} back={editOf ? '/bep/ke-hoach/lich-su' : '/'} right={<Link to="/bep/ke-hoach/lich-su" className="small strong" style={{ color: 'var(--ink-brand)', textDecoration: 'none' }}>Lịch sử</Link>} />
      <main className="main no-nav with-bar">
        {steps(1)}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {outlets.map((o) => <button key={o.id} type="button" className={`chip ${cur.id === o.id ? 'on' : ''}`} onClick={() => setTab(o.id)}>{o.name} · {o.products.length} món</button>)}
        </div>
        {(() => {
          // Mặc định của chi nhánh đang chọn (KH01, Tùng 10:06): gọn một dòng, ghi chú một dòng rất nhỏ
          const d = defs[cur.id] || { days: String(plan.days), per: String(plan.cups_per_day) };
          const set = (patch: Partial<typeof d>) => setDefs({ ...defs, [cur.id]: { ...d, ...patch } });
          const dn = Number(d.days) || 0, pn = Number(d.per) || 0;
          const inp: React.CSSProperties = { width: 40, minHeight: 30, padding: '2px 4px', textAlign: 'center' };
          return (
            <div className="card tight" style={{ padding: '6px 10px' }}>
              <div className="row small" style={{ gap: 6, alignItems: 'center' }}>
                <span className="muted">Mặc định</span>
                <input className="input sm num" inputMode="numeric" aria-label={`Số ngày ${cur.name}`} style={inp} value={d.days} onChange={(e) => set({ days: e.target.value.replace(/[^0-9]/g, '') })} />
                <span className="muted">ngày ×</span>
                <input className="input sm num" inputMode="numeric" aria-label={`Chai mỗi món mỗi ngày ${cur.name}`} style={inp} value={d.per} onChange={(e) => set({ per: e.target.value.replace(/[^0-9]/g, '') })} />
                <span className="muted">chai/món</span>
                <button type="button" className="btn secondary" style={{ marginLeft: 'auto', minHeight: 30, padding: '2px 10px' }} disabled={!dn || !pn}
                  onClick={() => { setErr(null); setCups(applyDefault(cups, cur, dn, pn)); set({ applied: dn * pn }); }}>Áp dụng</button>
              </div>
              <span className="xs muted" style={{ display: 'block', fontSize: 10.5, marginTop: 2 }}>{cur.name} · = {dn * pn} chai mỗi món; áp dụng xong vẫn sửa từng món.</span>
            </div>
          );
        })()}
        <section className="card tight">
          {cur.products.map((p) => {
            const base = defs[cur.id]?.applied;
            const edited = cups[cur.id]?.[p.product_id] != null && base != null && cups[cur.id][p.product_id] !== base;
            return (
              <div key={p.product_id} className="list-row">
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="strong">{p.name}</span>
                  <span className="xs muted" style={{ fontSize: 11 }}>{productHint(p)}{edited ? <span style={{ color: 'var(--warn)' }}> · đã sửa</span> : null}</span>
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

/** Cách tính kế hoạch (Tùng 09/12 16:11): từng con số ở bước 2 được dựng lại từ số ly đã nhập, công thức đang áp dụng và sổ kho, để bếp tự kiểm. */
function PlanExplain({ plan, cups, back }: { plan: import('../lib/deliveryPlan').DeliveryPlan; cups: PlanCups; back: () => void }) {
  const totals = cookTable(plan, cups);
  const line = (a: string, b: string, strong = false) => <div className="row between small" style={{ padding: '2px 0', fontWeight: strong ? 700 : undefined }}><span>{a}</span><span className="num">{b}</span></div>;
  return (
    <div className="screen">
      <Header title="Cách tính" sub="Số ly × công thức, trừ phần đã có" back={back} />
      <main className="main no-nav">
        <section className="card" style={{ display: 'grid', gap: 4 }}>
          <span className="strong">Các bước</span>
          <span className="small">1. Mỗi món: số ly × số gam nguyên liệu cho 1 ly theo công thức đang áp dụng.</span>
          <span className="small">2. Mỗi chi nhánh: cộng các món, trừ phần chi nhánh còn trên sổ (sổ âm coi như 0) = cần giao.</span>
          <span className="small">3. Cần nấu = tổng cần giao các chi nhánh − đồ đã nấu bếp đang có.</span>
          <span className="small">4. Hạt cần lấy = cần nấu ÷ tỷ lệ nấu. Loại cần ngâm tính bằng gam đã ngâm, trừ đã ngâm bếp có, phần thiếu ÷ tỷ lệ ngâm ra gam khô cần ngâm.</span>
        </section>
        {plan.ingredients.map((ing) => {
          const t = totals.find((x) => x.ingredient_id === ing.ingredient_id);
          const per = plan.outlets.map((o) => {
            const rows = o.products.map((p) => ({ p, it: p.items.find((x) => x.ingredient_id === ing.ingredient_id), n: cupsOf(plan, cups, o.id, p.product_id) })).filter((x) => x.it && x.n > 0);
            const need = rows.reduce((s, x) => s + x.n * x.it!.qty, 0);
            const stock = o.stock[ing.ingredient_id] || 0;
            return { o, rows, need, stock, give: Math.max(0, Math.round(need - Math.max(0, stock))) };
          }).filter((x) => x.rows.length);
          if (!per.length) return null;
          const sumGive = per.reduce((s, x) => s + x.give, 0);
          const ratio = ing.cook_ratio || 1;
          const cook = Math.max(0, Math.round(sumGive - Math.max(0, ing.kitchen_cooked)));
          return (
            <section key={ing.ingredient_id} className="card" style={{ display: 'grid', gap: 6 }}>
              <span className="strong">{ing.name} (đã nấu)</span>
              {per.map((x) => (
                <div key={x.o.id} style={{ display: 'grid', gap: 2, paddingBottom: 6, borderBottom: '1px solid var(--border)' }}>
                  <span className="small strong">{x.o.name}</span>
                  {x.rows.map((r) => line(`${r.p.name}: ${r.n} ly × ${g(r.it!.qty)} g`, `${g(r.n * r.it!.qty)} g`))}
                  {line('Cộng', `${g(x.need)} g`)}
                  {line(`Chi nhánh còn trên sổ${x.stock < 0 ? ' (âm, coi như 0)' : ''}`, `− ${g(Math.max(0, x.stock))} g`)}
                  {line('Cần giao', `${g(x.give)} g`, true)}
                </div>
              ))}
              {line('Tổng cần giao', `${g(sumGive)} g`)}
              {line(`Bếp đang có đã nấu${ing.kitchen_cooked < 0 ? ' (âm, coi như 0)' : ''}`, `− ${g(Math.max(0, ing.kitchen_cooked))} g`)}
              {line('Cần nấu', `${g(cook)} g`, true)}
              {line(`${ing.needs_soak ? 'Đã ngâm' : 'Khô'} cần lấy = ${g(cook)} ÷ ${ratio.toLocaleString('vi-VN')}`, `${g(t?.raw ?? Math.round(cook / ratio))} g`, true)}
              {ing.needs_soak && line(`Đã ngâm bếp có`, `− ${g(Math.max(0, ing.kitchen_soaked || 0))} g`)}
              {ing.needs_soak && line(`Khô cần ngâm = ${g(t?.soakMore ?? 0)} ÷ ${(ing.soak_ratio || 1).toLocaleString('vi-VN')}`, `${g(t?.dry ?? 0)} g`, true)}
            </section>
          );
        })}
        {plan.extras.length > 0 && (
          <section className="card" style={{ display: 'grid', gap: 6 }}>
            <span className="strong">Chuyển kho, không nấu (bột, nguyên liệu dùng ngay)</span>
            {plan.extras.map((e) => plan.outlets.map((o) => {
              const rows = o.products.map((p) => ({ p, it: p.extras.find((x) => x.ingredient_id === e.ingredient_id), n: cupsOf(plan, cups, o.id, p.product_id) })).filter((x) => x.it && x.n > 0);
              if (!rows.length) return null;
              const need = rows.reduce((s, x) => s + x.n * x.it!.qty, 0);
              const stock = o.stock[e.ingredient_id] || 0;
              return (
                <div key={e.ingredient_id + o.id} style={{ display: 'grid', gap: 2, paddingBottom: 6, borderBottom: '1px solid var(--border)' }}>
                  <span className="small strong">{e.name} · {o.name}</span>
                  {rows.map((r) => line(`${r.p.name}: ${r.n} ly × ${r.it!.ready_qty != null && Math.abs(r.it!.ready_qty - r.it!.qty) > 0.05 ? `(${g(r.it!.ready_qty)} ÷ ${(r.it!.ready_qty / r.it!.qty).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}) = ${g(r.it!.qty)}` : g(r.it!.qty)} ${e.unit}`, `${g(r.n * r.it!.qty)} ${e.unit}`))}
                  {line('Chi nhánh còn trên sổ', `− ${g(Math.max(0, stock))} ${e.unit}`)}
                  {line('Cần giao', `${g(Math.max(0, Math.round(need - Math.max(0, stock))))} ${e.unit}`, true)}
                </div>
              );
            }))}
          </section>
        )}
        {plan.syrup && (
          <section className="card" style={{ display: 'grid', gap: 6 }}>
            <span className="strong">Nước đường (gợi ý)</span>
            {plan.outlets.map((o) => {
              const ml = o.products.reduce((s, p) => s + cupsOf(plan, cups, o.id, p.product_id) * (p.syrup_ml || 0), 0);
              const stock = o.stock[plan.syrup!.ingredient_id] || 0;
              return (
                <div key={o.id} style={{ display: 'grid', gap: 2, paddingBottom: 6, borderBottom: '1px solid var(--border)' }}>
                  <span className="small strong">{o.name}</span>
                  {o.products.filter((p) => cupsOf(plan, cups, o.id, p.product_id) > 0).map((p) => line(`${p.name}: ${cupsOf(plan, cups, o.id, p.product_id)} ly × ${g(p.syrup_ml || 0)} ml`, `${g(cupsOf(plan, cups, o.id, p.product_id) * (p.syrup_ml || 0))} ml`))}
                  {line('Chi nhánh còn trên sổ', `− ${g(Math.max(0, stock))} ml`)}
                  {line('Gợi ý (làm tròn 10 ml)', `${g(Math.max(0, Math.round((ml - Math.max(0, stock)) / 10) * 10))} ml`, true)}
                </div>
              );
            })}
            <span className="xs muted">Giao nguyên liệu thì quy đổi theo công thức mẻ: {plan.syrup.items.map((i) => `${g(i.qty)} ${i.unit} ${i.name.toLowerCase()}`).join(' + ')} ra {g(plan.syrup.output_qty)} ml.</span>
          </section>
        )}
        <span className="xs muted">Số gam cho 1 ly lấy từ công thức đang áp dụng của từng món. Số trên sổ là số kho lúc mở kế hoạch.</span>
      </main>
    </div>
  );
}
