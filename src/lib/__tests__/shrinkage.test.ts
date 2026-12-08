import { describe, expect, it } from 'vitest';
import { lossLabel, shrinkTotals, type Shrinkage } from '../shrinkage';

describe('hao hụt (BK07)', () => {
  const s: Shrinkage = { from: '2026-12-01', to: '2026-12-31', outlets: 3, revenue: 6_185_000, gift: 45_000, bottle_waste: 200_000, ingredient_waste: 34_000,
    diff_kinds: [{ kind: 'day_end', vnd: 78_000, by_outlet: [] }, { kind: 'count', vnd: 21_000, by_outlet: [] }, { kind: 'transfer', vnd: 14_000, by_outlet: [] }, { kind: 'kitchen_count', vnd: 6_000, by_outlet: [] }, { kind: 'return', vnd: 4_000, by_outlet: [] }],
    places: [], cash_diff: -45_000 };
  it('cộng tặng, hủy (chai và nguyên liệu), chênh lệch; tính phần trăm doanh thu', () => {
    expect(shrinkTotals(s)).toEqual({ gift: 45_000, waste: 234_000, diff: 123_000, total: 402_000, pct: 6.5 });
  });
  it('không có doanh thu thì không chia', () => {
    expect(shrinkTotals({ ...s, revenue: 0 }).pct).toBeNull();
  });
  it('mất ghi dấu trừ, thừa ghi dấu cộng', () => {
    expect(lossLabel(45000)).toBe('− 45.000');
    expect(lossLabel(-12000)).toBe('+ 12.000');
  });
});
