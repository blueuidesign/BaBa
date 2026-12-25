import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LINES, type Product } from '../lib/app';
import { ddmm, timeHM, vnd } from '../lib/format';
import { PART_LABEL } from '../lib/weigh';
import { TopupRows } from './CashTopup';
import type { AfterCount } from '../lib/afterCount';
import { AfterCountPart, UnpaidAtCount } from './CashAtCount';
import type { LeftoverPrev } from './MilkLeftover';
import { Bottle, Header, Icon } from './ui';
import { partsText, type DamagePart } from './DamageStep';

/**
 * Xem lại Ghi cuối ngày từng bước, chỉ xem (Tùng 18/12 09:01, 09:07; thiết kế XL02–XL07).
 * Số lấy đúng như lúc lưu (day_ends, day_end_weighs, day_end_weigh_parts); "bán X" trên ô món tính theo đơn hiện tại (E3).
 * Không có ô nhập, không có nút lưu: muốn đổi số thì về màn tổng hợp bấm Sửa (chủ, hoặc nhân viên khi chủ cho sửa).
 */
export type SavedWeigh = { ingredient_id: string; gross_qty: number | null; tare_qty: number | null; net_qty: number; expected_qty: number; diff_qty: number; used_qty: number; limit_qty: number; over: boolean; baseline?: boolean; reason: string | null; note: string | null; estimated?: boolean; since_date?: string | null;
  ingredients: { name: string; unit: string; grp: string; sort_order: number | null } | null };
export type SavedPart = { ingredient_id: string; state: string; box_label: string | null; tare_each: number; box_count: number; gross_qty: number; net_qty: number; raw_qty: number; product_id: string | null; cups: number | null };
/** Ly chia sẵn đếm được cuối ngày (0207). Bản ghi trước 0207 nằm ở SavedPart, trạng thái ly_. */
export type SavedCup = { product_id: string; fresh: number; frozen: number; left_qty: number; expected_qty: number; extra_qty: number; short_qty: number; reason: string | null };
export type DamageRow = { ingredient_id: string; qty: number; reason: string | null; cooked: boolean; note: string; parts: DamagePart[] };

export const VIEW_STEPS = ['Kiểm tiền', 'Chai tồn', 'Chai hủy', 'Hàng hỏng', 'Nguyên liệu tồn', 'Đối chiếu'] as const;

const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('vi-VN').replace('-', '−');
const n0 = (x: unknown) => Number(x) || 0;

/** Gom số cân theo nguyên liệu, đúng thứ tự nhóm như màn Cân */
export function weighRows(ws: SavedWeigh[], ps: SavedPart[]) {
  return [...ws]
    .sort((a, b) => (a.ingredients?.grp === 'main' ? 0 : 1) - (b.ingredients?.grp === 'main' ? 0 : 1) || (a.ingredients?.sort_order ?? 0) - (b.ingredients?.sort_order ?? 0) || (a.ingredients?.name || '').localeCompare(b.ingredients?.name || '', 'vi'))
    .map((w) => {
      const parts = ps.filter((p) => p.ingredient_id === w.ingredient_id);
      return { ...w, name: w.ingredients?.name || 'Nguyên liệu đã bỏ', unit: w.ingredients?.unit === 'ml' ? 'ml' : 'g', main: w.ingredients?.grp === 'main', parts,
        own: parts.filter((p) => p.state !== 'het' && !p.state.startsWith('ly_')), cupParts: parts.filter((p) => p.state.startsWith('ly_')) };
    });
}
export type WRow = ReturnType<typeof weighRows>[number];
/** Tổng thiếu, thừa (g gốc, không cộng ml) và số loại vượt mức */
export function weighTotals(rows: WRow[]) {
  const g = rows.filter((r) => r.unit === 'g' && !r.baseline);
  return { over: rows.filter((r) => r.over).length, lack: g.filter((r) => n0(r.diff_qty) < 0).reduce((a, r) => a + n0(r.diff_qty), 0), extra: g.filter((r) => n0(r.diff_qty) > 0).reduce((a, r) => a + n0(r.diff_qty), 0),
    withQty: rows.filter((r) => r.own.length > 0 || (!r.parts.length && n0(r.net_qty) > 0)).length };
}

type Props = {
  step: number; setStep: (n: number) => void; onClose: () => void;
  date: string; at: string; by: string | null;
  ex: any; products: Product[]; nameOf: (pid: string) => string; colorOf: (pid: string) => string | null; sold: Map<string, number>;
  prevMilk: LeftoverPrev[];
  damage: DamageRow[]; damageVnd: number; damageWho: string | null; damageName: (id: string, cooked: boolean) => string; qtyText: (id: string, q: number) => string; reasonLabel: (r: string | null) => string;
  ignoreVnd: number; after: AfterCount | null; outAt: string | null;
};

export default function DayEndView(p: Props) {
  const { step, setStep, ex } = p;
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rowRef.current?.children[step] as HTMLElement | undefined;
    if (el && rowRef.current) rowRef.current.scrollLeft = el.offsetLeft - 100;
    window.scrollTo(0, 0);
  }, [step]);
  const who = p.by ? `${p.by} lưu` : 'lúc lưu';
  const title = ['KIỂM TIỀN', 'CHAI TỒN', 'CHAI HỦY', 'HỦY HÀNG HỎNG', 'KIỂM NGUYÊN LIỆU TỒN', 'ĐỐI CHIẾU'][step];
  const rows = weighRows(ex.day_end_weighs || [], ex.day_end_weigh_parts || []);
  const last = VIEW_STEPS.length - 1;
  return (
    <div className="screen">
      <Header title={title} sub={`Xem lại · Ghi cuối ngày ${ddmm(p.date)}`} back={p.onClose}
        right={<button type="button" className="icon-btn" aria-label="Về tổng hợp" onClick={p.onClose}><Icon name="x" size={24} sw={2} /></button>} />
      <main className="main with-bar">
        {/* Hàng bước: bấm để nhảy thẳng tới bước đó */}
        <div ref={rowRef} className="row" style={{ gap: 6, overflowX: 'auto', margin: '0 -16px', padding: '0 16px', scrollbarWidth: 'none' }}>
          {VIEW_STEPS.map((s, i) => (
            <button key={s} type="button" className={`chip ${i === step ? 'on' : ''}`} style={{ minHeight: 32, fontSize: 12.5, padding: '0 10px', whiteSpace: 'nowrap', flexShrink: 0 }} onClick={() => setStep(i)}>{i + 1}. {s}</button>
          ))}
        </div>
        <div className="alert info small" role="status" style={{ padding: '8px 12px' }}>
          <Icon name="history" size={18} sw={2} />
          <span><b>Chỉ xem.</b> Số đúng như {who}, {timeHM(p.at)} ngày {ddmm(new Date(Date.parse(p.at) + 7 * 3600000).toISOString().slice(0, 10))}. Không sửa được ở đây.</span>
        </div>
        {step === 0 && <CashView {...p} />}
        {(step === 1 || step === 2) && <BottlesView {...p} waste={step === 2} />}
        {step === 3 && <DamageView {...p} />}
        {step === 4 && <WeighView skipped={!!ex.weigh_skipped} rows={rows} saved={ex.day_end_cups || []} products={p.products} nameOf={p.nameOf} colorOf={p.colorOf} />}
        {step === 5 && ex.weighed_at && rows.length > 0 && <span className="small muted">Đong lúc <b>{timeHM(ex.weighed_at)}</b>. Đơn bán sau giờ này trừ vào số đã đong, không tính vào lệch.</span>}
        {step === 5 && <CheckView skipped={!!ex.weigh_skipped} rows={rows} saved={ex.day_end_cups || []} nameOf={p.nameOf} />}
      </main>
      <div className="bar" style={{ bottom: 0, paddingBottom: 'calc(12px + var(--safe-b))' }}>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="btn secondary" style={{ flex: 1 }} onClick={() => (step === 0 ? p.onClose() : setStep(step - 1))}>‹ {step === 0 ? 'Tổng hợp' : VIEW_STEPS[step - 1]}</button>
          {step < last
            ? <button type="button" className="btn" style={{ flex: 1 }} onClick={() => setStep(step + 1)}>{VIEW_STEPS[step + 1]} <Icon name="chev" size={18} sw={2.4} /></button>
            : <button type="button" className="btn" style={{ flex: 1 }} onClick={p.onClose}>Về tổng hợp</button>}
        </div>
      </div>
    </div>
  );
}

function BottlesView(p: Props & { waste: boolean }) {
  const { waste, ex } = p;
  const lines = (ex.day_end_lines || []) as { product_id: string; waste_qty: number; left_qty: number }[];
  const qty = (pid: string) => n0(lines.find((l) => l.product_id === pid)?.[waste ? 'waste_qty' : 'left_qty']);
  const total = waste ? n0(ex.waste_total) : n0(ex.left_total);
  const tone = waste ? 'var(--danger)' : 'var(--brand)';
  // Món đã ngừng bán mà lúc đó có chai vẫn hiện ở nhóm Món khác
  const inMenu = new Set(p.products.map((x) => x.id));
  const extra = lines.filter((l) => !inMenu.has(l.product_id) && n0(waste ? l.waste_qty : l.left_qty) > 0).map((l) => l.product_id);
  const tile = (id: string, name: string, color: string | null, recipe: string | null) => {
    const v = qty(id);
    return (
      <div key={id} className={`tile ${v ? 'on' : ''}`} style={v ? { borderColor: tone } : { opacity: 0.6 }}>
        <div className="tile-hit" style={{ cursor: 'default' }}>
          {v > 0 && <span className="count" style={{ background: tone, whiteSpace: 'nowrap' }}>{waste ? 'Hủy' : 'Tồn'} {v}</span>}
          <Bottle color={color} size={40} />
          <span className="name">{name}</span>
          {recipe && <span className="recipe-line">{recipe}</span>}
          <span className="meta">bán {p.sold.get(id) || 0}</span>
        </div>
      </div>
    );
  };
  const milkToday = ((ex.day_end_leftovers || []) as { product_id: string; ml: number }[]).filter((x) => n0(x.ml) > 0);
  const usesPrev = (ex.day_end_leftover_uses || []) as { product_id: string; action: string }[];
  const useWord: Record<string, string> = { topup: 'Đã đổ thêm để bán', discard: 'Hủy', carry: 'Tồn sang ngày mai' };
  return (
    <>
      <div className="row" style={{ gap: 12, padding: '12px 14px', borderRadius: 'var(--radius-lg)', background: waste ? 'var(--danger-bg)' : 'var(--bg-brand-soft)' }}>
        <span style={{ width: 40, height: 40, borderRadius: 20, background: tone, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name={waste ? 'trash' : 'bottle'} size={20} sw={2} /></span>
        <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
          <strong style={{ fontSize: 18, color: waste ? 'var(--danger)' : 'var(--ink-brand)' }}>{waste ? 'CHAI HỦY' : 'CHAI TỒN'}</strong>
          <span className="small">{waste ? 'Chai phải đổ bỏ hôm đó' : 'Chai còn bán được vào ngày hôm sau'}</span>
        </span>
        <strong style={{ fontSize: 20, whiteSpace: 'nowrap' }}>{total} chai</strong>
      </div>
      {LINES.map((line) => {
        const items = p.products.filter((x) => x.line === line.id);
        if (!items.length) return null;
        return (
          <section key={line.id} className="line-group">
            <h2 className="h2">{line.name}</h2>
            <div className="tiles">{items.map((x) => tile(x.id, x.short_name, x.color, x.recipe_label ?? null))}</div>
          </section>
        );
      })}
      {extra.length > 0 && (
        <section className="line-group">
          <h2 className="h2">Món khác</h2>
          <div className="tiles">{extra.map((id) => tile(id, p.nameOf(id), p.colorOf(id), null))}</div>
        </section>
      )}
      {!waste && (
        <section className="card">
          <div className="h2">Sữa lẻ hôm trước</div>
          {usesPrev.length === 0 ? <span className="small muted">Không có sữa lẻ từ hôm trước.</span> : usesPrev.map((u) => {
            const pv = p.prevMilk.find((x) => x.product_id === u.product_id);
            return (
              <div key={u.product_id} className="row between small">
                <span>{p.nameOf(u.product_id)}{pv ? ` · ${f1(pv.ml)} ml` : ''}</span>
                <strong style={u.action === 'discard' ? { color: 'var(--danger)' } : undefined}>{useWord[u.action] || u.action}</strong>
              </div>
            );
          })}
        </section>
      )}
      {!waste && (
        <section className="card">
          <div className="h2">Sữa lẻ hôm nay</div>
          {milkToday.length === 0 ? <span className="small muted">Không ghi sữa lẻ.</span> : milkToday.map((m) => (
            <div key={m.product_id} className="row between small"><span>{p.nameOf(m.product_id)}</span><strong className="num">{f1(n0(m.ml))} ml</strong></div>
          ))}
        </section>
      )}
      <span className="xs muted">Ô sáng là món có chai {waste ? 'hủy' : 'tồn'}, ô mờ là không có. Số "bán" tính theo đơn hiện tại.</span>
    </>
  );
}

function DamageView(p: Props) {
  if (!p.damage.length)
    return (
      <section className="card">
        <div className="empty" style={{ padding: '8px 0 4px' }}>
          <span className="circle"><Icon name="trash" size={26} /></span>
          <strong>Không có hàng hỏng</strong>
          <span className="small muted">Lúc ghi không có dòng hủy hàng hỏng nào.</span>
        </div>
      </section>
    );
  return (
    <section className="card">
      <div className="row between"><span className="h2">Hủy hàng hỏng</span><strong style={{ color: 'var(--danger)' }}>{vnd(p.damageVnd)}</strong></div>
      {p.damage.map((x, k) => (
        <div key={k} className="row between small" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 4 }}>
          <span>{p.damageName(x.ingredient_id, x.cooked)} <span className="xs muted">· {p.reasonLabel(x.reason)}{x.note ? ` · ${x.note}` : ''}</span>
            {x.parts?.length > 0 && <span className="xs muted" style={{ display: 'block' }}>{partsText(x.parts)}</span>}</span>
          <strong className="num" style={{ color: 'var(--danger)' }}>{p.qtyText(x.ingredient_id, x.qty)}</strong>
        </div>
      ))}
      {p.damageWho && <span className="xs muted">{p.damageWho}</span>}
      <span className="xs muted">Kho đã trừ đúng số trên lúc lưu; tiền tính vào Hao hụt.</span>
    </section>
  );
}

function WeighView({ skipped, rows, saved, products, nameOf, colorOf }: { skipped: boolean; rows: WRow[]; saved: SavedCup[]; products: Product[]; nameOf: (pid: string) => string; colorOf: (pid: string) => string | null }) {
  const [tab, setTab] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  if (!rows.length)
    return <section className="card"><span className="small muted">{skipped ? 'Ngày này không bắt buộc kiểm nguyên liệu tồn và không kiểm.' : 'Ngày này không có bước cân nguyên liệu (cơ sở chưa bật cân lúc đó).'}</span></section>;
  const t = weighTotals(rows);
  // Phần đong theo ly: gom theo món và loại tươi, cấp đông
  const cupMap = new Map<string, { pid: string; kind: string; cups: number; ings: { name: string; net: number }[] }>();
  rows.forEach((r) => r.cupParts.forEach((c) => {
    const k = `${c.product_id}|${c.state}`;
    const g = cupMap.get(k) || { pid: c.product_id || '', kind: c.state, cups: n0(c.cups), ings: [] };
    g.cups = Math.max(g.cups, n0(c.cups));
    g.ings.push({ name: r.name.toLowerCase(), net: n0(c.net_qty) });
    cupMap.set(k, g);
  }));
  for (const c of saved) for (const [kind, n] of [['ly_tuoi', c.fresh], ['ly_dong', c.frozen]] as [string, number][]) if (n || (kind === 'ly_tuoi' && !c.frozen)) cupMap.set(`${c.product_id}|${kind}`, { pid: c.product_id, kind, cups: n, ings: [] });
  const cupGroups = [...cupMap.values()];
  const nCups = cupGroups.reduce((a, g) => a + g.cups, 0);
  const group = (main: boolean, label: string) => {
    const list = rows.filter((r) => r.main === main);
    if (!list.length) return null;
    return (
      <section className="card tight">
        <div className="xs muted strong" style={{ padding: '12px 0 4px', letterSpacing: 0.4, textTransform: 'uppercase' }}>{label}</div>
        {list.map((r) => {
          const old = !r.parts.length; // bản ghi trước 0181: chỉ có tổng cân, tổng bì
          const has = r.own.length > 0 || (old && n0(r.net_qty) > 0);
          const total = old ? n0(r.net_qty) : r.own.reduce((a, x) => a + n0(x.net_qty), 0);
          const bySt = Object.entries(r.own.reduce<Record<string, number>>((m, x) => ({ ...m, [x.state]: (m[x.state] || 0) + n0(x.net_qty) }), {}));
          const isOpen = open === r.ingredient_id;
          return (
            <div key={r.ingredient_id} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
              <button type="button" className="row" style={{ gap: 8, border: 0, background: 'transparent', padding: 0, font: 'inherit', color: 'inherit', textAlign: 'left', cursor: has ? 'pointer' : 'default' }}
                disabled={!has} onClick={() => setOpen(isOpen ? null : r.ingredient_id)}>
                <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="strong">{r.name}</span>
                  {r.estimated && <span className="xs muted">Bỏ qua, app tự tính{n0(r.expected_qty) < 0 ? `, sổ đang âm ${f1(-n0(r.expected_qty))} ${r.unit} gốc` : ''}</span>}
                  {bySt.length > 0 && <span className="xs muted">{bySt.map(([s, v]) => `${PART_LABEL[s] || s} ${f1(v)} ${r.unit}`).join(' · ')}</span>}
                </span>
                {has ? <strong className="num">{r.estimated ? '≈ ' : ''}{f1(total)} {r.unit}</strong> : <span className="badge muted">Hết</span>}
                {has && <Icon name="chev" size={16} style={{ color: 'var(--ink-muted)', transform: isOpen ? 'rotate(-90deg)' : 'rotate(90deg)' }} />}
              </button>
              {isOpen && (old ? (
                <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--bg-200)' }} className="xs muted">Cân cả bì {f1(n0(r.gross_qty))} {r.unit} − bì {f1(n0(r.tare_qty))} {r.unit} = {f1(n0(r.net_qty))} {r.unit}</div>
              ) : r.own.map((x, i) => (
                <div key={i} style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--bg-200)', display: 'grid', gap: 2 }}>
                  <div className="row between small"><b>{PART_LABEL[x.state] || x.state}</b><span className="num strong">{f1(n0(x.net_qty))} {r.unit}</span></div>
                  <span className="xs muted">{x.box_label ? `${x.box_label} (${f1(n0(x.tare_each))} g) × ${n0(x.box_count)} hộp · ` : ''}cân cả hộp {f1(n0(x.gross_qty))} {r.unit}{n0(x.tare_each) ? ` − bì ${f1(n0(x.tare_each) * n0(x.box_count))} g` : ''}</span>
                </div>
              )))}
            </div>
          );
        })}
      </section>
    );
  };
  return (
    <>
      <div className="seg">
        <button type="button" className={tab === 0 ? 'on' : ''} style={{ fontSize: 13 }} onClick={() => setTab(0)}>Từng nguyên liệu · {t.withQty}/{rows.length}</button>
        <button type="button" className={tab === 1 ? 'on' : ''} style={{ fontSize: 13 }} onClick={() => setTab(1)}>Chia theo ly · {nCups} ly</button>
      </div>
      {tab === 0 ? (
        <>
          <span className="xs muted">Chạm một loại có số để xem từng hộp đã cân. "Hết" là lúc ghi không còn loại đó.</span>
          {group(true, 'Hạt, nguyên liệu chính')}
          {group(false, 'Bột, đường, syrup')}
        </>
      ) : cupGroups.length === 0 ? (
        <section className="card"><span className="small muted">Không có phần đong sẵn theo ly.</span></section>
      ) : (
        <section className="card tight">
          {cupGroups.map((g) => {
            const pr = products.find((x) => x.id === g.pid);
            return (
              <div key={`${g.pid}|${g.kind}`} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                <div className="row" style={{ gap: 10 }}>
                  <Bottle color={colorOf(g.pid)} size={28} />
                  <span className="grow" style={{ display: 'flex', flexDirection: 'column' }}><span className="strong">{nameOf(g.pid)}</span>{pr?.recipe_label && <span className="xs muted">{pr.recipe_label}</span>}</span>
                  <span className={`badge ${g.kind === 'ly_dong' ? 'info' : 'ok'}`}>{g.kind === 'ly_dong' ? 'Cấp đông' : 'Sẵn dùng'}</span>
                  <strong className="num">{g.cups} ly</strong>
                </div>
                {g.ings.length > 0 && <span className="xs muted">= {g.ings.map((x) => `${f1(x.net)} g ${x.name}`).join(' · ')} (sẵn dùng)</span>}
              </div>
            );
          })}
        </section>
      )}
    </>
  );
}

function CheckView({ skipped, rows, saved, nameOf }: { skipped: boolean; rows: WRow[]; saved: SavedCup[]; nameOf: (pid: string) => string }) {
  if (!rows.length) return <section className="card"><span className="small muted">{skipped ? 'Ngày này không kiểm nguyên liệu tồn nên không có đối chiếu.' : 'Ngày này không có bước cân nên không có đối chiếu.'}</span></section>;
  const shown = rows.filter((r) => r.over || n0(r.net_qty) || n0(r.expected_qty));
  const list = [...shown.filter((r) => r.over), ...shown.filter((r) => !r.over)];
  const zero = rows.length - shown.length;
  const nOk = shown.filter((r) => !r.over && !r.baseline).length, nBase = shown.filter((r) => r.baseline).length;
  return (
    <>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className="badge ok">{nOk} trong mức</span>
        <span className="badge danger">{rows.filter((r) => r.over).length} vượt mức</span>
        {nBase > 0 && <span className="badge muted">{nBase} số khởi đầu</span>}
        {zero > 0 && <span className="badge muted">{zero} loại 0, lẽ ra 0</span>}
      </div>
      {saved.length > 0 && (
        <section className="card" style={{ gap: 0, paddingBottom: 6 }}><strong style={{ paddingBottom: 6 }}>Ly chia sẵn</strong>
          {[...saved].sort((a, b) => b.short_qty - a.short_qty).map((c) => (
            <div key={c.product_id} className="row between small" style={{ borderTop: '1px solid var(--border)', padding: '7px 0', gap: 8 }}><span style={{ display: 'flex', flexDirection: 'column' }}><b>{nameOf(c.product_id)}</b><span className="xs muted">Đếm được {c.fresh + c.frozen} ly{c.left_qty ? `, cộng ${c.left_qty} chai tồn` : ''} · lẽ ra còn {c.expected_qty} ly{c.reason ? ` · ${c.reason}` : ''}</span></span>
              <strong style={{ whiteSpace: 'nowrap', color: c.short_qty ? 'var(--danger)' : c.extra_qty ? undefined : 'var(--ok)' }}>{c.short_qty ? `thiếu ${c.short_qty} ly` : c.extra_qty ? `dư ${c.extra_qty} ly` : 'khớp'}</strong></div>))}
        </section>
      )}
      {list.map((r) => {
        const ps = r.parts.filter((x) => x.state !== 'het');
        const d = n0(r.diff_qty);
        return (
          <section key={r.ingredient_id} className="card" style={{ gap: 4, border: r.over ? '1.5px solid var(--danger)' : undefined }}>
            <div className="row between"><strong>{r.name}</strong>{r.over ? <span className="badge danger">{d > 0 ? 'Thừa' : 'Thiếu'}, vượt mức</span> : r.baseline ? <span className="badge muted">Số khởi đầu</span> : r.estimated ? <span className="badge muted">Ước tính</span> : <span className="badge ok">Trong mức</span>}</div>
            {!r.parts.length && <div className="row between small"><span>Cân được</span><span className="num">{f1(n0(r.net_qty))} {r.unit}</span></div>}
            {r.parts.length > 0 && ps.length === 0 && <div className="row between small"><span>Cân được</span><span className="num">0 {r.unit} · đã dùng hết</span></div>}
            {ps.map((x, i) => {
              const ratio = n0(x.raw_qty) ? n0(x.net_qty) / n0(x.raw_qty) : 1;
              return <div key={i} className="row between small"><span>{PART_LABEL[x.state] || x.state}{Math.abs(ratio - 1) > 0.005 ? ` ${f1(n0(x.net_qty))} g ÷ ${(Math.round(ratio * 100) / 100).toLocaleString('vi-VN')}` : ''}</span><span className="num">{f1(n0(x.raw_qty))} {r.unit}</span></div>;
            })}
            <div className="row between small" style={{ borderTop: '1px solid var(--border)', paddingTop: 4 }}><b>Tổng quy gốc</b><b className="num">{f1(n0(r.net_qty))} {r.unit}</b></div>
            <div className="row between small"><span>Lẽ ra còn</span><span className="num">{f1(n0(r.expected_qty))} {r.unit}</span></div>
            <div className="row between small"><span>Lệch</span><strong className="num" style={{ color: r.over ? 'var(--danger)' : r.baseline ? undefined : 'var(--ok)' }}>{r.baseline ? 'không tính, kho vừa đặt về 0' : d === 0 ? 'khớp' : `${d > 0 ? 'thừa' : 'thiếu'} ${f1(Math.abs(d))} ${r.unit}`}</strong></div>
            <span className="xs muted">Mức cho qua lúc đó: {f1(n0(r.limit_qty))} {r.unit} ({r.since_date ? `từ ${ddmm(r.since_date)}` : 'hôm đó'} dùng {f1(n0(r.used_qty))} {r.unit} gốc).</span>
            {(r.reason || r.note) && !r.baseline && <span className="small"><b>Lý do</b> · {[r.reason, r.note].filter(Boolean).join(' · ')}</span>}
          </section>
        );
      })}
    </>
  );
}

function CashView(p: Props) {
  // Số lúc lưu: snap giữ số trước khi chủ sửa lịch sử tiền mặt (0173)
  const ex = { ...p.ex, ...(p.ex.snap || {}) };
  if (ex.cash_counted_vnd == null) return <section className="card"><span className="small muted">Lúc ghi không kiểm tiền.</span></section>;
  const open = n0(ex.cash_open_vnd), given = n0(ex.cash_given_vnd), givenOpen = n0(ex.cash_given_open_vnd), taken = n0(ex.cash_taken_vnd), spent = n0(ex.shift_expense_vnd), sold = n0(ex.expected_cash_vnd), old = n0(ex.cash_old_vnd);
  const expected = open + given - taken - spent + sold;
  const diff = n0(ex.cash_counted_vnd) - expected;
  const big = Math.abs(diff) > p.ignoreVnd;
  const word = !diff ? 'KHỚP' : `${diff < 0 ? 'THIẾU' : 'THỪA'} ${vnd(Math.abs(diff))}${big ? '' : ' · bỏ qua'}`;
  const rows: [string, string][] = [['Tiền két đầu ca', vnd(open)], ...(given ? [['Chủ giao tiền mặt trong ca', `+ ${vnd(given)}`] as [string, string]] : []), ['Chi từ két', `− ${vnd(spent)}`], ['Bán tiền mặt theo đơn', `+ ${vnd(sold - old)}`], ...(old ? [['Thu tiền đơn ngày trước', `+ ${vnd(old)}`] as [string, string]] : []), ...(taken ? [['Giao chủ trong ca', `− ${vnd(taken)}`] as [string, string]] : [])];
  const line = (a: ReactNode, b: ReactNode, k: number) => <div key={k} className="row between small"><span>{a}</span><span className="num">{b}</span></div>;
  return (
    <>
      <section className="card">
        <div className="h2">Tiền đã giao chủ hôm đó</div>
        {taken ? <span className="small">Giao chủ trong ca trước lúc đếm: <b className="num">{vnd(taken)}</b></span> : <span className="small muted">Không có lần giao nào trước lúc đếm.</span>}
      </section>
      <section className="card">
        <div className="h2">Đếm tiền còn trong hộp</div>
        <span className="small strong">Tổng tiền mặt trong hộp</span>
        <div className="num" style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--bg-200)', fontSize: 20, fontWeight: 700 }}>{vnd(n0(ex.cash_counted_vnd))}</div>
      </section>
      <section className="card">
        <div style={{ textAlign: 'center', borderRadius: 10, padding: '5px 8px', fontWeight: 800, fontSize: 17, background: big ? '#fbe9e7' : diff ? '#fff4e0' : '#e6f2ea', color: big ? 'var(--danger)' : diff ? 'var(--warn)' : 'var(--ink-brand)' }}>{word}</div>
        {!!diff && !big && <span className="xs" style={{ color: 'var(--warn)' }}>Lệch không quá {vnd(p.ignoreVnd)} nên bỏ qua, không cần lý do.</span>}
        {rows.map(([a, b], i) => (
          <div key={a} style={{ display: 'contents' }}>
            {line(`${i + 1}. ${a}`, b, i)}
            {i === 0 && givenOpen > 0 && <div className="row between xs muted" style={{ paddingLeft: 14 }}><span>gồm chủ giao</span><span className="num">{vnd(givenOpen)}</span></div>}
          </div>
        ))}
        <div className="row between" style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}><strong>Lẽ ra trong hộp</strong><strong className="num">{vnd(expected)}</strong></div>
        <div className="row between"><strong>Đếm được</strong><strong className="num">{vnd(n0(ex.cash_counted_vnd))}</strong></div>
        <TopupRows counted={n0(ex.cash_counted_vnd)} topup={ex.cash_topup_vnd} />
        {ex.cash_diff_reason && <span className="xs muted">Lý do lệch: {ex.cash_diff_reason}{ex.money_note ? ` · ${ex.money_note}` : ''}</span>}
        {!ex.cash_diff_reason && ex.money_note && <span className="xs muted">Ghi chú: {ex.money_note}</span>}
        {p.ex.fix && <span className="xs muted">Sau lúc đếm chủ đã sửa lịch sử tiền mặt. Kết quả sau khi sửa xem ở màn tổng hợp.</span>}
      </section>
      <section className="card">
        <strong>Chuyển khoản (chỉ ghi ra)</strong>
        <div className="row between small"><span>Theo đơn chuyển khoản</span><span className="num">{vnd(n0(ex.expected_transfer_vnd))}</span></div>
      </section>
      <section className="card">
        <div className="h2">Sau lúc đếm</div>
        {p.after && (p.after.items.length > 0 || p.after.unpaid_at_count.n > 0 || p.after.unpaid_now.n > 0) ? (
          <>
            <UnpaidAtCount a={p.after} date={p.date} />
            <AfterCountPart a={p.after} date={p.date} outAt={p.outAt} />
          </>
        ) : <span className="small muted">Không có đơn bán mới, hủy hay sửa đơn nào sau {timeHM(p.at)}.</span>}
      </section>
    </>
  );
}
