import { useEffect, useMemo, useState } from 'react';
import { Bottle, Header, Icon } from './ui';
import type { Product } from '../lib/app';
import {
  PART_LABEL, STATE_LABEL, SYRUP_DEFAULT, WEIGH_REASONS, buildWeighs, byState, checkCups, checkWeighs, cupTotal, diffLabel, estimateOf, expiryNote, fetchSoldAfter, fetchWeighBoxes, itemNet, joinReason, skipSum, atOf, vnDateOf,
  type CupCheck, type CupCount, type SoldAfter, type SyrupCfg, type WeighBox, type WeighCheck, type WeighInput, type WeighItem, type WeighLine, type WeighSchedule, type WeighState
} from '../lib/weigh';
import { fetchOrgSettings } from '../lib/settings';
import { BoxLine, MiniStep, SyrupCount, loadBox, saveBox } from './WeighParts';
import { ddmm, timeHM } from '../lib/format';
import type { CupStock } from '../lib/stockOverview';

const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN').replace('-', '−');
const vnd = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${Math.abs(n).toLocaleString('vi-VN')} đ`;
const sgn = (n: number) => `${n < 0 ? '−' : '+'}${f1(Math.abs(n))}`;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** Lý do thiếu ly (0207): nhóm lý do cân, đổi chữ cho hợp với đếm ly */
const CUP_REASONS = WEIGH_REASONS.filter((r) => r !== 'Múc tay nhiều hơn công thức');
const LINES: [string, string][] = [['xanh', 'Mầm Xanh'], ['sang', 'Mầm Sáng'], ['lanh', 'Mầm Lành'], ['tre', 'Mầm Trẻ']];

/**
 * Bước Kiểm nguyên liệu tồn và Đối chiếu trong Ghi cuối ngày (thiết kế KM01–KM06, 0194), chỉ có ở chi nhánh dùng bếp.
 * Ít nhất 2 ngày kiểm một lần; ngày không bắt buộc vẫn kiểm được và có nút Bỏ qua cả phần (onSkipAll).
 * Hai phần: cân nguyên liệu để chung (trạng thái → hộp → số hộp → tổng cân) và đếm ly chia sẵn. Ly có sổ riêng, so ly với ly (0207, R3).
 * Đối chiếu so TỔNG quy về gam gốc của mỗi nguyên liệu, không so từng trạng thái (Tùng 17/12 09:41).
 */
export default function WeighStep({ items, input, setInput, cups, setCups, cupBook, damaged, damage, leftovers, leftoverUses, products, outletId, date, editId, schedule, weighAt, setWeighAt, lines, sub, right, top, onBack, onNext, onSkipAll }: {
  items: WeighItem[]; input: Record<string, WeighInput>; setInput: (v: Record<string, WeighInput>) => void;
  cups: Record<string, CupCount>; setCups: (v: Record<string, CupCount>) => void; /** Ly đang có trên sổ: bắt buộc đếm */ cupBook: CupStock[]; /** Hàng hỏng vừa ghi ở bước trước, chưa trừ sổ (0214) */ damage: unknown[]; /** Sữa lẻ để sang mai, cách xử lý sữa lẻ hôm trước (0220) */ leftovers: unknown[]; leftoverUses: unknown[]; /** Số ly vừa ghi hủy, chưa lưu */ damaged: Record<string, number>; products: Product[];
  outletId: string; date: string; /** Đang sửa bản đã lưu (0222): chỉ tính hàng có tới lúc đong cũ */ editId?: string | null; schedule: WeighSchedule | null; /** 0196: giờ đong; null = ghi bù ngày cũ, không xét giờ */ weighAt: string | null; setWeighAt: (v: string) => void; lines: unknown[]; sub: string; right?: React.ReactNode; top?: React.ReactNode; onBack: () => void; onNext: (check: WeighCheck[], weighs: unknown[], cupCheck: CupCheck[]) => void; onSkipAll: () => void;
}) {
  const keep = editId ? { edit_id: editId, weighed_at: weighAt } : {};
  const [tab, setTab] = useState<0 | 1>(0);
  const [listKey, setListKey] = useState(0);
  const [check, setCheck] = useState<WeighCheck[] | null>(null);
  const [cupCheck, setCupCheck] = useState<CupCheck[]>([]);
  const [others, setOthers] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [boxes, setBoxes] = useState<WeighBox[]>([]);
  const [why, setWhy] = useState<Record<string, boolean>>({});
  const [sent, setSent] = useState<unknown[]>([]);
  const [after, setAfter] = useState<SoldAfter[]>([]);
  const [editAt, setEditAt] = useState<string | null>(null);
  // Số app tự tính khi bấm Bỏ qua, đã trừ chai tồn, chai hủy, hàng hỏng, sữa lẻ vừa ghi (0220). Không tải được thì dùng số trên sổ.
  const [auto, setAuto] = useState<Record<string, number>>({});
  const autoKey = JSON.stringify([lines, damage, leftovers, leftoverUses, items.map((i) => i.ingredient_id)]);
  useEffect(() => {
    if (!items.length) return;
    let on = true;
    checkWeighs({ outlet_id: outletId, business_date: date, ...keep, lines, damage, leftovers, leftover_uses: leftoverUses, weighs: items.map((i) => ({ ingredient_id: i.ingredient_id, skip: true })) })
      .then((c) => on && setAuto(Object.fromEntries(c.map((x) => [x.ingredient_id, x.net_qty])))).catch(() => undefined);
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, date, autoKey]);
  useEffect(() => { fetchWeighBoxes(outletId).then(setBoxes).catch(() => setBoxes([])); }, [outletId]);
  // 0138, 0141: quy đổi nước đường lấy ở Thiết lập (chai đầy 360 ml = 400 g nước đường, vỏ 19,9 g)
  const [cfg, setCfg] = useState<SyrupCfg>(SYRUP_DEFAULT);
  useEffect(() => { fetchOrgSettings(outletId).then((x) => setCfg({ bottle_ml: Number(x.kitchen.syrup_bottle_ml) || 360, tare_g: Number(x.kitchen.syrup_bottle_tare_g ?? 19.9), net_g: Number(x.kitchen.syrup_bottle_net_g) || 400 })).catch(() => {}); }, [outletId]);

  const due = useMemo(() => cupBook.filter((c) => c.fresh + c.frozen !== 0 || c.held), [cupBook]);
  const cupProducts = useMemo(() => products.filter((p) => p.status !== 'retired' && !p.is_custom && p.recipe.length > 0 && !due.some((d) => d.product_id === p.id)), [products, due]);
  const uncounted = due.filter((d) => !cups[d.product_id]);
  const nameOf = (id: string) => items.find((i) => i.ingredient_id === id)?.name || '';
  const isDone = (it: WeighItem) => itemNet(it, input[it.ingredient_id], cfg) != null;
  const done = items.filter(isDone).length;
  const nCups = cupTotal(cups);

  const set = (id: string, patch: Partial<WeighInput>) => { setErr(null); setInput({ ...input, [id]: { ...(input[id] || {}), ...patch } }); };
  const setCup = (id: string, patch: Partial<CupCount>) => { setErr(null); setCups({ ...cups, [id]: { ...(cups[id] || { fresh: 0, frozen: 0 }), ...patch } }); };
  /** Nút "Còn lại coi như hết": loại chưa cân, món chưa đếm ở tab đang mở tính 0. */
  const restEmpty = () => {
    if (tab === 1) { setErr(null); return setCups({ ...cups, ...Object.fromEntries(uncounted.map((d) => [d.product_id, { fresh: 0, frozen: 0 }])) }); }
    const next = { ...input };
    for (const it of items) if (!isDone(it)) next[it.ingredient_id] = { empty: true };
    setInput(next); setErr(null); setListKey(listKey + 1); // vẽ lại để đóng dòng đang mở
  };

  async function compare(at = weighAt) {
    const b = buildWeighs(items, input, cups, cfg);
    if (b.error) return setErr(b.error);
    if (uncounted.length) { setTab(1); return setErr(`Chưa đếm ly của ${uncounted.map((d) => d.name).join(', ')}. Đếm số ly còn lại, hết thì bấm Hết.`); }
    setBusy(true); setErr(null);
    try {
      const q = { outlet_id: outletId, business_date: date, ...keep, lines, weighs: b.weighs, weighed_at: at };
      const [c, cc] = await Promise.all([checkWeighs({ ...q, damage, leftovers, leftover_uses: leftoverUses }), checkCups(q, damaged)]);
      setAfter(at ? await fetchSoldAfter(outletId, date, at, (id) => products.find((p) => p.id === id)?.short_name || 'món khác').catch(() => []) : []);
      if (at && at !== weighAt) setWeighAt(at);
      setEditAt(null);
      // Dòng vượt mức chưa có lý do: chọn sẵn lý do mặc định (Tùng 16/12 21:09), đổi được
      const next = { ...input };
      for (const x of c) if (x.over && !(next[x.ingredient_id]?.reason) && x.default_reason) next[x.ingredient_id] = { ...(next[x.ingredient_id] || {}), reason: x.default_reason };
      setInput(next);
      setCupCheck(cc);
      if (cc.some((x) => x.short && x.default_reason && !cups[x.product_id]?.reason)) setCups(Object.fromEntries(Object.entries(cups).map(([id, v]) => { const x = cc.find((y) => y.product_id === id); return [id, x?.short && x.default_reason && !v.reason ? { ...v, reason: x.default_reason } : v]; })));
      setSent(b.weighs);
      setCheck(c);
    } catch (e) { setErr(`Chưa đối chiếu được: ${(e as Error).message}`); }
    finally { setBusy(false); }
  }

  /** Lý do, ghi chú chọn ở màn Đối chiếu đi kèm dòng gửi lúc lưu. */
  const why1 = joinReason;
  const withReasons = (ws: unknown[]) => ws.map((x) => { const { ingredient_id: id, product_id: pid } = x as { ingredient_id?: string; product_id?: string }; if (pid) return { ...(x as object), reason: why1(cups[pid]) }; return id && input[id] ? { ...(x as object), reason: input[id].reason, note: input[id].note } : x; });
  if (check) {
    const over = check.filter((c) => c.over && !c.estimated), ok = check.filter((c) => !c.over && !c.estimated && !c.baseline && (c.net_qty || c.expected_qty)), base = check.filter((c) => c.baseline), est = check.filter((c) => c.estimated);
    const missing = over.filter((c) => !(input[c.ingredient_id]?.reason || '').trim() || (input[c.ingredient_id]?.reason === 'Khác' && !(input[c.ingredient_id]?.note || '').trim())).length + cupCheck.filter((c) => c.short && !why1(cups[c.product_id])).length;
    const short = cupCheck.filter((c) => c.short), extra = cupCheck.filter((c) => c.extra), even = cupCheck.filter((c) => !c.short && !c.extra);
    const found = (c: CupCheck) => `Đếm được ${c.fresh + c.frozen} ly${c.left ? `, cộng ${c.left} chai tồn` : ''} · lẽ ra còn ${c.expected} ly`;
    return (
      <div className="screen fit" key="doi-chieu">
        <Header title="ĐỐI CHIẾU" sub={schedule?.last_date ? `Từ ${ddmm(schedule.last_date)}${schedule.last_at ? ` lúc ${timeHM(schedule.last_at)}` : ''} tới ${ddmm(date)}` : sub} back={() => { setCheck(null); setErr(null); }} right={right} />
        <main className="main with-bar">
          {top}
          {weighAt && (
            <section className="card" style={{ gap: 6 }}>
              <div className="row between"><span className="row strong" style={{ gap: 8 }}><Icon name="clock" size={20} />Đong lúc {timeHM(weighAt)}</span>
                {editAt == null && <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: '8px 0' }} onClick={() => setEditAt(timeHM(weighAt))}>Đổi giờ</button>}</div>
              {editAt != null && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <input className="input sm" type="time" aria-label="Giờ đong" value={editAt} onChange={(e) => { setErr(null); setEditAt(e.target.value); }} style={{ gridColumn: '1 / -1', minWidth: 0 }} />
                  <button type="button" className="btn secondary" style={{ minHeight: 40 }} onClick={() => { setErr(null); setEditAt(null); }}>Thôi</button>
                  <button type="button" className="btn" style={{ minHeight: 40 }} disabled={busy} onClick={() => { const at = atOf(vnDateOf(weighAt), editAt); if (!at) return setErr('Chọn giờ đong, ví dụ 10:20.'); compare(at); }}>{busy ? 'Đang tính…' : 'Tính lại'}</button>
                </div>
              )}
              <span className="xs muted">Chỉ so với đơn bán trước giờ này. Đơn bán sau đó app tự trừ vào số vừa đong, không phải đong lại.</span>
              {after.length > 0 && (
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 6, display: 'grid', gap: 4 }}>
                  <span className="small">Bán sau khi đong: <b>{after.reduce((a, o) => a + o.qty, 0)} phần</b></span>
                  {after.slice(0, 3).map((o, i) => <span key={i} className="xs muted">{timeHM(o.at)} · {o.names.join(', ')}</span>)}
                  {after.length > 3 && <span className="xs muted">và {after.length - 3} đơn nữa</span>}
                </div>
              )}
            </section>
          )}
          <div className="row" style={{ gap: 8 }}>
            <span className="badge ok">{ok.length} trong mức</span>
            {over.length > 0 && <span className="badge danger">{over.length} vượt mức</span>}
            {short.length > 0 && <span className="badge danger">thiếu {short.reduce((a, c) => a + c.short, 0)} ly</span>}
            {est.length > 0 && <span className="badge muted">{est.length} chưa cân</span>}
            {base.length > 0 && <span className="badge muted">{base.length} số khởi đầu</span>}
          </div>
          <span className="xs muted">Mỗi nguyên liệu: app quy mọi trạng thái về <b>gam gốc</b>, cộng lại rồi so với lẽ ra còn. Không so từng trạng thái.{over.some((c) => c.default_reason) ? ' Dòng vượt mức được chọn sẵn lý do, đổi được.' : ''}</span>
          {cupCheck.length > 0 && (
            <section className="card" style={{ gap: 0, paddingBottom: 6, ...(short.length ? { border: '1.5px solid var(--danger)' } : {}) }}>
              <span className="strong">Ly chia sẵn</span><span className="xs muted" style={{ paddingBottom: 8 }}>So số ly với số ly, không quy ra gam.</span>
              {short.map((c) => { const w = cups[c.product_id] || {}; return (
                <div key={c.product_id} style={{ borderTop: '1px solid var(--border)', padding: '8px 0', display: 'grid', gap: 6 }}>
                  <div className="row between" style={{ gap: 8 }}><span style={{ display: 'flex', flexDirection: 'column' }}><span className="strong">{c.name}</span><span className="xs muted">{found(c)}</span></span><strong className="num" style={{ color: 'var(--danger)', whiteSpace: 'nowrap', textAlign: 'right' }}>thiếu {c.short} ly{c.money ? <span className="xs" style={{ display: 'block' }}>≈ {vnd(c.money)}</span> : null}</strong></div>
                  {w.reason && !why[c.product_id] ? <div className="row between" style={{ gap: 8 }}><span className="chip on">{w.reason}</span><button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer' }} onClick={() => setWhy({ ...why, [c.product_id]: true })}>Đổi lý do</button></div> : <>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{CUP_REASONS.map((r) => <button key={r} type="button" className={`chip ${w.reason === r ? 'on' : ''}`} onClick={() => { setWhy({ ...why, [c.product_id]: true }); setCup(c.product_id, { reason: r }); }}>{r}</button>)}</div>
                    <input className="input sm" placeholder={w.reason === 'Khác' ? 'Ghi rõ lý do (bắt buộc)' : 'Ghi thêm (không bắt buộc)'} maxLength={100} value={w.note || ''} onChange={(e) => setCup(c.product_id, { note: e.target.value })} /></>}
                </div>); })}
              {extra.map((c) => <div key={c.product_id} className="row between" style={{ borderTop: '1px solid var(--border)', padding: '8px 0', gap: 8 }}><span style={{ display: 'flex', flexDirection: 'column' }}><span className="strong">{c.name}</span><span className="xs muted">{found(c)}. Phần dư coi như chi nhánh tự chia, app trừ nguyên liệu để chung.</span></span><strong className="num" style={{ whiteSpace: 'nowrap' }}>dư {c.extra} ly</strong></div>)}
              {even.map((c) => <div key={c.product_id} className="row between" style={{ borderTop: '1px solid var(--border)', padding: '8px 0', gap: 8 }}><span style={{ display: 'flex', flexDirection: 'column' }}><span className="strong">{c.name}</span><span className="xs muted">{found(c)}</span></span><strong style={{ color: 'var(--ok)' }}>khớp</strong></div>)}
            </section>
          )}
          {over.map((c) => {
            const w = input[c.ingredient_id] || {};
            const u = c.unit === 'ml' ? 'ml' : 'g';
            const it = items.find((i) => i.ingredient_id === c.ingredient_id);
            const multi = (it?.states || []).length > 1 || c.parts.some((p) => p.state.startsWith('ly_'));
            return (
              <section key={c.ingredient_id} className="card" style={{ border: '1.5px solid var(--danger)', display: 'grid', gap: 4 }}>
                <div className="row between"><span className="strong">{c.name}</span><span className="badge danger">{c.diff_qty < 0 ? 'Thiếu' : 'Thừa'}, vượt mức</span></div>
                {c.parts.filter((p) => p.state !== 'het').map((p) => (
                  <div key={p.state} className="row between small"><span>{multi ? PART_LABEL[p.state] || p.state : 'Cân được'} <span className="xs muted">{p.net !== p.raw ? `${f1(p.net)} ${u} ÷ ${f1(it?.ratio || 1)}` : ''}</span></span><span className="num">{f1(p.raw)} {u}</span></div>
                ))}
                {c.parts.every((p) => p.state === 'het') && <div className="row between small"><span>Cân được</span><span className="num">0 {u} · đã dùng hết</span></div>}
                <div className="row between small" style={{ borderTop: '1px solid var(--border)', paddingTop: 4 }}><b>{multi ? 'Tổng quy gốc' : 'Tổng'}</b><strong className="num">{f1(c.net_qty)} {u}</strong></div>
                {c.prev_qty != null && (
                  <div style={{ display: 'grid', gap: 2, padding: '4px 0', borderTop: '1px solid var(--border)' }}>
                    <div className="row between small"><span>Lần cân trước, {ddmm(c.since_date!)}</span><span className="num">{f1(c.prev_qty)} {u}</span></div>
                    {!!c.in_qty && <div className="row between small"><span>Nhận thêm</span><span className="num">{sgn(c.in_qty)} {u}</span></div>}
                    <div className="row between small"><span>Đã dùng theo đơn</span><span className="num">{sgn(-c.used_qty)} {u}</span></div>
                    {!!c.other_qty && Math.abs(c.other_qty) >= 0.5 && <div className="row between small"><span>Mang đi nấu, chai tồn, hủy, trả bếp, chỉnh sổ</span><span className="num">{sgn(c.other_qty)} {u}</span></div>}
                  </div>
                )}
                <div className="row between small"><span>{c.expected_qty < 0 ? 'Sổ đang âm' : 'Lẽ ra còn'}</span><strong className="num">{f1(c.expected_qty)} {u}</strong></div>
                {milkNote(c)}
                <div className="row between small"><span>Lệch</span><strong className="num" style={{ color: 'var(--danger)' }}>{diffLabel(c.diff_qty, u)}{c.money ? ` · ≈ ${vnd(c.money)}` : ''}</strong></div>
                <span className="xs muted">Cho phép lệch {f1(c.limit_qty)} {u}, tính trên {f1(c.used_qty)} {u}{multi ? ' gốc' : ''} đã dùng {c.since_date ? `từ ${ddmm(c.since_date)}` : 'hôm nay'}.</span>
                <span className="strong small" style={{ marginTop: 6 }}>Lý do {c.default_reason ? <span className="xs muted" style={{ fontWeight: 400 }}>· app chọn sẵn, đổi được</span> : '(bắt buộc)'}</span>
                {c.default_reason && !why[c.ingredient_id] ? (
                  <div className="row between" style={{ gap: 8 }}>
                    <span className="chip on">{w.reason || c.default_reason}</span>
                    <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer' }} onClick={() => setWhy({ ...why, [c.ingredient_id]: true })}>Đổi lý do</button>
                  </div>
                ) : (
                  <>
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {WEIGH_REASONS.map((r) => <button key={r} type="button" className={`chip ${w.reason === r ? 'on' : ''}`} onClick={() => set(c.ingredient_id, { reason: r })}>{r}</button>)}
                    </div>
                    <input className="input sm" placeholder={w.reason === 'Khác' ? 'Ghi rõ lý do (bắt buộc)' : 'Ghi thêm (không bắt buộc)'} maxLength={200} value={w.note || ''} onChange={(e) => set(c.ingredient_id, { note: e.target.value })} />
                  </>
                )}
              </section>
            );
          })}
          {ok.length > 0 && (
            <section className="card tight">
              {ok.map((c) => { const u = c.unit === 'ml' ? 'ml' : 'g'; return (
                <div key={c.ingredient_id} className="list-row">
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{c.name}</span>
                    <span className="xs muted">Tổng {f1(c.net_qty)} {u} · lẽ ra còn {f1(c.expected_qty)} {u}</span>
                    {milkNote(c)}
                  </span>
                  <strong className="num" style={{ color: 'var(--ok)' }}>{diffLabel(c.diff_qty, u)}</strong>
                </div>
              ); })}
            </section>
          )}
          {base.length > 0 && (
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Số khởi đầu</div>
              {base.map((c) => (
                <div key={c.ingredient_id} className="list-row"><span className="grow strong">{c.name}</span><strong className="num">{f1(c.net_qty)} {c.unit === 'ml' ? 'ml' : 'g'}</strong></div>
              ))}
              <span className="xs muted" style={{ display: 'block', padding: '8px 0 12px' }}>Kho đã được đặt về 0 nên lần này chưa có số để so. App lấy số vừa cân làm tồn, từ lần sau mới so lệch.</span>
            </section>
          )}
          {est.length > 0 && (
            <section className="card tight">
              <div className="h2" style={{ padding: '12px 0 2px' }}>Chưa cân, app tự tính</div>
              {est.map((c) => { const it = items.find((i) => i.ingredient_id === c.ingredient_id); return (
                <div key={c.ingredient_id} className="list-row">
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                    <span className="strong">{c.name}</span>
                    <span className="xs muted">{it ? skipText(it, c.net_qty) : ''}{it?.last_date ? ` · cân gần nhất ${ddmm(it.last_date)}` : ''}</span>
                    {milkNote(c)}
                  </span>
                  <strong className="num" style={{ whiteSpace: 'nowrap' }}>≈ {f1(c.net_qty)} g</strong>
                </div>
              ); })}
              <span className="xs muted" style={{ display: 'block', padding: '8px 0 12px' }}>Loại này chưa biết thừa hay thiếu. Lần cân tới app mới so được.</span>
            </section>
          )}
          <span className="xs muted">Lẽ ra còn đã trừ phần nằm trong chai tồn, sữa lẻ để sang mai và chai hủy vừa ghi. Loại cân 0 mà sổ cũng bằng 0 thì không hiện. Lưu xong, sổ kho từng trạng thái chỉnh về đúng số cân; phần lệch ghi một dòng cho mỗi nguyên liệu vào hao hụt chênh lệch của chi nhánh.</span>
        </main>
        <div className="bar">
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn secondary lg" style={{ flex: 1 }} onClick={() => { setCheck(null); setErr(null); }}>Cân lại</button>
            <button className="btn lg" style={{ flex: 1 }} onClick={() => (missing ? setErr(`Còn ${missing} dòng vượt mức chưa có lý do. Chọn lý do rồi bấm Tiếp.`) : onNext(check, withReasons(sent), cupCheck))}>Tiếp <Icon name="chev" size={20} sw={2.4} /></button>
          </div>
        </div>
      </div>
    );
  }

  const cupRow = (p: Product | undefined, id: string, name: string, must: boolean) => { const c = cups[id]; return (
    <div key={id} className="row" style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
      <Bottle color={p?.color ?? null} size={26} />
      <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span className="strong small">{name}</span>
        {must && !c ? <span className="row" style={{ gap: 6 }}><span className="xs strong" style={{ color: 'var(--warn)' }}>Chưa đếm</span><button type="button" className="btn secondary" style={{ minHeight: 30, padding: '0 10px', fontSize: 13 }} onClick={() => setCup(id, {})}>Hết</button></span>
          : must && c.fresh + c.frozen === 0 ? <span className="xs muted">Hết</span>
          : <span className="xs muted">1 ly = {(p?.recipe || []).map((r) => `${f1(r.qty)} g ${nameOf(r.ingredient_id).toLowerCase() || ''}`.trim()).join(' · ')}</span>}
      </span>
      <MiniStep v={c?.fresh || 0} label="Sẵn dùng" set={(n) => setCup(id, { fresh: n })} />
      <MiniStep v={c?.frozen || 0} label="Cấp đông" set={(n) => setCup(id, { frozen: n })} />
    </div>
  ); };
  const lack = tab === 0 ? items.length - done : uncounted.length;
  return (
    <div className="screen fit" key="can">
      <Header title="KIỂM NGUYÊN LIỆU TỒN" sub={sub} back={onBack} right={right} />
      <main className="main with-bar">
        {top}
        {schedule && !editId && (
          <section className="card" style={{ gap: 2 }}>
            <span className="strong">{schedule.due ? 'Hôm nay cần kiểm' : 'Hôm nay không bắt buộc kiểm'}</span>
            <span className="small muted">{schedule.due
              ? `Ít nhất ${schedule.every_days} ngày kiểm một lần. ${schedule.last_date ? `Lần trước ${ddmm(schedule.last_date)}${schedule.last_at ? ` lúc ${timeHM(schedule.last_at)}` : ''}.` : 'Chi nhánh chưa kiểm lần nào.'}`
              : `Lần trước ${ddmm(schedule.last_date!)}, lần tới ${ddmm(schedule.next_date)}. Nếu kiểm hôm nay thì lần tới là ${ddmm(addDays(date, schedule.every_days))}.`}</span>
          </section>
        )}
        <div className="seg">
          <button type="button" className={tab === 0 ? 'on' : ''} style={{ fontSize: 13 }} onClick={() => setTab(0)}>Từng nguyên liệu · {done}/{items.length}</button>
          <button type="button" className={tab === 1 ? 'on' : ''} style={{ fontSize: 13 }} onClick={() => setTab(1)}>Chia theo ly · {uncounted.length ? `${due.length - uncounted.length}/${due.length} món` : `${nCups} ly`}</button>
        </div>
        {tab === 0 ? (
          <>
            <span className="xs muted">Bấm một loại để cân. <b>Bỏ qua</b>: không cân, app lấy số trên sổ, đã trừ phần bán. <b>Hết</b>: không còn chút nào.</span>
            <WeighList key={listKey} items={items} input={input} setInput={(v) => { setErr(null); setInput(v); }} boxes={boxes} cfg={cfg} date={date} canSkip auto={auto} />
            <span className="xs muted">App nhớ hộp và số hộp của từng loại, từng trạng thái trên máy này cho lần sau. Hộp chưa có trong danh sách thì chọn Tùy chọn rồi gõ số gam của hộp.</span>
          </>
        ) : (
          <>
            <span className="xs muted">Đếm số ly chia sẵn còn lại, không cần cân. Ly có sổ riêng nên không cộng vào phần cân ở tab bên.</span>
            {due.length > 0 && (
              <section className="card tight">
                <div className="h2" style={{ padding: '12px 0 2px' }}>Đang có ở chi nhánh</div>
                {due.map((d) => cupRow(products.find((p) => p.id === d.product_id), d.product_id, d.name, true))}
              </section>
            )}
            {!due.length && <span className="small muted">Chi nhánh không có ly nào trên sổ.</span>}
            {!others && !cupProducts.some((p) => cups[p.id]) ? <button type="button" className="btn secondary block" onClick={() => setOthers(true)}>Có ly của món khác, đếm thêm</button>
              : LINES.map(([id, name]) => { const ps = cupProducts.filter((p) => p.line === id); if (!ps.length) return null; return (
              <section key={id} className="card tight">
                <div className="h2" style={{ padding: '12px 0 2px' }}>{name}</div>
                {ps.map((p) => cupRow(p, p.id, p.name, false))}
              </section>
            ); })}
          </>
        )}
      </main>
      <div className="bar">
        {err && <span className="err">{err}</span>}
        <div className="row between small"><span className="muted">{done || nCups ? `Xong ${done}/${items.length} loại${nCups ? ` · ${nCups} ly` : ''}` : 'Chưa kiểm loại nào'}</span>
          {lack > 0 && <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: 0 }} onClick={restEmpty}>Còn lại coi như hết</button>}</div>
        <div className="row" style={{ gap: 8 }}>
          {schedule && !schedule.due && <button className="btn secondary lg" style={{ flex: 1, whiteSpace: 'nowrap', padding: '0 8px' }} disabled={busy} onClick={onSkipAll}>Bỏ qua cả phần</button>}
          <button className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={() => compare()}>{busy ? 'Đang đối chiếu…' : 'Đối chiếu'}</button>
        </div>
      </div>
    </div>
  );
}

/** Quy đổi dùng ở màn Xác nhận: tổng thiếu, tổng thừa (g gốc), ước tính tiền. */
export function checkTotals(check: WeighCheck[]) {
  const g = check.filter((c) => c.unit === 'g' && !c.baseline);
  return {
    over: check.filter((c) => c.over).length,
    lack: g.filter((c) => c.diff_qty < 0).reduce((a, c) => a + c.diff_qty, 0),
    extra: g.filter((c) => c.diff_qty > 0).reduce((a, c) => a + c.diff_qty, 0),
    money: check.reduce((a, c) => a + (c.baseline ? 0 : c.money), 0)
  };
}

/** Phần nguyên liệu nằm trong sữa lẻ để sang mai (NH07, 0220). */
const milkNote = (c: WeighCheck) => (c.milk_qty ? <span className="xs" style={{ color: 'var(--ink-brand)' }}>Đã tính {f1(c.milk_qty)} {c.unit === 'ml' ? 'ml' : 'g'} nằm trong {f1(c.milk_ml || 0)} ml sữa lẻ để sang mai</span> : null);
/** "500 g đầu ngày + 0 g nhận − 200 g đã bán", bỏ khoản bằng 0. */
const skipText = (it: WeighItem, left: number) => { const s = skipSum(it, left); return [`${f1(s.open)} g đầu ngày`, s.got ? `${s.got < 0 ? '−' : '+'} ${f1(Math.abs(s.got))} g nhận thêm` : '', s.sold ? `− ${f1(s.sold)} g đã bán` : '', Math.abs(s.other) >= 0.5 ? `${s.other < 0 ? '−' : '+'} ${f1(Math.abs(s.other))} g khoản khác` : ''].filter(Boolean).join(' '); };

const FRUIT = /^Gọt/; // củ, quả: việc cần làm với hàng gốc bắt đầu bằng gọt vỏ
const mini = { minHeight: 32, padding: '0 10px', fontSize: 13, whiteSpace: 'nowrap' } as const;
const textBtn = { border: 0, background: 'none', color: 'var(--ink-muted)', cursor: 'pointer', padding: '6px 8px' } as const;

/** Danh sách cân từng nguyên liệu, dùng ở Ghi cuối ngày và Kiểm kho. canSkip: có nút Bỏ qua (chỉ Ghi cuối ngày). */
export function WeighList({ items, input, setInput, boxes, cfg = SYRUP_DEFAULT, canSkip, auto, date, otherLabel = 'Bột' }: {
  items: WeighItem[]; input: Record<string, WeighInput>; setInput: (v: Record<string, WeighInput>) => void; boxes: WeighBox[]; cfg?: SyrupCfg; canSkip?: boolean; /** Số app tự tính theo gam gốc khi bấm Bỏ qua */ auto?: Record<string, number>; /** Ngày đang ghi, để nhắc lô hết hạn bán đúng ngày đó. */ date?: string; otherLabel?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const set = (id: string, patch: Partial<WeighInput>) => { setInput({ ...input, [id]: { ...(input[id] || {}), ...patch } }); };
  const newLine = (it: WeighItem, state?: WeighState): WeighLine => {
    const st = state || ((it.states || ['goc']).includes('san') ? 'san' : 'goc');
    const m = loadBox()[`${it.ingredient_id}#${st}`];
    return { state: st, box: m?.box || '', boxLabel: m?.label, tare: m?.tare || '', n: m?.n || 1, gross: '' };
  };
  const setLine = (it: WeighItem, k: number, patch: Partial<WeighLine>) => {
    const ls = [...(input[it.ingredient_id]?.lines || [])];
    let l = { ...ls[k], ...patch };
    if (patch.state && patch.state !== ls[k].state) { const m = loadBox()[`${it.ingredient_id}#${patch.state}`]; if (m && !ls[k].box) l = { ...l, box: m.box, boxLabel: m.label, tare: m.tare, n: m.n }; }
    ls[k] = l;
    if (patch.box !== undefined || patch.tare !== undefined || patch.n !== undefined) saveBox(`${it.ingredient_id}#${l.state}`, { box: l.box, label: l.boxLabel, tare: l.tare, n: l.n });
    set(it.ingredient_id, { lines: ls, empty: false, skip: false });
  };
  const openItem = (it: WeighItem) => {
    if (open === it.ingredient_id) return setOpen(null);
    setOpen(it.ingredient_id);
    if (it.unit !== 'ml' && !input[it.ingredient_id]?.lines?.length && !input[it.ingredient_id]?.empty && !input[it.ingredient_id]?.skip) set(it.ingredient_id, { lines: [newLine(it)] });
  };
  const clear = { lines: [], full: '', gross: '', more: [] };
  const none = (it: WeighItem) => { set(it.ingredient_id, { ...clear, empty: true, skip: false }); setOpen(null); };
  const skip = (it: WeighItem) => { set(it.ingredient_id, { ...clear, empty: false, skip: true }); setOpen(it.ingredient_id); };
  const lineRow = (it: WeighItem, l: WeighLine, k: number) => {
    const ls = input[it.ingredient_id]?.lines || [];
    return <BoxLine key={k} l={l} unit={it.unit} states={it.states || ['goc']} boxes={boxes} onChange={(patch) => setLine(it, k, patch)}
      onRemove={ls.length > 1 ? () => set(it.ingredient_id, { lines: ls.filter((_, j) => j !== k) }) : undefined} />;
  };

  const groups: [string, WeighItem[]][] = [
    ['Hạt', items.filter((i) => i.grp === 'main' && !FRUIT.test(i.raw_label || ''))],
    ['Củ, quả', items.filter((i) => i.grp === 'main' && FRUIT.test(i.raw_label || ''))],
    [otherLabel, items.filter((i) => i.grp !== 'main')]
  ];
  const itemRow = (it: WeighItem) => {
    const w = input[it.ingredient_id] || {};
    const net = w.skip ? auto?.[it.ingredient_id] ?? estimateOf(it) : itemNet(it, w, cfg);
    const expiry = expiryNote(it, w, date);
    const isOpen = open === it.ingredient_id;
    const bs = byState(w);
    const multi = (it.states || []).length > 1;
    const u = it.unit;
    const summary = w.skip ? 'Bỏ qua, app tự tính'
      : w.empty ? 'Đã dùng hết'
      : bs.length && multi ? bs.map(([s, v]) => `${STATE_LABEL[s]} ${f1(v)} ${u}`).join(' · ')
      : it.ready_label ? `Sẵn dùng: ${it.ready_label}` : it.raw_label || '';
    return (
      <div key={it.ingredient_id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', minWidth: 0 }}>
        <div className="row between" style={{ gap: 8, cursor: 'pointer' }} onClick={() => openItem(it)}>
          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span className="strong">{it.name}</span>
            {summary && <span className="xs muted">{summary}</span>}
            {expiry && <span className="xs strong" style={{ color: '#C2570C' }}>{expiry}</span>}
          </span>
          <span className="row" style={{ gap: 8, flexShrink: 0 }}>
            {net == null && !w.empty && canSkip && <button type="button" className="btn secondary" style={mini} onClick={(e) => { e.stopPropagation(); skip(it); }}>Bỏ qua</button>}
            {net == null && !w.empty && <button type="button" className="btn secondary" style={mini} onClick={(e) => { e.stopPropagation(); none(it); }}>Hết</button>}
            {net != null && <span className="num" style={{ color: w.skip ? 'var(--ink-muted)' : undefined, fontWeight: 700 }}>{w.skip ? '≈ ' : ''}{f1(net)} {u}</span>}
            <Icon name="chev" size={16} style={{ color: 'var(--ink-muted)', transform: isOpen ? 'rotate(-90deg)' : 'rotate(90deg)' }} />
          </span>
        </div>
        {isOpen && (w.skip ? (
          <>
            {(() => { const x = skipSum(it, net ?? 0); const row = (a: string, b: string, strong?: boolean) => <div className={`row between ${strong ? 'strong' : 'small'}`}><span>{a}</span><span className="num" style={{ whiteSpace: 'nowrap' }}>{b}</span></div>; return (
              <div style={{ display: 'grid', gap: 4, background: 'var(--bg-000)', borderRadius: 10, padding: '8px 12px', marginTop: 8 }}>
                {row('Còn đầu ngày', `${f1(x.open)} g`)}
                {row('Nhận thêm hôm nay', `${x.got < 0 ? '− ' : ''}${f1(Math.abs(x.got))} g`)}
                {row('Đã bán hôm nay', `${x.sold > 0 ? '− ' : ''}${f1(Math.abs(x.sold))} g`)}
                {Math.abs(x.other) >= 0.5 && row('Chai tồn, sữa lẻ, hủy, khoản khác', `${x.other < 0 ? '− ' : '+ '}${f1(Math.abs(x.other))} g`)}
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 4 }}>{row('App tính còn', `${f1(x.left)} g`, true)}</div>
                {x.left < 0 && <span className="xs" style={{ color: 'var(--danger)' }}>Sổ đang âm: có hàng nhận hoặc mua mà chưa ghi. Nên cân loại này để có số đúng.</span>}
                {(it.ratio || 1) !== 1 && <span className="xs muted">Tính theo gam gốc. 1 g gốc làm ra {it.ratio!.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} g sẵn dùng.</span>}
              </div>); })()}
            <div className="row between" style={{ marginTop: 8, gap: 8 }}><span className="xs muted">{it.last_date ? `Chưa cân lần thứ ${(it.skipped || 0) + 1}, cân gần nhất ${ddmm(it.last_date)}.` : 'Chưa cân loại này lần nào.'}</span>
              <button type="button" className="btn secondary" style={{ minHeight: 36, whiteSpace: 'nowrap' }} onClick={() => set(it.ingredient_id, { skip: false, lines: [newLine(it)] })}>Cân loại này</button></div>
          </>
        ) : w.empty ? (
          <div className="row between small" style={{ marginTop: 6 }}><span className="muted">Đã dùng hết</span>
            <button type="button" className="btn secondary" style={{ minHeight: 36 }} onClick={() => set(it.ingredient_id, { empty: false, lines: u === 'ml' ? undefined : [newLine(it)] })}>Còn hàng, cân lại</button></div>
        ) : u === 'ml' ? <SyrupCount w={w} cfg={cfg} onChange={(patch) => set(it.ingredient_id, patch)} /> : (
          <>
            {(w.lines || []).map((l, k) => lineRow(it, l, k))}
            <div className="row between" style={{ paddingTop: 8 }}>
              <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: 0 }} onClick={() => set(it.ingredient_id, { lines: [...(w.lines || []), newLine(it)] })}>+ Thêm hộp{multi ? ' hoặc loại khác' : ''}</button>
              <span className="row" style={{ gap: 4 }}>
                {canSkip && <button type="button" className="small" style={textBtn} onClick={() => skip(it)}>Bỏ qua</button>}
                <button type="button" className="small" style={textBtn} onClick={() => none(it)}>Hết</button>
              </span>
            </div>
          </>
        ))}
      </div>
    );
  };

  return (
    <>
      {groups.filter(([, l]) => l.length).map(([gname, list]) => (
        <section key={gname} className="card tight" style={{ minWidth: 0, overflow: 'hidden' }}>
          <div className="h2" style={{ padding: '12px 0 2px' }}>{gname}</div>
          {list.map(itemRow)}
        </section>
      ))}
    </>
  );
}
