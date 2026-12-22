import { describe, expect, it } from 'vitest';
import { boxesNet, diffOf, diffText, historyTotals, parseMl, syrupUse, type CookCheck, type SyrupHistory } from '../syrup';

const line = (gross: string, tare = '79,1', n = 1) => ({ state: 'goc' as const, box: 'b', tare, n, gross });
const ck = (p: Partial<CookCheck>): CookCheck => ({ name: 'Syrup', unit: 'ml', syrup: true, prev: 2860, expected: 620, net: 300, diff: -320, used: 2240, recipe: null, baseline: false, no_stock: false, over: true, ...p });

describe('nấu nước đường (0193)', () => {
  it('đọc số gõ tay kiểu Việt', () => {
    expect(parseMl('2.500')).toBe(2500);
    expect(parseMl('2500')).toBe(2500);
    expect(parseMl('2.500,5')).toBe(2500.5);
    expect(parseMl('12.5')).toBe(12.5);
    expect(parseMl('')).toBeNull();
    expect(parseMl('1.2.3')).toBeNull();
  });
  it('nguyên liệu theo công thức 800 g, 5 g cho 1.250 ml', () => {
    expect(syrupUse({ qty: 800 }, 2500, 1250)).toBe(1600);
    expect(syrupUse({ qty: 5 }, 2400, 1250)).toBe(9.6);
  });
  it('lệch trên 10% lượng đã dùng mới là vượt mức; dưới mức tối thiểu 3 thì bỏ qua (X1, X3)', () => {
    expect(diffOf(300, 620, 2240, false, 10, 3)).toEqual({ kind: 'diff', expected: 620, diff: -320, pct: 14, over: true });
    expect(diffOf(396, 620, 2240, false, 10, 3).over).toBe(false); // đúng 10%
    expect(diffOf(47.4, 50.4, 9.6, false, 10, 3).over).toBe(false); // 31% nhưng chỉ 3 g
    expect(diffOf(47, 50.4, 9.6, false, 10, 3).over).toBe(true);
  });
  it('lần đầu chỉ lấy mốc; sổ âm là chưa ghi hàng vào, không tính là thừa (X4)', () => {
    expect(diffOf(300, 5000, 100, true, 10, 3)).toMatchObject({ kind: 'first', over: false });
    expect(diffOf(500, -1223, 1536, false, 10, 3)).toMatchObject({ kind: 'no_stock', over: false });
  });
  it('cộng các hộp; Hết là 0; thiếu số hoặc nhẹ hơn hộp thì chưa có kết quả', () => {
    expect(boxesNet({ lines: [line('2479,1'), line('179,1')] })).toBe(2500);
    expect(boxesNet({ empty: true })).toBe(0);
    expect(boxesNet({ lines: [line('100'), line('')] })).toBeNull();
    expect(boxesNet({ lines: [line('50')] })).toBeNull();
  });
  it('chữ lệch', () => { expect([diffText(-320, 'ml'), diffText(0.6, 'g'), diffText(0, 'g')]).toEqual(['Thiếu 320 ml', 'Thừa 0,6 g', 'Khớp']); });
  it('lịch sử: không cộng lần lấy mốc, lần chưa ghi hàng, lần đã hoàn tác', () => {
    const c = (id: string, ml: number, checks: CookCheck[], status: 'active' | 'reversed' = 'active') => ({ id, at: '', date: '2026-12-23', ml, planned_ml: ml, by: 'Hà', status, reason: null, note: null, cups: 0, can_undo: true, checks });
    const tn = (p: Partial<CookCheck>) => ck({ name: 'Đường thốt nốt', unit: 'g', syrup: false, used: 1536, recipe: 1536, diff: -64, ...p });
    const h: SyrupHistory = { kitchen: false, out_ml: 4760, cooks: [c('1', 2400, [ck({}), tn({})]), c('2', 2500, [ck({ baseline: true, diff: 900 }), tn({ no_stock: true, diff: 500 })]), c('3', 9999, [ck({})], 'reversed')] };
    expect(historyTotals(h)).toEqual({ count: 2, ml: 4900, checked: 1, diff: -320, pct: 14, items: [{ name: 'Đường thốt nốt', unit: 'g', recipe: 1536, actual: 1600 }] });
  });
});
