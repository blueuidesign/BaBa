import { useEffect, useMemo, useState } from 'react';
import type { Ingredient } from '../lib/app';
import { num, unitLabel, vnd } from '../lib/format';
import { fetchWeighBoxes, type WeighBox } from '../lib/weigh';
import type { CupStock } from '../lib/stockOverview';
import { unitCost } from '../lib/waste';
import { Icon } from './ui';

/**
 * Bảng "Hủy hàng hỏng": bước 4 của Ghi cuối ngày và màn Hủy hàng hỏng của chủ cơ sở (Z16 bản 2 07/12, HH01–HH06 08/12/2026).
 * Ba tab trong một trang: Sẵn dùng · Gốc · Vật tư. Lý do chọn theo từng dòng, ô chi tiết tùy chọn mở bằng nút nhỏ.
 * Từ 0214 (Tùng 24/12): tab Sẵn dùng chỉ có hàng dùng được ngay, trừ thẳng kho sẵn dùng; hàng gốc và sơ chế ở tab Gốc, không trừ 1 g nấu = 1 g gốc nữa. Lưu cùng bản cuối ngày (fn_post_day_end, khóa "damage").
 */
/** 0136 (KH11): ở bếp có thêm soaked (đã ngâm), cookeditem (mặt hàng đã nấu, trừ thẳng kho đã nấu), frozen (cấp đông) */
export type DamageKind = 'cooked' | 'raw' | 'pack' | 'soaked' | 'cookeditem' | 'frozen' | /** 0207: ly chia sẵn, tính theo ly */ 'cup';
/** Một lần cân của dòng hủy (0188, HH11–HH15): hộp, khối lượng một hộp, số hộp, tổng cân cả hộp. box = id hộp, 'bag' (túi), 'custom' (tự gõ) hoặc '' (chưa chọn). */
export type DamagePart = { box: string; boxLabel?: string; tare: string; n: number; gross: string };
/** Dòng hủy. Có parts thì qty = cộng các lần cân hợp lệ (tổng cân − hộp × số hộp). */
export type DamageLine = { qty: number; reason: string | null; note?: string; parts?: DamagePart[] };
/** Khóa = `${loại}:${ingredient_id}`, để cùng một nguyên liệu ghi được cả đã nấu và gốc */
export type Damage = Record<string, DamageLine>;
export const damageKey = (kind: DamageKind, id: string) => `${kind}:${id}`;
export const parseDamageKey = (k: string) => {
  const [kind, id] = k.split(':');
  return { kind: kind as DamageKind, id };
};

/** Lý do nguyên liệu (đã nấu và gốc), Tùng 07/12. Mã khớp check constraint 0077 */
export const ING_REASONS: [string, string][] = [['qua_han', 'Quá hạn'], ['hong', 'Hỏng'], ['roi_vai', 'Đổ/rơi']];
/** Lý do vật tư (0074), Tùng 07/12 giữ nguyên. "Khác" chỉ có ở vật tư */
export const PACK_REASONS: [string, string][] = [
  ['vo_nut', 'Vỡ, nứt'], ['mop_meo', 'Móp, méo'], ['ban', 'Bẩn'], ['uot', 'Ướt'], ['nap_hong', 'Nắp hỏng'], ['khac', 'Khác']
];
/** Nhãn của mọi mã lý do, gồm mã cũ của 0071 để phiếu cũ vẫn đọc được */
const OLD_REASONS: [string, string][] = [
  ['heo_dap', 'Héo, dập'], ['thoi_hong', 'Thối, hỏng'], ['moc', 'Mốc'], ['mot_sau', 'Mọt, sâu'], ['am', 'Ẩm'], ['roi_vai', 'Đổ, rơi vãi']
];
const LABELS: Record<string, string> = Object.fromEntries([...OLD_REASONS, ...PACK_REASONS, ...ING_REASONS]);
export const reasonLabel = (c: string | null | undefined) => (c && LABELS[c]) || c || '';
export const damageReasonLabel = (c: string | null | undefined) => (c && LABELS[c]) || 'chưa chọn lý do';

// Vật tư hiện trên cùng: chai, ly (Tùng 07/12: quan trọng nhất là chai, ly). Vật tư còn lại nằm trong "Vật tư khác".
// Nguyên liệu: hiện tất cả, theo thứ tự danh mục (Tùng 07/12: tất cả nguyên liệu, gồm cả các loại hạt).
const PACK_TOP = ['chai_330', 'ly_giay'];
const GRAM_STEP = 50;
const GRAM_FIRST = 100;

/** Mặt hàng ở một dạng đã chế biến (đã ngâm, đã nấu, cấp đông), không phải hàng gốc. */
export const isTwin = (i: { cooked_of?: string | null; soaked_of?: string | null; frozen_of?: string | null } | undefined) => !!(i?.cooked_of || i?.soaked_of || i?.frozen_of);
export const isPack = (i: Ingredient | undefined) => i?.grp === 'packaging';
const numOf = (s: string | undefined) => { const n = Number((s || '').trim().replace(',', '.')); return (s || '').trim() !== '' && Number.isFinite(n) ? n : NaN; };
const r1 = (n: number) => Math.round(n * 10) / 10;
/** Số gam bỏ đi của một lần cân; null nếu chưa gõ hoặc sai (nhẹ hơn hộp, chưa chọn hộp). */
export function partNet(p: DamagePart): number | null {
  const g = numOf(p.gross); const t = p.box === 'bag' ? 0 : numOf(p.tare);
  if (!p.box || !Number.isFinite(g) || g < 0 || !Number.isFinite(t) || t < 0 || p.n < 1) return null;
  const v = r1(g - t * p.n);
  return v >= 0 ? v : null;
}
/** Lần cân đã gõ số nhưng nhẹ hơn hộp. */
export const partLight = (p: DamagePart) => { const g = numOf(p.gross), t = numOf(p.tare); return p.box !== 'bag' && Number.isFinite(g) && Number.isFinite(t) && g - t * p.n < 0; };
export const partsQty = (ps: DamagePart[]) => r1(ps.reduce((a, p) => a + (partNet(p) ?? 0), 0));
/** Dòng có lần cân chưa xong hoặc sai thì chưa cho đi tiếp (H5). */
export const lineUnweighed = (l: DamageLine) => !!l.parts && (l.parts.length === 0 || l.parts.some((p) => partNet(p) == null));
export const damageCount = (d: Damage) => {
  const keys = Object.keys(d).filter((k) => d[k].qty > 0 || d[k].parts);
  const n = (kind: DamageKind) => keys.filter((k) => parseDamageKey(k).kind === kind).length;
  return { cooked: n('cooked'), raw: n('raw'), pack: n('pack'), soaked: n('soaked'), cookeditem: n('cookeditem'), frozen: n('frozen'), cup: n('cup'), total: keys.length,
    missing: keys.filter((k) => !d[k].reason).length, unweighed: keys.filter((k) => lineUnweighed(d[k])) };
};
/** Mã ngắn của hộp: "P3 · Hộp inox" → "P3"; túi → "Túi"; tự gõ → "hộp 140 g". */
const boxCode = (p: { box?: string; boxLabel?: string | null; tare: string | number }) =>
  p.box === 'bag' || (!p.boxLabel && !Number(p.tare)) ? 'Túi' : p.boxLabel && p.box !== 'custom' && p.boxLabel !== 'Tùy chọn' ? p.boxLabel.split(' · ')[0] : `hộp ${num(Number(p.tare), 1)} g`;
/** Chữ tóm tắt các lần cân: "P3 cân 265,8 g + 2 × P1 cân 112,6 g". Dùng cả cho số đã lưu (0188 waste_record_parts). */
export function partsText(ps: { box?: string; boxLabel?: string | null; tare: string | number; n: number; gross: string | number }[], unit = 'g') {
  return ps.map((p) => { const g = `${num(Number(String(p.gross).replace(',', '.')), 1)} ${unit}`; const c = boxCode(p);
    return c === 'Túi' ? `túi nilon ${g}` : `${p.n > 1 ? `${p.n} × ` : ''}${c} cân ${g}`; }).join(' + ');
}
/** Đọc lần cân đã lưu (waste_record_parts) thành DamagePart để sửa lại bản ghi. */
export const partFromDb = (x: { box_id: string | null; box_label: string | null; tare_each: number; box_count: number; gross_qty: number }): DamagePart => ({
  box: x.box_id || (Number(x.tare_each) ? 'custom' : 'bag'), boxLabel: x.box_label || undefined, tare: String(Number(x.tare_each)), n: x.box_count, gross: String(Number(x.gross_qty))
});

/** App nhớ hộp và số hộp của từng loại trên máy này (HH11). */
const BOX_KEY = 'baba.damage.box';
type Remember = Record<string, { box: string; label?: string; tare: string; n: number }>;
const loadBox = (): Remember => { try { return JSON.parse(localStorage.getItem(BOX_KEY) || '{}'); } catch { return {}; } };
const saveBox = (k: string, v: Remember[string]) => { try { localStorage.setItem(BOX_KEY, JSON.stringify({ ...loadBox(), [k]: v })); } catch { /* máy không cho lưu thì lần sau chọn lại */ } };
const f1 = (n: number) => r1(n).toLocaleString('vi-VN');

function MiniStep({ v, set, label }: { v: number; set: (n: number) => void; label: string }) {
  return (
    <span className="row" style={{ gap: 0, height: 38, background: '#fff', border: '1px solid var(--brand)', borderRadius: 10 }}>
      <button type="button" aria-label={`Bớt một hộp ${label}`} onClick={() => set(Math.max(1, v - 1))} style={{ width: 30, height: 36, border: 0, background: 'none', fontSize: 18, color: 'var(--ink-muted)', cursor: 'pointer' }}>−</button>
      <span className="num strong" style={{ width: 22, textAlign: 'center', fontSize: 15 }}>{v}</span>
      <button type="button" aria-label={`Thêm một hộp ${label}`} onClick={() => set(v + 1)} style={{ width: 30, height: 36, border: 0, background: 'none', fontSize: 18, color: 'var(--ink-brand)', cursor: 'pointer' }}>+</button>
    </span>
  );
}

/** Một lần cân: Hộp · Số hộp · Tổng cân cả hộp → số gam bỏ đi (giống bước Cân nguyên liệu, KT01). */
function PartRow({ p, boxes, unit, name, onSet, onRemove }: { p: DamagePart; boxes: WeighBox[]; unit: string; name: string; onSet: (p: DamagePart) => void; onRemove?: () => void }) {
  const net = partNet(p);
  const light = partLight(p);
  const g = numOf(p.gross);
  const fits = light ? boxes.filter((b) => b.tare_g * p.n <= g).sort((a, b) => b.tare_g - a.tare_g).slice(0, 3).map((b) => b.name.split(' · ')[0]) : [];
  const t = numOf(p.tare);
  return (
    <div style={{ marginTop: 6, padding: 10, borderRadius: 12, background: 'var(--bg-200)', display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 8, minWidth: 0 }}>
      <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
        <label className="xs muted" style={{ flex: 1, minWidth: 0 }}>Hộp
          <select className="input sm" style={{ width: '100%', background: '#fff' }} value={p.box} aria-label={`Hộp đựng ${name}`}
            onChange={(e) => { const v = e.target.value; const b = boxes.find((x) => x.id === v);
              onSet({ ...p, box: v, boxLabel: b ? b.name : v === 'bag' ? 'Túi nilon' : v === 'custom' ? 'Tùy chọn' : undefined, tare: v === 'bag' ? '0' : b ? String(b.tare_g) : v === 'custom' ? '' : p.tare }); }}>
            {p.box === '' && <option value="">Chọn hộp</option>}
            {boxes.map((b) => <option key={b.id} value={b.id}>{b.name} ({f1(b.tare_g)}g)</option>)}
            <option value="bag">0g - Túi nilon</option>
            <option value="custom">Tùy chọn (gõ số gam)</option>
          </select></label>
        {p.box === 'custom' && <label className="xs muted" style={{ width: 76 }}>Hộp nặng (g)
          <input className="input sm num" inputMode="decimal" style={{ background: '#fff' }} value={p.tare} onChange={(e) => onSet({ ...p, tare: e.target.value })} /></label>}
        {p.box !== 'bag' && <label className="xs muted" style={{ display: 'flex', flexDirection: 'column' }}>Số hộp<MiniStep v={p.n} label={name} set={(n) => onSet({ ...p, n })} /></label>}
      </div>
      <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
        <label className="xs muted" style={{ flex: 1, minWidth: 0 }}>{p.box === 'bag' ? `Số ${unit} bỏ đi` : `Tổng cân cả hộp (${unit})`}
          <input className="input sm num" inputMode="decimal" placeholder={p.box === 'bag' ? 'Gõ số gam' : 'Đặt lên cân rồi gõ số'} aria-label={`Tổng cân ${name}`}
            style={{ background: '#fff', borderColor: light ? 'var(--danger)' : undefined }} value={p.gross} onChange={(e) => onSet({ ...p, gross: e.target.value })} /></label>
        <span style={{ flex: '0 0 84px', textAlign: 'right', paddingBottom: 4, display: 'flex', flexDirection: 'column' }}>
          <strong className="num" style={{ color: net != null ? 'var(--danger)' : light ? 'var(--danger)' : 'var(--ink-muted)' }}>{net != null ? `= ${f1(net)} ${unit}` : light ? 'chưa đúng' : '—'}</strong>
          {p.box !== 'bag' && Number.isFinite(t) && t > 0 && <span className="xs muted" style={{ whiteSpace: 'nowrap' }}>trừ hộp {f1(t * p.n)} g</span>}
        </span>
      </div>
      {light && <span className="xs" style={{ color: 'var(--danger)' }}>Số cân ({f1(g)} g) nhẹ hơn {p.n > 1 ? `${p.n} hộp` : 'hộp'} ({f1(t * p.n)} g). Có thể chọn nhầm hộp{fits.length ? `: hộp nhỏ hơn là ${fits.join(', ')}` : ''}. Kiểm lại hộp hoặc số cân.</span>}
      {!p.box && <span className="xs muted">Chọn hộp đang đựng hàng hỏng. Không có hộp thì chọn 0g - Túi nilon.</span>}
      {onRemove && <button type="button" className="xs" style={{ border: 0, background: 'none', color: 'var(--danger)', cursor: 'pointer', padding: 0, justifySelf: 'end' }} onClick={onRemove}>Bỏ lần cân này</button>}
    </div>
  );
}

/**
 * Nút "✎ Chi tiết" và ô ghi chú của một dòng (Tùng 07/12: tùy chọn, không hiện sẵn, không làm cao thêm).
 * Trả về [nút đặt cuối hàng lý do, phần hiện dưới hàng lý do khi đang gõ hoặc đã có chữ].
 */
export function useNote(note: string | undefined, setNote: (v: string) => void, label: string) {
  const [open, setOpen] = useState(false);
  const has = !!note?.trim();
  const btn = (
    <button type="button" className="dm-note-btn" aria-expanded={open} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)}>
      ✎ {has ? '1 ghi chú' : 'Chi tiết'}
    </button>
  );
  const body = open ? (
    <div className="dm-note">
      <input autoFocus aria-label={`Chi tiết ${label}`} placeholder="Ghi thêm chi tiết (không bắt buộc)" value={note || ''} maxLength={200}
        onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(false); }} onBlur={() => setOpen(false)} />
      <button type="button" aria-label="Xóa ghi chú" onMouseDown={(e) => e.preventDefault()} onClick={() => { setNote(''); setOpen(false); }}>
        <Icon name="x" size={16} />
      </button>
    </div>
  ) : has ? (
    <button type="button" className="dm-note-text" onClick={() => setOpen(true)}>“{note!.trim()}”</button>
  ) : null;
  return [btn, body] as const;
}

/** Dòng cân theo hộp (0188, HH11–HH14): bấm Thêm mở các lần cân, bấm tên để thu gọn hoặc mở lại. */
function BoxRow({ i, kind, line, stock, cost, boxes, open, setOpen, onSet }: {
  i: Ingredient; kind: DamageKind; line: DamageLine | undefined; stock: number | undefined; cost: number | undefined; boxes: WeighBox[];
  open: boolean; setOpen: (o: boolean) => void; onSet: (l: DamageLine | null) => void;
}) {
  const u = unitLabel(i.unit);
  const memKey = `${kind}:${i.id}`;
  const newPart = (): DamagePart => { const m = loadBox()[memKey]; const ok = m && (m.box === 'bag' || m.box === 'custom' || boxes.some((b) => b.id === m.box));
    return ok ? { box: m!.box, boxLabel: m!.label, tare: m!.tare, n: m!.n || 1, gross: '' } : { box: '', tare: '', n: 1, gross: '' }; };
  const [noteBtn, noteBody] = useNote(line?.note, (v) => line && onSet({ ...line, note: v }), i.name);
  const parts = line?.parts || [];
  const setParts = (ps: DamagePart[]) => line && onSet({ ...line, parts: ps, qty: partsQty(ps) });
  const setPart = (k: number, p: DamagePart) => {
    const ps = parts.map((x, j) => (j === k ? p : x));
    if (p.box !== parts[k].box || p.tare !== parts[k].tare || p.n !== parts[k].n) saveBox(memKey, { box: p.box, label: p.boxLabel, tare: p.tare, n: p.n });
    setParts(ps);
  };
  const ok = !!line && line.qty > 0 && !lineUnweighed(line);
  const sum = line ? partsText(parts.filter((p) => partNet(p) != null).map((p) => ({ ...p })), u) : '';
  return (
    <div className="dm-row" style={{ paddingBottom: line ? 10 : 8 }}>
      <div className="row" style={{ gap: 8, minHeight: 48, cursor: line ? 'pointer' : undefined }} onClick={() => line && setOpen(!open)}>
        <span className="grow" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span className="strong">{i.name}</span>
          {stock != null && <span className="xs muted">tồn {num(stock)} {u}{kind === 'cooked' && Number(i.cook_ratio ?? 1) !== 1 && !isTwin(i) ? ' gốc' : ''}</span>}
          {line && !open && line.qty > 0 && <span className="xs muted">{sum} · {line.reason ? reasonLabel(line.reason) : 'chưa chọn lý do'}</span>}
        </span>
        {line ? (
          <span className="row" style={{ gap: 8, flexShrink: 0 }}>
            <strong className="num" style={{ color: ok || parts.some(partLight) ? 'var(--danger)' : 'var(--ink-muted)', fontWeight: ok ? 700 : 400 }}>{ok ? `${f1(line.qty)} ${u}` : parts.some(partLight) ? 'chưa đúng' : 'chưa cân'}</strong>
            <Icon name="chev" size={16} style={{ color: 'var(--ink-muted)', transform: open ? 'rotate(-90deg)' : 'rotate(90deg)' }} />
          </span>
        ) : (
          <button type="button" className="btn secondary sm" onClick={() => { onSet({ qty: 0, reason: null, parts: [newPart()] }); setOpen(true); }}>
            <Icon name="plus" size={16} sw={2.4} /> Thêm
          </button>
        )}
      </div>
      {line && open && (
        <>
          {parts.map((p, k) => <PartRow key={k} p={p} boxes={boxes} unit={u} name={i.name} onSet={(x) => setPart(k, x)} onRemove={parts.length > 1 ? () => setParts(parts.filter((_, j) => j !== k)) : undefined} />)}
          <div className="row between" style={{ padding: '8px 0 4px' }}>
            <button type="button" className="small strong" style={{ border: 0, background: 'none', color: 'var(--ink-brand)', cursor: 'pointer', padding: 0 }} onClick={() => setParts([...parts, newPart()])}>+ Cân thêm hộp</button>
            <button type="button" className="small" style={{ border: 0, background: 'none', color: 'var(--ink-muted)', cursor: 'pointer', padding: 0 }} onClick={() => { onSet(null); setOpen(false); }}>Bỏ dòng này</button>
          </div>
          <span className="xs muted" style={{ display: 'block', margin: '2px 0 4px' }}>Lý do</span>
          <div className="dm-chips" role="radiogroup" aria-label={`Lý do ${i.name} hỏng`}>
            {ING_REASONS.map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={line.reason === k} className={line.reason === k ? 'on' : ''} onClick={() => onSet({ ...line, reason: k })}>{l}</button>
            ))}
            {noteBtn}
          </div>
          {noteBody}
        </>
      )}
      {line && line.qty > 0 && cost != null && <div className="dm-cost">≈ {vnd(Math.round(line.qty * cost))}</div>}
    </div>
  );
}

function Row({ i, kind, line, stock, cost, onSet }: {
  i: Ingredient; kind: DamageKind; line: DamageLine | undefined; stock: number | undefined; cost: number | undefined; onSet: (l: DamageLine | null) => void;
}) {
  const p = kind === 'pack' || kind === 'cup';
  const step = p ? 1 : GRAM_STEP;
  const u = unitLabel(i.unit);
  const reasons = kind === 'pack' ? PACK_REASONS : ING_REASONS;
  const [noteBtn, noteBody] = useNote(line?.note, (v) => line && onSet({ ...line, note: v }), i.name);
  return (
    <div className="dm-row">
      <div className="row" style={{ gap: 8, minHeight: 48 }}>
        <span className="grow">
          <span className="strong">{i.name}</span>
          {kind !== 'pack' && stock != null && <span className="xs muted" style={{ display: 'block' }}>tồn {num(stock)} {u}</span>}
        </span>
        {line ? (
          <span className="bf-qty">
            <button type="button" aria-label={`Bớt ${step} ${u} ${i.name}`} onClick={() => onSet({ ...line, qty: line.qty - step })}>
              <Icon name="minus" size={18} sw={2.4} />
            </button>
            {p ? <span className="v" aria-live="polite">{line.qty}<small>{u}</small></span> : (
              <span className="v"><input inputMode="numeric" pattern="[0-9]*" aria-label={`Số ${u} ${i.name} hỏng`} value={line.qty || ''} maxLength={5}
                onFocus={(e) => e.currentTarget.select()} onChange={(e) => onSet({ ...line, qty: Number(e.target.value.replace(/\D/g, '')) || 0 })}
                style={{ width: 52, border: 0, background: 'transparent', textAlign: 'center', font: 'inherit', fontWeight: 700, outline: 0, padding: 0 }} /><small>{u}</small></span>
            )}
            <button type="button" aria-label={`Thêm ${step} ${u} ${i.name}`} onClick={() => onSet({ ...line, qty: line.qty + step })}>
              <Icon name="plus" size={18} sw={2.4} />
            </button>
          </span>
        ) : (
          <button type="button" className="btn secondary sm" onClick={() => onSet({ qty: p ? 1 : GRAM_FIRST, reason: null })}>
            <Icon name="plus" size={16} sw={2.4} /> Thêm
          </button>
        )}
      </div>
      {line && (
        <>
          <div className="dm-chips" role="radiogroup" aria-label={`Lý do ${i.name} hỏng`}>
            {reasons.map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={line.reason === k} className={line.reason === k ? 'on' : ''}
                onClick={() => onSet({ ...line, reason: k })}>{l}</button>
            ))}
            {noteBtn}
          </div>
          {noteBody}
          {cost != null && line.qty > 0 && <div className="dm-cost">≈ {vnd(Math.round(line.qty * cost))}</div>}
        </>
      )}
    </div>
  );
}

export default function DamageStep({ ingredients, onHand, value, onChange, costs, banner = true, kitchen = false, outletId, cups = [] }: {
  ingredients: Ingredient[];
  onHand: Record<string, number>;
  value: Damage;
  onChange: (d: Damage) => void;
  /** Giá chuẩn mỗi đơn vị gốc ở ngày hủy (0082): có thì mỗi dòng hiện tiền ước tính */
  costs?: Record<string, number>;
  /** Khung đỏ HỦY HÀNG HỎNG ở đầu (bước trong Ghi cuối ngày) */
  banner?: boolean;
  /** Bếp (Tùng 10/12 09:54, KH11): tab Khô · Đã ngâm · Đã nấu · Cấp đông · Vật tư, hủy thẳng đúng mặt hàng trong kho bếp */
  kitchen?: boolean;
  /** Có thì dòng gam cân theo hộp của chi nhánh (0188, H1, H4). Bếp chưa có danh sách hộp nên không truyền. */
  outletId?: string;
  /** Ly chia sẵn đang có (0207): có thì thêm tab Theo ly */
  cups?: CupStock[];
}) {
  const [tab, setTab] = useState<DamageKind>(kitchen ? 'raw' : 'cooked');
  const [boxes, setBoxes] = useState<WeighBox[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { if (outletId) fetchWeighBoxes(outletId).then(setBoxes).catch(() => setBoxes([])); }, [outletId]);
  const [morePack, setMorePack] = useState(false);
  const pack = useMemo(() => ingredients.filter((i) => i.grp === 'packaging'), [ingredients]);
  const ings = useMemo(() => ingredients.filter((i) => ['main', 'additive', 'made'].includes(i.grp) && (!kitchen || (!i.cooked_of && !i.soaked_of && !i.frozen_of))), [ingredients, kitchen]);
  // Chi nhánh (0214): tab Sẵn dùng = hàng đã chế biến xong và hàng dùng ngay không qua bếp; tab Gốc = hàng gốc, sơ chế.
  // Sơ chế, cấp đông chỉ hiện khi loại đó có dạng ấy, hoặc sổ còn. Dòng đã ghi (sửa bản cũ) luôn hiện ở tab cũ của nó.
  const branch = useMemo(() => {
    const by = Object.fromEntries(ingredients.map((i) => [i.id, i])), has = (kind: DamageKind, i: Ingredient) => !!value[damageKey(kind, i.id)];
    const named = (i: Ingredient): Ingredient => { const r = i.cooked_of ? by[i.cooked_of] : undefined; const src = r || (i.weigh_states?.includes('san') && !i.cooked_at_kitchen ? i : undefined); // thanh long: bán dạng đã gọt vỏ, sổ giữ số gốc
      return src ? { ...i, name: `${src.name.replace(/ khô$/, '')} ${src.ready_label || 'đã nấu'}` } : i; };
    const made = new Set(ingredients.filter((i) => i.cooked_of).map((i) => i.cooked_of));
    return {
      cooked: ings.filter((i) => has('cooked', i) || (i.cooked_of ? !!by[i.cooked_of] : i.frozen_of ? (onHand[i.id] || 0) > 0 : !i.soaked_of && !(i.cooked_at_kitchen && made.has(i.id)))).map(named),
      raw: ings.filter((i) => has('raw', i) || (!i.cooked_of && !i.frozen_of && (!i.soaked_of || (onHand[i.id] || 0) > 0 || !!by[i.soaked_of]?.weigh_states?.includes('ngam'))))
    };
  }, [ingredients, ings, onHand, value]);
  const twins = useMemo(() => ({
    soaked: ingredients.filter((i) => !!i.soaked_of), cookeditem: ingredients.filter((i) => !!i.cooked_of), frozen: ingredients.filter((i) => !!i.frozen_of)
  }), [ingredients]);
  const packTop = PACK_TOP.map((c) => pack.find((i) => i.code === c)).filter(Boolean) as Ingredient[];
  const packRest = pack.filter((i) => !packTop.includes(i));
  const c = damageCount(value);
  // Ly còn trên sổ, hoặc đang có dòng hủy (sửa bản đã lưu)
  const cupItems = cups.flatMap((x) => ([[x.fresh_id, x.fresh, 'sẵn dùng'], [x.frozen_id, x.frozen, 'cấp đông']] as [string | null, number, string][])
    .filter(([id, n]) => id && (n > 0 || value[damageKey('cup', id)])).map(([id, n, t]) => ({ item: { id: id!, name: `${x.name} · ${t}`, unit: 'ly', grp: 'made' } as Ingredient, n })));

  const set = (key: string, line: DamageLine | null) => {
    const next = { ...value };
    if (!line || (line.qty <= 0 && !line.parts)) delete next[key];
    else next[key] = line;
    onChange(next);
  };
  const row = (kind: DamageKind) => (i: Ingredient) => {
    const k = damageKey(kind, i.id);
    // Cân theo hộp: chi nhánh, loại tính gam, trừ vật tư (H1); dòng cũ gõ số (không có parts) vẫn hiện kiểu cũ để sửa
    if (outletId && kind !== 'pack' && i.unit === 'g' && (!value[k] || value[k].parts))
      return <BoxRow key={k} i={i} kind={kind} line={value[k]} stock={onHand[i.id]} cost={unitCost(kind, costs?.[i.id], i)} boxes={boxes} open={open === k} setOpen={(o) => setOpen(o ? k : null)} onSet={(l) => set(k, l)} />;
    return <Row key={k} i={i} kind={kind} line={value[k]} stock={onHand[i.id]} cost={unitCost(kind, costs?.[i.id], i)} onSet={(l) => set(k, l)} />;
  };
  const nRest = packRest.filter((i) => value[damageKey('pack', i.id)]).length;
  const cupTab: [DamageKind, string, number][] = cupItems.length ? [['cup', 'Theo ly', c.cup]] : [];
  const tabs: [DamageKind, string, number][] = kitchen
    ? [['raw', 'Gốc', c.raw], ['soaked', 'Sơ chế', c.soaked], ['cookeditem', 'Sẵn dùng', c.cookeditem], ['frozen', 'Cấp đông', c.frozen], ...cupTab, ['pack', 'Vật tư', c.pack]]
    : [['cooked', 'Sẵn dùng', c.cooked], ['raw', 'Gốc', c.raw], ...cupTab, ['pack', 'Vật tư', c.pack]];

  return (
    <>
      {banner && <div className="row" style={{ gap: 12, padding: '12px 14px', borderRadius: 'var(--radius-lg)', background: 'var(--danger-bg)' }}>
        <span style={{ width: 40, height: 40, borderRadius: 20, background: 'var(--danger)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name="warn" size={20} sw={2} />
        </span>
        <span style={{ display: 'flex', flexDirection: 'column' }}>
          <strong style={{ fontSize: 18, color: 'var(--danger)' }}>HỦY HÀNG HỎNG</strong>
          <span className="small">Thứ bỏ đi hôm nay. Không có thì bấm Tiếp.</span>
        </span>
      </div>}
      <div className="seg dm-tabs" role="tablist" aria-label="Loại hàng hỏng">
        {tabs.map(([k, l, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {l}{n > 0 && <span className="dm-badge">{n}</span>}
          </button>
        ))}
      </div>
      {tab === 'cooked' && (outletId
        ? <span className="xs muted">Bấm Thêm, chọn hộp và số hộp rồi đặt lên cân, gõ tổng cân cả hộp. App trừ hộp ra số gam bỏ đi. Không có hộp thì chọn <b>0g - Túi nilon</b> và gõ thẳng số gam.</span>
        : <span className="xs muted">Hàng dùng được ngay. Nhập đúng số gam bỏ đi.</span>)}
      {tab === 'raw' && <span className="xs muted">{outletId ? 'Hàng chưa dùng được ngay: hàng gốc và hàng mới ngâm, luộc.' : 'Nguyên liệu gốc, chưa ngâm, chưa nấu: hạt, đậu, trái cây, bột, đường…'}{outletId ? ' Cân cả hộp như tab Sẵn dùng.' : ''}</span>}
      {(tab === 'soaked' || tab === 'cookeditem' || tab === 'frozen') && <span className="xs muted">Trừ thẳng kho {tab === 'soaked' ? 'sơ chế' : tab === 'frozen' ? 'cấp đông' : 'sẵn dùng'} của bếp. Tiền tính theo giá hàng gốc và tỷ lệ của từng loại.</span>}
      {tab === 'cup' && <span className="xs muted">Ly bếp chia sẵn bị hỏng, chưa xay. Trừ thẳng số ly, không trừ nguyên liệu để chung.</span>}
      {tab === 'pack' && <span className="xs muted">Vật tư hỏng khi chưa đựng sữa. Chai có sữa phải đổ ghi ở Chai hủy của Ghi cuối ngày.</span>}
      <section className="card tight">
        {tab === 'cup' ? cupItems.map(({ item, n }) => <Row key={item.id} i={item} kind="cup" line={value[damageKey('cup', item.id)]} stock={n} cost={costs?.[item.id]} onSet={(l) => set(damageKey('cup', item.id), l && { ...l, qty: Math.min(l.qty, Math.max(n, value[damageKey('cup', item.id)]?.qty || 0)) })} />)
          : tab === 'soaked' || tab === 'cookeditem' || tab === 'frozen' ? (twins[tab].length ? twins[tab].map(row(tab)) : <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Chưa có mặt hàng loại này.</span>)
          : tab !== 'pack' ? (kitchen ? ings : branch[tab === 'raw' ? 'raw' : 'cooked']).map(row(tab)) : (
          <>
            {packTop.map(row('pack'))}
            {(morePack ? packRest : packRest.filter((i) => value[damageKey('pack', i.id)])).map(row('pack'))}
            {packRest.length > 0 && (
              <button type="button" className="dm-more" onClick={() => setMorePack((x) => !x)}>
                {morePack ? 'Thu gọn ▴' : `Vật tư khác${nRest ? ` · đang chọn ${nRest}` : ''} ▾`}
              </button>
            )}
          </>
        )}
      </section>
      {outletId && tab !== 'pack' && tab !== 'cup' && <span className="xs muted">App nhớ hộp của từng loại trên máy này, lần sau tự chọn sẵn. Danh sách hộp dùng chung với bước Cân nguyên liệu, chủ sửa ở Thiết lập.</span>}
    </>
  );
}
