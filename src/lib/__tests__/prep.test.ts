import { describe, expect, it } from 'vitest';
import { prepCards, reviewRows, stepCount, actualRatio, allCards, type PrepItem } from '../prep';

const base: PrepItem = {
  raw_id: 'x', name: 'Đậu đỏ khô', unit: 'g', prep_final: 'nau', needs_soak: true, needs_boil: false, soak_ratio: 1, cook_ratio: 1.2,
  deliver_qty: 1800, need_qty: 1800, dry_on_hand: 4000, pre_on_hand: 0, ready_on_hand: 0, sent: 0, pre: [], ready: [], products: ['Mầm Đỏ']
};
const b = (raw: number, out: number | null) => ({ id: String(raw), raw_qty: raw, out_qty: out, at: '2026-12-10T01:00:00Z', by: 'Hà', can_edit: true });

describe('prepCards', () => {
  it('loại cần ngâm: bước 1 ngâm theo kế hoạch ÷ tỷ lệ nấu, bước 2 chờ ngâm', () => {
    const [pre, ready] = prepCards(base);
    expect([pre.step, pre.state, pre.suggestRaw]).toEqual([1, 'todo', 1500]);
    expect([ready.step, ready.state, ready.takeAll]).toEqual([2, 'wait', true]);
  });
  it('đã ngâm thì bước nấu mang hết hàng sơ chế', () => {
    const [pre, ready] = prepCards({ ...base, pre: [b(1500, 1500)], pre_on_hand: 1500 });
    expect(pre.state).toBe('done');
    expect([ready.state, ready.suggestRaw]).toEqual(['todo', 1500]);
  });
  it('sơ chế có sẵn đủ thì không cần ngâm', () => {
    expect(prepCards({ ...base, pre_on_hand: 1600 })[0].state).toBe('none');
  });
  it('rang từ gốc: bước 3, lấy theo kế hoạch', () => {
    const c = prepCards({ ...base, prep_final: 'rang', needs_soak: false, cook_ratio: 1, need_qty: 250 });
    expect(c).toHaveLength(1);
    expect([c[0].step, c[0].verb, c[0].suggestRaw, c[0].takeAll]).toEqual([3, 'Rang', 250, false]);
  });
  it('bắp: luộc ở bước 2, tách hạt ở bước 3', () => {
    const c = prepCards({ ...base, prep_final: 'tach', needs_soak: false, needs_boil: true, cook_ratio: 1, need_qty: 900 });
    expect(c.map((x) => [x.step, x.verb, x.state])).toEqual([[2, 'Luộc', 'todo'], [3, 'Tách hạt', 'wait']]);
  });
  it('đếm việc từng bước bỏ qua việc không cần làm', () => {
    const cards = allCards([{ ...base, pre: [b(1500, 1500)], pre_on_hand: 1500 }, { ...base, raw_id: 'y', need_qty: 0, deliver_qty: 0 }]);
    expect(stepCount(cards, 1)).toEqual({ done: 1, total: 1 });
    expect(stepCount(cards, 2)).toEqual({ done: 0, total: 1 });
  });
});

describe('rà soát', () => {
  it('có = sẵn dùng bếp có + phần đã lập phiếu giao', () => {
    const [r] = reviewRows([{ ...base, ready_on_hand: 1000, sent: 500 }]);
    expect([r.need, r.have, r.diff, r.short]).toEqual([1800, 1500, -300, true]);
  });
  it('tỷ lệ thực của bước cuối', () => {
    expect(actualRatio({ ...base, ready: [b(1500, 1760)] })).toBe(1.17);
    expect(actualRatio(base)).toBeNull();
  });
});
