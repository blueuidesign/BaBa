import { useMemo, useState } from 'react';
import type { Ingredient } from '../lib/app';
import { num, unitLabel, vnd } from '../lib/format';
import { Icon } from './ui';

/**
 * Bảng "Hủy hàng hỏng": bước 3 của Ghi cuối ngày và màn Hủy hàng hỏng của chủ cơ sở (Z16 bản 2 07/12, HH01–HH06 08/12/2026).
 * Ba tab trong một trang: Đã nấu · Gốc · Vật tư. Lý do chọn theo từng dòng, ô chi tiết tùy chọn mở bằng nút nhỏ.
 * Đã nấu nhập gam đã nấu, kho trừ tạm 1 g nấu = 1 g gốc (0077). Lưu cùng bản cuối ngày (fn_post_day_end, khóa "damage").
 */
/** 0136 (KH11): ở bếp có thêm soaked (đã ngâm), cookeditem (mặt hàng đã nấu, trừ thẳng kho đã nấu), frozen (cấp đông) */
export type DamageKind = 'cooked' | 'raw' | 'pack' | 'soaked' | 'cookeditem' | 'frozen';
export type DamageLine = { qty: number; reason: string | null; note?: string };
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

export const isPack = (i: Ingredient | undefined) => i?.grp === 'packaging';
export const damageCount = (d: Damage) => {
  const keys = Object.keys(d).filter((k) => d[k].qty > 0);
  const n = (kind: DamageKind) => keys.filter((k) => parseDamageKey(k).kind === kind).length;
  return { cooked: n('cooked'), raw: n('raw'), pack: n('pack'), soaked: n('soaked'), cookeditem: n('cookeditem'), frozen: n('frozen'), total: keys.length, missing: keys.filter((k) => !d[k].reason).length };
};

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

function Row({ i, kind, line, stock, cost, onSet }: {
  i: Ingredient; kind: DamageKind; line: DamageLine | undefined; stock: number | undefined; cost: number | undefined; onSet: (l: DamageLine | null) => void;
}) {
  const p = kind === 'pack';
  const step = p ? 1 : GRAM_STEP;
  const u = unitLabel(i.unit);
  const reasons = p ? PACK_REASONS : ING_REASONS;
  const [noteBtn, noteBody] = useNote(line?.note, (v) => line && onSet({ ...line, note: v }), i.name);
  return (
    <div className="dm-row">
      <div className="row" style={{ gap: 8, minHeight: 48 }}>
        <span className="grow">
          <span className="strong">{i.name}</span>
          {kind !== 'cooked' && kind !== 'pack' && stock != null && <span className="xs muted" style={{ display: 'block' }}>tồn {num(stock)} {u}</span>}
        </span>
        {line ? (
          <span className="bf-qty">
            <button type="button" aria-label={`Bớt ${step} ${u} ${i.name}`} onClick={() => onSet({ ...line, qty: line.qty - step })}>
              <Icon name="minus" size={18} sw={2.4} />
            </button>
            {p ? <span className="v" aria-live="polite">{line.qty}<small>{u}</small></span> : (
              <span className="v"><input inputMode="numeric" pattern="[0-9]*" aria-label={`Số ${u} ${i.name} ${kind === 'cooked' ? 'đã nấu ' : ''}hỏng`} value={line.qty || ''} maxLength={5}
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

export default function DamageStep({ ingredients, onHand, value, onChange, costs, banner = true, kitchen = false }: {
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
}) {
  const [tab, setTab] = useState<DamageKind>(kitchen ? 'raw' : 'cooked');
  const [morePack, setMorePack] = useState(false);
  const pack = useMemo(() => ingredients.filter((i) => i.grp === 'packaging'), [ingredients]);
  const ings = useMemo(() => ingredients.filter((i) => ['main', 'additive', 'made'].includes(i.grp) && (!kitchen || (!i.cooked_of && !i.soaked_of && !i.frozen_of))), [ingredients, kitchen]);
  const twins = useMemo(() => ({
    soaked: ingredients.filter((i) => !!i.soaked_of), cookeditem: ingredients.filter((i) => !!i.cooked_of), frozen: ingredients.filter((i) => !!i.frozen_of)
  }), [ingredients]);
  const packTop = PACK_TOP.map((c) => pack.find((i) => i.code === c)).filter(Boolean) as Ingredient[];
  const packRest = pack.filter((i) => !packTop.includes(i));
  const c = damageCount(value);

  const set = (key: string, line: DamageLine | null) => {
    const next = { ...value };
    if (!line || line.qty <= 0) delete next[key];
    else next[key] = line;
    onChange(next);
  };
  const row = (kind: DamageKind) => (i: Ingredient) => {
    const k = damageKey(kind, i.id);
    return <Row key={k} i={i} kind={kind} line={value[k]} stock={onHand[i.id]} cost={costs?.[i.id]} onSet={(l) => set(k, l)} />;
  };
  const nRest = packRest.filter((i) => value[damageKey('pack', i.id)]).length;
  const tabs: [DamageKind, string, number][] = kitchen
    ? [['raw', 'Gốc', c.raw], ['soaked', 'Sơ chế', c.soaked], ['cookeditem', 'Sẵn dùng', c.cookeditem], ['frozen', 'Cấp đông', c.frozen], ['pack', 'Vật tư', c.pack]]
    : [['cooked', 'Đã nấu', c.cooked], ['raw', 'Khô', c.raw], ['pack', 'Vật tư', c.pack]];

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
      {tab === 'cooked' && <span className="xs muted">Nhập số gam đã nấu. Trừ kho theo gam gốc, tạm tính 1 g nấu = 1 g gốc.</span>}
      {tab === 'raw' && <span className="xs muted">Nguyên liệu khô, chưa ngâm, chưa nấu: hạt, đậu, trái cây, bột, đường…</span>}
      {(tab === 'soaked' || tab === 'cookeditem' || tab === 'frozen') && <span className="xs muted">Trừ thẳng kho {tab === 'soaked' ? 'đã ngâm' : tab === 'frozen' ? 'cấp đông' : 'đã nấu'} của bếp. Tiền tính theo giá hàng khô, tạm 1:1.</span>}
      {tab === 'pack' && <span className="xs muted">Vật tư hỏng khi chưa đựng sữa. Chai có sữa phải đổ ghi ở Chai hủy của Ghi cuối ngày.</span>}
      <section className="card tight">
        {tab === 'soaked' || tab === 'cookeditem' || tab === 'frozen' ? (twins[tab].length ? twins[tab].map(row(tab)) : <span className="small muted" style={{ display: 'block', padding: '12px 0' }}>Chưa có mặt hàng loại này.</span>)
          : tab !== 'pack' ? ings.map(row(tab)) : (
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
    </>
  );
}
