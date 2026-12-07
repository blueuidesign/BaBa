import { useMemo, useState } from 'react';
import type { Ingredient } from '../lib/app';
import { num, unitLabel } from '../lib/format';
import { Icon } from './ui';
import { WASTE_REASONS } from '../pages/IngredientWaste';

/**
 * Bước 4 "Hàng hỏng" của Ghi cuối ngày (thiết kế Z12–Z14, Tùng 07/12/2026).
 * Vật tư hỏng khi chưa đựng sữa (chai, ly, túi…) và nguyên liệu hỏng (tươi, hạt, bột). Mỗi dòng một lý do.
 * Lưu cùng bản cuối ngày (fn_post_day_end, khóa "damage", 0074).
 */
export type DamageLine = { qty: number; reason: string | null };
export type Damage = Record<string, DamageLine>;

/** Lý do cho vật tư (0074). Nguyên liệu dùng WASTE_REASONS của màn Hủy nguyên liệu. */
export const PACK_REASONS: [string, string][] = [
  ['vo_nut', 'Vỡ, nứt'], ['mop_meo', 'Móp, méo'], ['ban', 'Bẩn'], ['uot', 'Ướt'], ['nap_hong', 'Nắp hỏng'], ['khac', 'Khác']
];
export const damageReasonLabel = (c: string | null | undefined) =>
  (c && (PACK_REASONS.find(([k]) => k === c)?.[1] || WASTE_REASONS.find(([k]) => k === c)?.[1])) || 'chưa chọn lý do';

// Thứ tự hiện trên cùng: hay hỏng nhất. Không có trong danh mục thì bỏ qua; loại còn lại nằm trong "… khác".
const PACK_TOP = ['chai_330', 'ly_giay', 'tui'];
const FRESH_TOP = ['thanh_long', 'bi_do', 'ca_rot', 'khoai', 'dua', 'bap'];
const GRAM_STEP = 50;
const GRAM_FIRST = 100;

export const isPack = (i: Ingredient | undefined) => i?.grp === 'packaging';
export const damageCount = (d: Damage, byId: Record<string, Ingredient>) => {
  const ids = Object.keys(d).filter((k) => d[k].qty > 0);
  return { pack: ids.filter((k) => isPack(byId[k])).length, ing: ids.filter((k) => byId[k] && !isPack(byId[k])).length,
    missing: ids.filter((k) => !d[k].reason).length };
};

export default function DamageStep({ ingredients, onHand, value, onChange }: {
  ingredients: Ingredient[];
  onHand: Record<string, number>;
  value: Damage;
  onChange: (d: Damage) => void;
}) {
  const [morePack, setMorePack] = useState(false);
  const [moreIng, setMoreIng] = useState(false);
  const pack = useMemo(() => ingredients.filter((i) => i.grp === 'packaging'), [ingredients]);
  const ings = useMemo(() => ingredients.filter((i) => ['main', 'additive', 'made'].includes(i.grp)), [ingredients]);
  const split = (list: Ingredient[], top: string[]) => {
    const head = top.map((c) => list.find((i) => i.code === c)).filter(Boolean) as Ingredient[];
    return [head, list.filter((i) => !head.includes(i))] as const;
  };
  const [packTop, packRest] = split(pack, PACK_TOP);
  const [ingTop, ingRest] = split(ings, FRESH_TOP);

  const set = (id: string, line: DamageLine | null) => {
    const next = { ...value };
    if (!line || line.qty <= 0) delete next[id];
    else next[id] = line;
    onChange(next);
  };

  const row = (i: Ingredient) => {
    const d = value[i.id];
    const p = isPack(i);
    const step = p ? 1 : GRAM_STEP;
    const u = unitLabel(i.unit);
    const reasons = p ? PACK_REASONS : WASTE_REASONS;
    const stock = onHand[i.id];
    return (
      <div key={i.id} className="dm-row">
        <div className="row" style={{ gap: 8, minHeight: 48 }}>
          <span className="grow">
            <span className="strong">{i.name}</span>
            {!p && stock != null && <span className="xs muted" style={{ display: 'block' }}>tồn {num(stock)} {u}</span>}
          </span>
          {d ? (
            <span className="bf-qty">
              <button type="button" aria-label={`Bớt ${step} ${u} ${i.name}`} onClick={() => set(i.id, { ...d, qty: d.qty - step })}>
                <Icon name="minus" size={18} sw={2.4} />
              </button>
              {p ? <span className="v" aria-live="polite">{d.qty}<small>{u}</small></span> : (
                <span className="v"><input inputMode="numeric" pattern="[0-9]*" aria-label={`Số ${u} ${i.name} hỏng`} value={d.qty || ''} maxLength={5}
                  onFocus={(e) => e.currentTarget.select()} onChange={(e) => set(i.id, { ...d, qty: Number(e.target.value.replace(/\D/g, '')) || 0 })}
                  style={{ width: 52, border: 0, background: 'transparent', textAlign: 'center', font: 'inherit', fontWeight: 700, outline: 0, padding: 0 }} /><small>{u}</small></span>
              )}
              <button type="button" aria-label={`Thêm ${step} ${u} ${i.name}`} onClick={() => set(i.id, { ...d, qty: d.qty + step })}>
                <Icon name="plus" size={18} sw={2.4} />
              </button>
            </span>
          ) : (
            <button type="button" className="btn secondary sm" onClick={() => set(i.id, { qty: p ? 1 : GRAM_FIRST, reason: null })}>
              <Icon name="plus" size={16} sw={2.4} /> Thêm
            </button>
          )}
        </div>
        {d && (
          <div className="dm-chips" role="radiogroup" aria-label={`Lý do ${i.name} hỏng`}>
            {reasons.map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={d.reason === k} className={d.reason === k ? 'on' : ''}
                onClick={() => set(i.id, { ...d, reason: k })}>{l}</button>
            ))}
          </div>
        )}
      </div>
    );
  };
  const nSel = (list: Ingredient[]) => list.filter((i) => value[i.id]).length;

  return (
    <>
      <div className="row" style={{ gap: 12, padding: '12px 14px', borderRadius: 'var(--radius-lg)', background: 'var(--danger-bg)' }}>
        <span style={{ width: 40, height: 40, borderRadius: 20, background: 'var(--danger)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name="warn" size={20} sw={2} />
        </span>
        <span style={{ display: 'flex', flexDirection: 'column' }}>
          <strong style={{ fontSize: 18, color: 'var(--danger)' }}>HÀNG HỎNG</strong>
          <span className="small">Vật tư, nguyên liệu bỏ đi hôm nay. Không có thì bấm Tiếp.</span>
        </span>
      </div>
      <div className="row" style={{ gap: 6, marginTop: 4 }}><span className="h2" style={{ margin: 0 }}>Vật tư hỏng</span><span className="xs muted">· chưa đựng sữa</span></div>
      <section className="card tight">
        {packTop.map(row)}
        {(morePack ? packRest : packRest.filter((i) => value[i.id])).map(row)}
        {packRest.length > 0 && (
          <button type="button" className="dm-more" onClick={() => setMorePack((x) => !x)}>
            {morePack ? 'Thu gọn ▴' : `Vật tư khác${nSel(packRest) ? ` · đang chọn ${nSel(packRest)}` : ''} ▾`}
          </button>
        )}
      </section>
      <div className="row" style={{ gap: 6, marginTop: 4 }}><span className="h2" style={{ margin: 0 }}>Nguyên liệu hỏng</span><span className="xs muted">· tươi ở trên</span></div>
      <section className="card tight">
        {ingTop.map(row)}
        {(moreIng ? ingRest : ingRest.filter((i) => value[i.id])).map(row)}
        {ingRest.length > 0 && (
          <button type="button" className="dm-more" onClick={() => setMoreIng((x) => !x)}>
            {moreIng ? 'Thu gọn ▴' : `Nguyên liệu khác (hạt, bột…)${nSel(ingRest) ? ` · đang chọn ${nSel(ingRest)}` : ''} ▾`}
          </button>
        )}
      </section>
      <span className="xs muted">Chai có sữa phải đổ đã ghi ở bước 1. Ở đây chỉ ghi vật tư rỗng và nguyên liệu chưa nấu.</span>
    </>
  );
}
