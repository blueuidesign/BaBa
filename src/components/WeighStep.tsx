import { useEffect, useMemo, useState } from 'react';
import { Bottle, Header, Icon } from './ui';
import type { Product } from '../lib/app';
import {
  PART_LABEL, STATE_LABEL, SYRUP_DEFAULT, WEIGH_REASONS, buildWeighs, byState, checkWeighs, cupIngredients, cupTotal, diffLabel, fetchWeighBoxes, itemNet,
  type CupCount, type SyrupCfg, type WeighBox, type WeighCheck, type WeighInput, type WeighItem, type WeighLine, type WeighState
} from '../lib/weigh';
import { fetchOrgSettings } from '../lib/settings';
import { BoxLine, MiniStep, SyrupCount, loadBox, saveBox } from './WeighParts';

const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN');
const vnd = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${Math.abs(n).toLocaleString('vi-VN')} đ`;
const LINES: [string, string][] = [['xanh', 'Mầm Xanh'], ['sang', 'Mầm Sáng'], ['lanh', 'Mầm Lành'], ['tre', 'Mầm Trẻ']];

/**
 * Bước Cân nguyên liệu và Đối chiếu trong Ghi cuối ngày (thiết kế KT01–KT03, 0181), chỉ có ở chi nhánh dùng bếp.
 * Hai phần: cân nguyên liệu riêng (trạng thái → hộp → số hộp → tổng cân) và đếm phần đã đong sẵn theo ly.
 * Đối chiếu so TỔNG quy về gam gốc của mỗi nguyên liệu, không so từng trạng thái (Tùng 17/12 09:41).
 */
export default function WeighStep({ items, input, setInput, cups, setCups, products, outletId, date, lines, sub, right, onBack, onNext }: {
  items: WeighItem[]; input: Record<string, WeighInput>; setInput: (v: Record<string, WeighInput>) => void;
  cups: Record<string, CupCount>; setCups: (v: Record<string, CupCount>) => void; products: Product[];
  outletId: string; date: string; lines: unknown[]; sub: string; right?: React.ReactNode; onBack: () => void; onNext: (check: WeighCheck[], weighs: unknown[]) => void;
}) {
  const [tab, setTab] = useState<0 | 1>(0);
  const [open, setOpen] = useState<string | null>(null);
  const [check, setCheck] = useState<WeighCheck[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [boxes, setBoxes] = useState<WeighBox[]>([]);
  const [why, setWhy] = useState<Record<string, boolean>>({});
  const [sent, setSent] = useState<unknown[]>([]);
  useEffect(() => { fetchWeighBoxes(outletId).then(setBoxes).catch(() => setBoxes([])); }, [outletId]);
  // 0138, 0141: quy đổi nước đường lấy ở Thiết lập (chai đầy 360 ml = 400 g nước đường, vỏ 19,9 g)
  const [cfg, setCfg] = useState<SyrupCfg>(SYRUP_DEFAULT);
  useEffect(() => { fetchOrgSettings(outletId).then((x) => setCfg({ bottle_ml: Number(x.kitchen.syrup_bottle_ml) || 360, tare_g: Number(x.kitchen.syrup_bottle_tare_g ?? 19.9), net_g: Number(x.kitchen.syrup_bottle_net_g) || 400 })).catch(() => {}); }, [outletId]);

  const cupProducts = useMemo(() => products.filter((p) => !p.is_custom && p.recipe.length > 0), [products]);
  const recipeOf = (pid: string) => products.find((p) => p.id === pid)?.recipe || [];
  const covered = cupIngredients(cups, recipeOf);
  const nameOf = (id: string) => items.find((i) => i.ingredient_id === id)?.name || '';
  const isDone = (it: WeighItem) => itemNet(it, input[it.ingredient_id], cfg) != null;
  const done = items.filter(isDone).length;
  const nCups = cupTotal(cups);

  const set = (id: string, patch: Partial<WeighInput>) => { setErr(null); setInput({ ...input, [id]: { ...(input[id] || {}), ...patch } }); };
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
    set(it.ingredient_id, { lines: ls, empty: false });
  };
  const openItem = (it: WeighItem) => {
    if (open === it.ingredient_id) return setOpen(null);
    setOpen(it.ingredient_id);
    if (it.unit !== 'ml' && !input[it.ingredient_id]?.lines?.length && !input[it.ingredient_id]?.empty) set(it.ingredient_id, { lines: [newLine(it)] });
  };
  /** Nút "Còn lại coi như hết": loại chưa cân (và không có trong phần theo ly) tính 0. */
  const restEmpty = () => {
    const next = { ...input };
    for (const it of items) if (!isDone(it) && !covered.has(it.ingredient_id)) next[it.ingredient_id] = { empty: true };
    setInput(next); setErr(null); setOpen(null);
  };

  async function compare() {
    const b = buildWeighs(items, input, cups, cfg, covered);
    if (b.error) return setErr(b.error);
    setBusy(true); setErr(null);
    try {
      const c = await checkWeighs({ outlet_id: outletId, business_date: date, lines, weighs: b.weighs });
      // Dòng vượt mức chưa có lý do: chọn sẵn lý do mặc định (Tùng 16/12 21:09), đổi được
      const next = { ...input };
      for (const x of c) if (x.over && !(next[x.ingredient_id]?.reason) && x.default_reason) next[x.ingredient_id] = { ...(next[x.ingredient_id] || {}), reason: x.default_reason };
      setInput(next);
      setSent(b.weighs);
      setCheck(c);
    } catch (e) { setErr(`Chưa đối chiếu được: ${(e as Error).message}`); }
    finally { setBusy(false); }
  }

  /** Lý do, ghi chú chọn ở màn Đối chiếu đi kèm dòng gửi lúc lưu. */
  const withReasons = (ws: unknown[]) => ws.map((x) => { const id = (x as { ingredient_id?: string }).ingredient_id; return id && input[id] ? { ...(x as object), reason: input[id].reason, note: input[id].note } : x; });
  if (check) {
    const over = check.filter((c) => c.over), ok = check.filter((c) => !c.over && (c.net_qty || c.expected_qty));
    const missing = over.filter((c) => !(input[c.ingredient_id]?.reason || '').trim() || (input[c.ingredient_id]?.reason === 'Khác' && !(input[c.ingredient_id]?.note || '').trim())).length;
    return (
      <div className="screen">
        <Header title="ĐỐI CHIẾU" sub={sub} back={() => { setCheck(null); setErr(null); }} right={right} />
        <main className="main with-bar">
          <div className="row" style={{ gap: 8 }}>
            <span className="badge ok">{ok.length} trong mức</span>
            {over.length > 0 && <span className="badge danger">{over.length} vượt mức</span>}
          </div>
          <span className="xs muted">Mỗi nguyên liệu: app quy mọi trạng thái và phần đong theo ly về <b>gam gốc</b>, cộng lại rồi so với lẽ ra còn. Không so từng trạng thái.{over.some((c) => c.default_reason) ? ' Dòng vượt mức được chọn sẵn lý do, đổi được.' : ''}</span>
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
                <div className="row between small"><span>{c.expected_qty < 0 ? 'Sổ đang âm' : 'Lẽ ra còn'}</span><strong className="num">{f1(c.expected_qty)} {u}</strong></div>
                <div className="row between small"><span>Lệch</span><strong className="num" style={{ color: 'var(--danger)' }}>{diffLabel(c.diff_qty, u)}{c.money ? ` · ≈ ${vnd(c.money)}` : ''}</strong></div>
                <span className="xs muted">Mức cho qua hôm nay: {f1(c.limit_qty)} {u} (hôm nay dùng {f1(c.used_qty)} {u}{multi ? ' gốc' : ''}).</span>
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
                  </span>
                  <strong className="num" style={{ color: 'var(--ok)' }}>{diffLabel(c.diff_qty, u)}</strong>
                </div>
              ); })}
            </section>
          )}
          <span className="xs muted">Lẽ ra còn đã trừ phần nằm trong chai tồn và chai hủy vừa ghi. Loại cân 0 mà sổ cũng bằng 0 thì không hiện. Lưu xong, sổ kho từng trạng thái chỉnh về đúng số cân; phần lệch ghi một dòng cho mỗi nguyên liệu vào hao hụt chênh lệch của chi nhánh.</span>
        </main>
        <div className="bar" style={{ bottom: 0, paddingBottom: 'calc(12px + var(--safe-b))' }}>
          {err && <span className="err">{err}</span>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn secondary lg" style={{ flex: 1 }} onClick={() => { setCheck(null); setErr(null); }}>Cân lại</button>
            <button className="btn lg" style={{ flex: 1 }} onClick={() => (missing ? setErr(`Còn ${missing} dòng vượt mức chưa có lý do. Chọn lý do rồi bấm Tiếp.`) : onNext(check, withReasons(sent)))}>Tiếp <Icon name="chev" size={20} sw={2.4} /></button>
          </div>
        </div>
      </div>
    );
  }

  const lineRow = (it: WeighItem, l: WeighLine, k: number) => {
    const ls = input[it.ingredient_id]?.lines || [];
    return <BoxLine key={k} l={l} unit={it.unit} states={it.states || ['goc']} boxes={boxes} onChange={(patch) => setLine(it, k, patch)}
      onRemove={ls.length > 1 ? () => set(it.ingredient_id, { lines: ls.filter((_, j) => j !== k) }) : undefined} />;
  };

  const groups: [string, WeighItem[]][] = [
    ['Hạt, nguyên liệu chính', items.filter((i) => i.grp === 'main')],
    ['Bột', items.filter((i) => i.grp !== 'main')]
  ];
  const itemRow = (it: WeighItem) => {
    const w = input[it.ingredient_id] || {};
    const net = itemNet(it, w, cfg);
    const isOpen = open === it.ingredient_id;
    const bs = byState(w);
    const multi = (it.states || []).length > 1;
    const u = it.unit;
    const summary = w.empty ? 'Đã dùng hết'
      : bs.length && multi ? bs.map(([s, v]) => `${STATE_LABEL[s]} ${f1(v)} ${u}`).join(' · ')
      : covered.has(it.ingredient_id) && net == null ? 'Có trong phần đong theo ly'
      : isOpen && it.ready_label ? `Sẵn dùng = ${it.ready_label}` : '';
    return (
      <div key={it.ingredient_id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)', minWidth: 0 }}>
        <div className="row between" style={{ gap: 8, cursor: 'pointer' }} onClick={() => openItem(it)}>
          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span className="strong">{it.name}</span>
            {summary && <span className="xs muted">{summary}</span>}
            {it.returns && <span className="xs" style={{ color: 'var(--danger)' }}>Lô nấu {it.cooked_on?.slice(8, 10)}/{it.cooked_on?.slice(5, 7)} hết hạn bán hôm nay · lưu xong phần sẵn dùng trả về {it.kitchen || 'bếp'}</span>}
          </span>
          <span className="row" style={{ gap: 8, flexShrink: 0 }}>
            {net == null && !w.empty && <button type="button" className="btn secondary" style={{ minHeight: 30, padding: '0 10px', fontSize: 13 }} onClick={(e) => { e.stopPropagation(); set(it.ingredient_id, { empty: true, lines: [], full: '', gross: '', more: [] }); if (isOpen) setOpen(null); }}>Hết</button>}
            <span className="num" style={{ color: net == null ? 'var(--ink-muted)' : undefined, fontWeight: net == null ? 400 : 700 }}>{net == null ? 'chưa cân' : `${f1(net)} ${u}`}</span>
            <Icon name="chev" size={16} style={{ color: 'var(--ink-muted)', transform: isOpen ? 'rotate(-90deg)' : 'rotate(90deg)' }} />
          </span>
        </div>
        {isOpen && (w.empty ? (
          <div className="row between small" style={{ marginTop: 6 }}><span className="muted">Đã dùng hết</span>
            <button type="button" className="btn secondary" style={{ minHeight: 36 }} onClick={() => set(it.ingredient_id, { empty: false, lines: u === 'ml' ? undefined : [newLine(it)] })}>Còn hàng, cân lại</button></div>
        ) : u === 'ml' ? <SyrupCount w={w} cfg={cfg} onChange={(patch) => set(it.ingredient_id, patch)} /> : (
          <>
            {(w.lines || []).map((l, k) => lineRow(it, l, k))}
            <div className="row between" style={{ paddingTop: 8 }}>
              <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: 0 }} onClick={() => set(it.ingredient_id, { lines: [...(w.lines || []), newLine(it)] })}>+ Thêm hộp{multi ? ' hoặc trạng thái khác' : ''}</button>
              <button type="button" className="small" style={{ border: 0, background: 'none', color: 'var(--ink-muted)', cursor: 'pointer', padding: 0 }} onClick={() => { set(it.ingredient_id, { empty: true, lines: [] }); setOpen(null); }}>Hết, không còn</button>
            </div>
          </>
        ))}
      </div>
    );
  };

  return (
    <div className="screen">
      <Header title="CÂN NGUYÊN LIỆU" sub={sub} back={onBack} right={right} />
      <main className="main with-bar">
        <div className="seg">
          <button type="button" className={tab === 0 ? 'on' : ''} style={{ fontSize: 13 }} onClick={() => setTab(0)}>Nguyên liệu riêng · {done}/{items.length}</button>
          <button type="button" className={tab === 1 ? 'on' : ''} style={{ fontSize: 13 }} onClick={() => setTab(1)}>Đong sẵn theo ly · {nCups} ly</button>
        </div>
        {tab === 0 ? (
          <>
            <span className="xs muted">Chạm một loại để cân: chọn trạng thái → hộp → số hộp → tổng cân. Một loại có nhiều hộp, nhiều trạng thái thì thêm dòng. <b>Gốc</b>: còn khô, chưa làm gì. <b>Sẵn dùng</b>: sẵn để xay (đã nấu, đã rang, hoặc đã ngâm với điều, óc chó, hạnh nhân).</span>
            {groups.filter(([, l]) => l.length).map(([gname, list]) => (
              <section key={gname} className="card tight" style={{ minWidth: 0, overflow: 'hidden' }}>
                <div className="h2" style={{ padding: '12px 0 2px' }}>{gname}</div>
                {list.map(itemRow)}
              </section>
            ))}
            <span className="xs muted">App nhớ hộp và số hộp của từng loại, từng trạng thái trên máy này cho lần sau. Hộp chưa có trong danh sách thì chọn Tùy chọn rồi gõ số gam của hộp.</span>
          </>
        ) : (
          <>
            <span className="xs muted">Phần đã đong đủ cho 1 ly (nhiều loại nguyên liệu để chung một hộp hoặc túi) thì không cần cân: chỉ đếm số ly. <b>Tươi</b> là đã nấu, để ngăn mát. App tự tính ra từng nguyên liệu theo công thức.</span>
            {LINES.map(([id, name]) => { const ps = cupProducts.filter((p) => p.line === id); if (!ps.length) return null; return (
              <section key={id} className="card tight">
                <div className="h2" style={{ padding: '12px 0 2px' }}>{name}</div>
                {ps.map((p) => { const c = cups[p.id] || { fresh: 0, frozen: 0 }; return (
                  <div key={p.id} className="row" style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                    <Bottle color={p.color} size={26} />
                    <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span className="strong small">{p.short_name}</span>
                      <span className="xs muted">1 ly = {p.recipe.map((r) => `${f1(r.qty)} g ${nameOf(r.ingredient_id).toLowerCase() || ''}`.trim()).join(' · ')}</span>
                    </span>
                    <MiniStep v={c.fresh} label="Tươi" set={(n) => { setErr(null); setCups({ ...cups, [p.id]: { ...c, fresh: n } }); }} />
                    <MiniStep v={c.frozen} label="Cấp đông" set={(n) => { setErr(null); setCups({ ...cups, [p.id]: { ...c, frozen: n } }); }} />
                  </div>
                ); })}
              </section>
            ); })}
            {LINES.every(([id]) => !cupProducts.some((p) => p.line === id)) && <span className="small muted">Cơ sở chưa có món nào có công thức.</span>}
          </>
        )}
      </main>
      <div className="bar" style={{ bottom: 0, paddingBottom: 'calc(12px + var(--safe-b))' }}>
        {err && <span className="err">{err}</span>}
        <div className="row between small"><span className="muted">Đã cân {done} / {items.length} loại{nCups ? ` · ${nCups} ly đong sẵn` : ''}</span>
          {done < items.length && <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: 0 }} onClick={restEmpty}>Còn lại coi như hết</button>}</div>
        <button className="btn lg block" disabled={busy} onClick={compare}>{busy ? 'Đang đối chiếu…' : 'Đối chiếu'} <Icon name="chev" size={20} sw={2.4} /></button>
      </div>
    </div>
  );
}

/** Quy đổi dùng ở màn Xác nhận: tổng thiếu, tổng thừa (g gốc), ước tính tiền. */
export function checkTotals(check: WeighCheck[]) {
  const g = check.filter((c) => c.unit === 'g');
  return {
    over: check.filter((c) => c.over).length,
    lack: g.filter((c) => c.diff_qty < 0).reduce((a, c) => a + c.diff_qty, 0),
    extra: g.filter((c) => c.diff_qty > 0).reduce((a, c) => a + c.diff_qty, 0),
    money: check.reduce((a, c) => a + c.money, 0)
  };
}
