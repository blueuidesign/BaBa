import { describe, expect, it } from 'vitest';
import { afterCancel, asksTopup, originOf } from '../cancelTopup';
import { tillAfter } from '../till';
import type { CashHandover } from '../cash';

const d = '2026-12-24', endAt = `${d}T11:05:00+07:00`;
const H = (x: Partial<CashHandover>) => ({ id: 'h', outlet_id: 'o', business_date: d, state: 'received', in_shift: false, handback: true, created_at: `${d}T11:20:00+07:00`,
  counted_vnd: 255000, topup_vnd: 5000, box_vnd: 260000, keep_vnd: 200000, declared_vnd: 60000, expected_vnd: 260000, known_short_vnd: 0, ...x }) as unknown as CashHandover;
/** Bản giữ lại như máy chủ tạo */
const kept = (h: CashHandover, at: 'taken' | 'left') => { const t = at === 'left' ? h.topup_vnd! : 0, b = h.counted_vnd! + t; return { ...h, id: 'k', edit_of: h.id, state: 'skipped', topup_vnd: t, box_vnd: b, keep_vnd: b, declared_vnd: 0, cancel_topup: at } as CashHandover; };
const till = (counted: number, hs: CashHandover[]) => tillAfter({ business_date: d, cash_counted_vnd: counted, cash_topup_vnd: 0, created_at: endAt }, 'o', [], [], hs).total;

describe('hủy lần bàn giao có tiền bù', () => {
  // [đếm lúc kiểm tiền, lần bàn giao, két sau khi chọn taken / left / none]
  const cases: [string, number, CashHandover, number, number, number][] = [
    ['thiếu mới lúc bàn giao', 260000, H({}), 255000, 260000, 260000],
    ['thiếu đã biết từ lúc kiểm tiền', 220000, H({ counted_vnd: 220000, topup_vnd: 40000, known_short_vnd: 40000 }), 220000, 260000, 220000],
    ['vừa thiếu cũ vừa thiếu mới, bù một phần', 220000, H({ counted_vnd: 215000, topup_vnd: 30000, box_vnd: 245000, declared_vnd: 45000, known_short_vnd: 40000 }), 215000, 245000, 220000]
  ];
  it.each(cases)('%s: số hiện trước khi hủy bằng số két sau khi hủy', (_, counted, h, taken, left, none) => {
    const now = till(counted, [h]);
    expect(now).toBe(200000);
    for (const [at, want] of [['taken', taken], ['left', left], ['none', none]] as const) {
      expect(afterCancel(h, h, at, now, endAt).ket).toBe(want);
      expect(till(counted, at === 'none' ? [] : [kept(h, at)])).toBe(want);
    }
    // chọn lại từ bản giữ lại
    const k = kept(h, 'taken');
    expect(afterCancel(h, k, 'left', till(counted, [k]), endAt).ket).toBe(left);
    expect(afterCancel(h, k, 'none', till(counted, [k]), endAt).ket).toBe(none);
  });
  it('phần còn thiếu', () => {
    const h = cases[2][2];
    expect((['taken', 'left', 'none'] as const).map((a) => afterCancel(h, h, a, null, endAt).short)).toEqual([45000, 15000, 40000]);
  });
  it('giữa ca hoặc không bù thì không hỏi; tìm về bản gốc', () => {
    expect([H({}), H({ in_shift: true }), H({ topup_vnd: 0 })].map(asksTopup)).toEqual([true, false, false]);
    const h = H({}), k = kept(h, 'taken'), k2 = { ...kept(h, 'left'), id: 'k2', edit_of: 'k' };
    expect(originOf('k2', [k2, k, h])?.id).toBe('h');
  });
});
