import { describe, expect, it } from 'vitest';
import { cashMonth, dayHasShort, type CashHandover, type CashOpen } from '../cash';

const h = (state: CashHandover['state'], declared: number, received: number | null): CashHandover => ({
  id: Math.random().toString(), outlet_id: 'a', outlet_name: 'A', business_date: '2026-12-10', box_vnd: 0, keep_vnd: 200000, declared_vnd: declared,
  self_received: false, note: null, created_by: null, created_by_name: null, created_at: '', state, can_manage: true,
  events: received == null ? [] : [{ id: 'e', kind: state === 'short' ? 'short' : 'received', received_vnd: received, note: null, by_name: null, created_at: '' }] });
const o = (d: string, amount: number, expected: number | null, at: string): CashOpen => ({ outlet_id: 'a', business_date: d, amount_vnd: amount, expected_vnd: expected, note: null, created_at: at });

describe('lịch sử tiền mặt (TM07)', () => {
  it('cộng đã nhận, thiếu khi bàn giao, chờ nhận', () => {
    const r = cashMonth([h('received', 172000, 172000), h('short', 218000, 208000), h('pending', 473000, null)], []);
    expect(r).toEqual({ received: 380000, shortCount: 1, shortVnd: 10000, boxShort: 0, waiting: 473000 });
  });
  it('két đầu ngày không đủ lấy lần ghi mới nhất của ngày', () => {
    const opens = [o('2026-12-10', 150000, 200000, '1'), o('2026-12-10', 200000, 200000, '2'), o('2026-12-11', 180000, 200000, '3')];
    expect(cashMonth([], opens).boxShort).toBe(1);
  });
  it('ngày có thiếu', () => {
    expect(dayHasShort([h('received', 1, 1)], o('d', 200000, 200000, ''))).toBe(false);
    expect(dayHasShort([h('short', 2, 1)], undefined)).toBe(true);
    expect(dayHasShort([], o('d', 100000, 200000, ''))).toBe(true);
  });
});
