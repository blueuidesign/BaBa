import { describe, expect, it } from 'vitest';
import { openEstimate, tillAfter } from '../till';
import type { CashHandover } from '../cash';
import type { CashGive } from '../cashGive';
import type { AfterItem } from '../afterCount';

const o = 'o1', d = '2026-12-23';
const at = (hm: string) => `${d}T${hm}:00+07:00`;
const end = (counted: number, hm = '10:30', topup = 0) => ({ business_date: d, cash_counted_vnd: counted, cash_topup_vnd: topup, created_at: at(hm) });
const hand = (hm: string, counted: number | null, keep: number, topup = 0, x: Partial<CashHandover> = {}) => {
  const box = (counted ?? 0) + topup;
  return { id: hm, outlet_id: o, business_date: d, state: 'received', in_shift: false, handback: true, created_at: at(hm), counted_vnd: counted, topup_vnd: topup, box_vnd: box, keep_vnd: keep, declared_vnd: box - keep, ...x } as unknown as CashHandover;
};
const item = (hm: string, vnd: number, kind = 'new') => ({ kind, at: at(hm), amount_vnd: vnd }) as unknown as AfterItem;
const both = (e: ReturnType<typeof end>, hs: CashHandover[], items: AfterItem[] = [], gives: CashGive[] = []) => {
  const a = tillAfter(e, o, items, gives, hs).total, b = openEstimate(e, o, items, gives, hs, 0).amount;
  expect(b).toBe(a);
  return a;
};

describe('tiền trong két sau lần đếm cuối ngày', () => {
  it('bàn giao đúng số: còn đúng số chủ đưa lại', () => expect(both(end(260000), [hand('11:00', 260000, 200000)])).toBe(200000));
  it('đếm lúc bàn giao thiếu, không bù hoặc có bù', () => {
    expect(both(end(260000), [hand('11:00', 257000, 200000, 0, { expected_vnd: 260000 })])).toBe(200000);
    expect(both(end(260000), [hand('11:00', 257000, 200000, 3000, { expected_vnd: 260000 })])).toBe(200000);
  });
  it('đếm lúc bàn giao thừa', () => expect(both(end(260000), [hand('11:00', 265000, 200000, 0, { expected_vnd: 260000 })])).toBe(200000));
  it('thiếu lúc kiểm tiền, bù lúc bàn giao', () => expect(both(end(240000), [hand('11:00', 240000, 200000, 20000, { expected_vnd: 260000, known_short_vnd: 20000 })])).toBe(200000));
  it('Gò Dầu 23/12: báo cáo ghi lại 12:36 sau khi giao 11:52', () => {
    const h = hand('11:52', null, 200000, 0, { box_vnd: 218000, declared_vnd: 18000 });
    expect(both(end(218000, '12:36'), [h])).toBe(200000);
  });
  it('ghi lại vì số đếm cũ gõ nhầm: không cộng phần lệch hai lần', () => expect(both(end(260000, '12:00'), [hand('11:00', 260000, 200000, 0, { expected_vnd: 230000 })])).toBe(200000));
  it('khoản tiền mặt trước và sau lần bàn giao', () => {
    expect(both(end(260000), [hand('11:00', 275000, 200000)], [item('10:50', 15000), item('11:10', 30000)])).toBe(230000);
    expect(both(end(260000), [hand('11:00', 260000, 200000)], [item('11:10', -30000, 'cancel')])).toBe(170000);
  });
  it('đơn bán trước lúc giao, sửa sau khi giao: phần sửa vẫn vào két', () => {
    expect(both(end(260000), [hand('11:13', 264000, 200000, 0, { expected_vnd: 260000 })], [item('11:05', 130000)])).toBe(330000);
  });
  it('hai lần bàn giao, lần đầu đếm thiếu', () => {
    expect(both(end(260000), [hand('11:00', 257000, 200000, 0, { expected_vnd: 260000 }), hand('12:00', 200000, 100000, 0, { expected_vnd: 200000 })])).toBe(100000);
  });
  it('chủ giao thêm sau lúc đếm chỉ tính một lần', () => {
    const g = { id: 'g', outlet_id: o, business_date: d, state: 'received', created_at: at('10:40'), effective_vnd: 50000 } as unknown as CashGive;
    expect(both(end(260000), [hand('11:00', 310000, 200000)], [item('10:40', 50000, 'other:cash_given_vnd')], [g])).toBe(200000);
  });
  it('giao giữa ca đã trừ lúc đếm; lần giao đã hủy không tính', () => {
    expect(both(end(200000), [hand('10:00', 260000, 200000, 0, { in_shift: true }), hand('11:00', 200000, 100000, 0, { state: 'cancelled' })])).toBe(200000);
  });
  it('các dòng ước lượng cộng ra đúng số cuối', () => {
    const e = openEstimate(end(260000), o, [item('11:10', 15000)], [], [hand('11:00', 257000, 200000, 3000, { expected_vnd: 260000 })], 10000);
    expect([e.topup, e.lech, e.after, e.changed]).toEqual([3000, -3000, 60000, 15000]);
    expect(e.prev + e.topup + e.lech + e.changed - e.after + e.given).toBe(e.amount);
    expect(e.amount).toBe(225000);
  });
});
