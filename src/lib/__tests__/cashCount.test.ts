import { describe, expect, it } from 'vitest';
import { cashEntries, entryChanges } from '../cashCount';

const order = (id: string, n: number, vnd: number, m: string | null = 'cash') => ({ id, seq_in_day: n, placed_at: '2026-12-24T03:31:00Z', total_vnd: vnd, payment_method: m });
const list = (p: Partial<Parameters<typeof cashEntries>[0]> = {}) => cashEntries({ open: 200000, orders: [order('a', 1, 17000)], tills: [], gives: [], openAt: null, taken: [], ...p });

describe('két đổi sau khi đếm (0210)', () => {
  it('đơn chưa thu tiền, đơn chuyển khoản không vào két', () => {
    expect(entryChanges(list(), list({ orders: [order('a', 1, 17000), order('b', 2, 27000, null), order('c', 3, 30000, 'transfer')] }))).toEqual([]);
  });
  it('đơn tiền mặt mới, đơn bị hủy, khoản chi mới: nói rõ khoản và số tiền', () => {
    expect(entryChanges(list(), list({ orders: [order('b', 14, 27000)], tills: [{ name: 'Đá', amount_vnd: 10000 }] })).map((x) => [x.label, x.vnd])).toEqual([
      ['10:31 · Đơn số 14 tiền mặt', 27000], ['Khoản chi Đá', -10000], ['10:31 · Đơn số 1 tiền mặt (đã bỏ hoặc sửa)', -17000]]);
  });
  it('hai khoản chi giống hệt nhau vẫn đếm là hai', () => {
    const da = { name: 'Đá', amount_vnd: 10000 };
    expect(entryChanges(list({ tills: [da] }), list({ tills: [da, da] })).map((x) => x.vnd)).toEqual([-10000]);
  });
});
