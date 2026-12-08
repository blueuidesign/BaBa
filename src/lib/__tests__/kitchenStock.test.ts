import { describe, expect, it } from 'vitest';
import { freshGrams, frozenGrams, lotFresh, oldestFrozen, type KitchenStock } from '../kitchenStock';

const s: KitchenStock = {
  today: '2026-12-09',
  cooked: [{ ingredient_id: 'hd', name: 'Hạt điều', unit: 'g', qty: 30, lots: [{ date: '2026-12-08', expires: '2026-12-10', qty: 10 }, { date: '2026-12-05', expires: '2026-12-07', qty: 20 }] }],
  frozen: [{ ingredient_id: 'f', name: 'Hạt điều', unit: 'g', qty: 1420, lots: [{ date: '2026-12-08', qty: 1000 }, { date: '2026-11-14', qty: 420 }] }, { ingredient_id: 'g', name: 'Đậu đỏ', unit: 'g', qty: -5, lots: [] }],
  in_transit: [], branches: []
};
describe('kho bếp theo lô (BC11)', () => {
  it('lô còn hạn khi ngày bán cuối chưa qua; hôm nay là ngày cuối vẫn còn hạn', () => {
    expect(lotFresh({ date: '2026-12-07', expires: '2026-12-09', qty: 1 }, '2026-12-09')).toBe(true);
    expect(lotFresh({ date: '2026-12-05', expires: '2026-12-07', qty: 1 }, '2026-12-09')).toBe(false);
  });
  it('đồ đã nấu còn hạn chỉ cộng lô còn hạn; cấp đông không cộng sổ âm; lô cấp đông cũ nhất', () => {
    expect(freshGrams(s)).toBe(10);
    expect(frozenGrams(s)).toBe(1420);
    expect(oldestFrozen(s)).toBe('2026-11-14');
  });
});
