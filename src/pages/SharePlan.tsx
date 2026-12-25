import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/app';
import { fetchStock, useLoad } from '../lib/data';
import { ddmm, vnToday } from '../lib/format';
import { Empty, Header, Icon, Loading, confirmDialog } from '../components/ui';
import { fetchCookBatches, planProgress, sellUntil, shareBlocks, shareDefaults, shareKey, shareQty, shareRest } from '../lib/cookBatch';
import { supabase } from '../lib/supabase';
import { unitLabel } from '../lib/transfers';

const g = (n: number) => Math.round(n).toLocaleString('vi-VN');

/**
 * Chia hàng cho chi nhánh (thiết kế BC05, BC05b): app điền sẵn số theo kế hoạch, bếp sửa thành số cân thật của từng túi.
 * Tab "Theo nguyên liệu" để cân và ghi; tab "Theo chi nhánh" là nội dung phiếu giao sắp lập. Một nút lập phiếu cho mọi chi nhánh.
 */
export default function SharePlan() {
  const { outlet } = useApp();
  const nav = useNavigate();
  const [tab, setTab] = useState<'ing' | 'outlet'>('ing');
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Vật tư gửi kèm phiếu giao (Tùng 10/12 08:56): chai, ly, nắp, tem, card… mỗi chi nhánh gõ số lượng
  const [pack, setPack] = useState<Record<string, string>>({});
  const [packFor, setPackFor] = useState<string | null>(null);
  const { data, loading } = useLoad((oid) => fetchCookBatches(oid), []);
  const { data: kstock } = useLoad((oid) => fetchStock(oid).then((r) => r.filter((x) => x.grp === 'packaging' && x.enabled)).catch(() => []), []);
  if (!outlet) return null;
  const plan = data?.plan || null;

  if (outlet.model !== 'KITCHEN' || (!loading && !plan))
    return (
      <div className="screen">
        <Header title="Chia hàng" sub={outlet.name} back="/" />
        <main className="main no-nav">
          {outlet.model !== 'KITCHEN'
            ? <Empty icon="truck" title="Chia hàng chỉ làm ở bếp chính" text={`${outlet.name} là chi nhánh. Đổi sang cơ sở bếp rồi mở lại màn này.`}><Link to="/co-so" className="btn secondary">Đổi cơ sở</Link></Empty>
            : <Empty icon="truck" title="Chưa có kế hoạch để chia hàng" text="Chia hàng đi theo kế hoạch nấu-giao đã chốt: mỗi chi nhánh cần bao nhiêu gam từng loại."><Link to="/bep/ke-hoach" className="btn">Lên kế hoạch nấu-giao</Link></Empty>}
        </main>
      </div>
    );
  if (!plan) return <div className="screen"><Header title="Chia hàng" sub={outlet.name} back="/" /><Loading /></div>;

  const blocks = shareBlocks(plan);
  const prog = planProgress(plan.rows);
  const open = plan.outlets.filter((o) => !o.transfer);
  const cookedOn = plan.rows.map((r) => r.cooked_on).filter(Boolean).sort().pop() || vnToday();
  const defs = shareDefaults(blocks);
  const qty = (oid: string, iid: string) => shareQty(vals, defs, oid, iid);
  const perOutlet = plan.outlets.map((o) => {
    const lines = o.lines.map((l) => ({ ...l, give: o.transfer ? l.qty : qty(o.id, l.ingredient_id) }));
    const cooked = lines.filter((l) => l.cooked && l.give > 0);
    return { o, lines, cooked, extras: lines.filter((l) => !l.cooked && l.give > 0), short: lines.filter((l) => l.give < l.qty), total: cooked.reduce((t, l) => t + l.give, 0) };
  });
  const restCooked = blocks.filter((b) => b.cooked).reduce((t, b) => t + Math.max(0, shareRest(b, vals, defs)), 0);
  const over = blocks.filter((b) => shareRest(b, vals, defs) < 0);
  const nCooked = blocks.filter((b) => b.cooked).length, nExtra = blocks.length - nCooked;

  const packs = kstock || [];
  const packOf = (oid: string) => packs.map((p) => ({ ...p, q: (pack[shareKey(oid, p.ingredient_id)] || '').trim() })).filter((p) => p.q !== '');
  const packBad = Object.values(pack).some((v) => v.trim() !== '' && !/^\d+$/.test(v.trim()));
  async function send() {
    if (packBad) return setErr('Chưa lập được phiếu: số vật tư là số nguyên, không âm. Sửa ở phần Vật tư gửi kèm.');
    const lines = perOutlet.filter((x) => !x.o.transfer).flatMap((x) => [
      ...x.lines.filter((l) => l.give > 0).map((l) => ({ outlet_id: x.o.id, ingredient_id: l.ingredient_id, qty: l.give })),
      ...packOf(x.o.id).filter((p) => Number(p.q) > 0).map((p) => ({ outlet_id: x.o.id, ingredient_id: p.ingredient_id, qty: Number(p.q) }))])
      // Vật tư đã có trong kế hoạch (0136) mà thêm ở bảng Vật tư gửi kèm thì cộng vào một dòng
      .reduce((acc, l) => { const f = acc.find((y) => y.outlet_id === l.outlet_id && y.ingredient_id === l.ingredient_id); if (f) f.qty += l.qty; else acc.push({ ...l }); return acc; }, [] as { outlet_id: string; ingredient_id: string; qty: number }[]);
    if (!lines.length) return setErr('Chưa lập được phiếu: chưa có túi nào có số cân. Nhập số cân cho ít nhất một túi.');
    const ok = await confirmDialog({ title: `Lập ${open.length} phiếu giao?`, ok: 'Lập phiếu giao', cancel: 'Xem lại',
      text: `${open.map((o) => o.name).join(', ')}. Kho bếp trừ ngay số đã cân; chi nhánh xác nhận nhận hàng thì hàng vào kho chi nhánh.${over.length ? ` Lưu ý: ${over.map((b) => b.name).join(', ')} đang chia nhiều hơn số bếp có, sổ kho bếp sẽ âm.` : ''}` });
    if (!ok) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc('fn_share_plan', { p: { plan_id: plan!.id, lines } });
    setBusy(false);
    if (error) return setErr(`Chưa lập được phiếu giao: ${error.message}. Kiểm tra lại rồi bấm lần nữa.`);
    nav('/giao-hang');
  }

  return (
    <div className="screen">
      <Header title="Chia hàng" sub={`Đồ nấu ${ddmm(cookedOn)} · giao sáng ${ddmm(sellUntil(cookedOn, 1))}`} back="/" />
      <main className="main no-nav with-bar">
        <div className="seg">
          <button type="button" className={tab === 'ing' ? 'on' : ''} onClick={() => setTab('ing')}>Theo nguyên liệu</button>
          <button type="button" className={tab === 'outlet' ? 'on' : ''} onClick={() => setTab('outlet')}>Theo chi nhánh</button>
        </div>
        {prog.done < prog.total && (
          <Link to="/bep/che-bien" className="alert warn small" style={{ textDecoration: 'none', color: 'inherit' }}>
            <Icon name="warn" size={18} sw={2} /><span><b>Còn {prog.total - prog.done} mẻ chưa xong.</b> Loại chưa nấu xong thì bếp chưa có hàng để chia. Mở Chế biến ›</span>
          </Link>
        )}
        {tab === 'ing' ? (
          <>
            <span className="small muted">Mỗi nguyên liệu đóng một túi cho mỗi chi nhánh. Cân từng túi rồi ghi số cân.</span>
            <section className="card tight">
              {blocks.map((b) => {
                const rest = shareRest(b, vals, defs);
                return (
                  <div key={b.ingredient_id} style={{ padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
                    <span className="strong">{b.name} · {b.cooked && b.made > 0 ? `nấu được ${g(b.made)}` : `bếp có ${g(Math.max(0, b.on_hand))}`} {unitLabel(b.unit)}</span>
                    {b.rows.map((r) => {
                      const v = qty(r.outlet_id, b.ingredient_id);
                      const tr = plan.outlets.find((o) => o.id === r.outlet_id)?.transfer;
                      return (
                        <div key={r.outlet_id} className="row between" style={{ gap: 8, minHeight: 44, marginTop: 4 }}>
                          <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}><span>{r.outlet}</span><span className="xs muted">cần {g(r.need)} {unitLabel(b.unit)}</span></span>
                          {r.locked ? <Link to={`/giao-hang/${tr!.id}`} className="xs" style={{ color: 'var(--ink-brand)' }}>Đã lập {tr!.code} ›</Link> : (
                            <>
                              {v < r.need && <span className="badge warn">thiếu {g(r.need - v)} {unitLabel(b.unit)}</span>}
                              <span className="row" style={{ gap: 4, width: 118 }}>
                                <input className="input sm num" inputMode="decimal" aria-label={`Số cân ${b.name} cho ${r.outlet}`} style={{ textAlign: 'right', ...(v < r.need ? { borderColor: 'var(--warn)' } : {}) }}
                                  value={vals[shareKey(r.outlet_id, b.ingredient_id)] ?? String(v)} onChange={(e) => { setErr(null); setVals({ ...vals, [shareKey(r.outlet_id, b.ingredient_id)]: e.target.value }); }} />
                                <span className="xs muted">{unitLabel(b.unit)}</span>
                              </span>
                            </>
                          )}
                        </div>
                      );
                    })}
                    <div className="row between small" style={{ marginTop: 4 }}><span className="muted">Còn lại ở bếp</span>
                      <strong className="num" style={rest < 0 ? { color: 'var(--danger)' } : undefined}>{rest < 0 ? `chia vượt ${g(-rest)}` : g(rest)} {unitLabel(b.unit)}</strong></div>
                  </div>
                );
              })}
              {!blocks.length && <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Chi nhánh còn đủ hàng cho số ly của kế hoạch, không có gì để giao.</span>}
            </section>
          </>
        ) : (
          <>
            {perOutlet.map(({ o, lines, cooked, extras, short, total }) => (
              <section key={o.id} className="card">
                <div className="row between" style={{ marginBottom: 4 }}>
                  <span className="strong">{o.name} {o.transfer ? <span className="badge info">Đã lập {o.transfer.code}</span> : short.length ? <span className="badge warn">thiếu {short.length} loại</span> : <span className="badge ok">đủ</span>}</span>
                  {o.transfer ? <Link to={`/giao-hang/${o.transfer.id}`} className="small" style={{ color: 'var(--ink-brand)' }}>Xem phiếu ›</Link>
                    : <button type="button" className="btn quiet" style={{ padding: 0, minHeight: 0 }} onClick={() => setTab('ing')}>Sửa ›</button>}
                </div>
                {lines.filter((l) => l.cooked).map((l) => (
                  <div key={l.ingredient_id} className="row between small" style={{ padding: '3px 0' }}><span>{l.name}</span>
                    <span className="num" style={l.give < l.qty ? { color: 'var(--warn)', fontWeight: 600 } : undefined}>{g(l.give)} {unitLabel(l.unit)}{l.give < l.qty ? ` · thiếu ${g(l.qty - l.give)} ${unitLabel(l.unit)}` : ''}</span></div>
                ))}
                <div className="row between small strong" style={{ padding: '6px 0 3px', borderTop: '1px solid var(--border)', marginTop: 4 }}><span>Đồ đã nấu · {cooked.length} túi</span><span className="num">{g(total)} g</span></div>
                <div className="row between small" style={{ padding: '3px 0' }}><span>Không nấu (bột, hàng dùng ngay, vật tư theo kế hoạch)</span><span>{extras.length} dòng{extras.length ? `: ${extras.map((l) => `${l.name} ${g(l.give)} ${unitLabel(l.unit)}`).join(', ')}` : ''}</span></div>
                {(() => { const ps = o.transfer ? [] : packOf(o.id); return (
                  <div className="row between small" style={{ padding: '3px 0', gap: 8 }}>
                    <span>Vật tư</span>
                    <span style={{ textAlign: 'right' }}>{o.transfer ? 'xem trong phiếu' : ps.length ? ps.map((p) => `${p.name} ${p.q}`).join(', ') : 'chưa gửi kèm'}
                      {!o.transfer && packs.length > 0 && <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', paddingLeft: 8 }} onClick={() => setPackFor(o.id)}>{ps.length ? 'Sửa' : '+ Thêm'}</button>}</span>
                  </div>); })()}
                <span className="xs muted">{o.cups} ly theo kế hoạch</span>
              </section>
            ))}
            <section className="card"><span className="strong">Còn lại ở bếp</span>
              <div className="row between small" style={{ padding: '3px 0' }}><span>Đồ đã nấu</span><span className="num">{g(restCooked)} g</span></div>
            </section>
          </>
        )}
        <span className="xs muted">Vật tư (chai, ly, nắp, tem, card…) gửi kèm ở tab Theo chi nhánh, nằm chung phiếu giao. Syrup đã nấu chưa nằm trong kế hoạch: cần gửi thì lập thêm phiếu ở màn Giao hàng.</span>
      </main>
      {packFor && (() => { const o = plan.outlets.find((x) => x.id === packFor)!; return (
        <>
          <div className="sheet-back" onClick={() => setPackFor(null)} />
          <div className="sheet" role="dialog" aria-label={`Vật tư gửi kèm ${o.name}`}>
            <strong style={{ fontSize: 17 }}>Vật tư gửi kèm · {o.name}</strong>
            <span className="small muted">Gõ số lượng cần gửi. Để trống là không gửi. Kho bếp trừ khi lập phiếu.</span>
            <div style={{ display: 'grid', gap: 2, maxHeight: '50dvh', overflowY: 'auto' }}>
              {packs.map((p) => {
                const k = shareKey(o.id, p.ingredient_id);
                return (
                  <div key={p.ingredient_id} className="row between" style={{ gap: 8, minHeight: 44, borderBottom: '1px solid var(--border)' }}>
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}><span className="small">{p.name}</span><span className="xs muted">bếp còn {g(p.qty_on_hand)}</span></span>
                    <input className="input sm num" inputMode="numeric" aria-label={`Số ${p.name} gửi ${o.name}`} placeholder="0" style={{ width: 90, textAlign: 'right' }}
                      value={pack[k] || ''} onChange={(e) => { setErr(null); setPack({ ...pack, [k]: e.target.value.replace(/[^0-9]/g, '') }); }} />
                  </div>
                );
              })}
            </div>
            <button type="button" className="btn lg block" onClick={() => setPackFor(null)}>Xong</button>
          </div>
        </>); })()}
      <div className="bar no-nav">
        {err && <span className="err">{err}</span>}
        <div className="bar-row">
          <div className="bar-total"><span className="strong small">{open.length} phiếu giao{tab === 'ing' ? ` · ${nCooked} loại đã nấu${nExtra ? `, ${nExtra} loại bột` : ''}` : ''}</span></div>
          {open.length ? <button className="btn lg" disabled={busy} onClick={send}>Lập phiếu giao</button> : <Link to="/giao-hang" className="btn lg" style={{ textDecoration: 'none' }}>Xem phiếu giao</Link>}
        </div>
      </div>
    </div>
  );
}
