import { describe, expect, it } from 'vitest';
import { isWaiting, receivedOf, splitBox, type CashHandover } from '../cash';

const base: CashHandover = { id: '1', outlet_id: 'o', outlet_name: 'A', business_date: '2026-12-11', box_vnd: 431000, keep_vnd: 200000, declared_vnd: 231000,
  self_received: false, note: null, created_by: null, created_by_name: 'Lan', created_at: '', state: 'pending', can_manage: true, events: [] };

describe('bàn giao tiền mặt', () => {
  it('mặc định để lại 200k, giao phần còn lại', () => {
    expect(splitBox(431000, 200000)).toEqual({ keep: 200000, give: 231000 });
  });
  it('két ít hơn 200k thì để lại hết, không giao số âm', () => {
    expect(splitBox(150000, 200000)).toEqual({ keep: 150000, give: 0 });
  });
  it('giao hết', () => {
    expect(splitBox(431000, 0)).toEqual({ keep: 0, give: 431000 });
  });
  it('chờ nhận gồm cả lần chủ đổi thành chưa nhận', () => {
    expect(isWaiting(base)).toBe(true);
    expect(isWaiting({ ...base, state: 'unreceived' })).toBe(true);
    expect(isWaiting({ ...base, state: 'received' })).toBe(false);
  });
  it('số thực nhận lấy theo lần nhận mới nhất', () => {
    const ev = (kind: any, received_vnd: number | null) => ({ id: kind, kind, received_vnd, note: null, by_name: 'Hà', created_at: '' });
    expect(receivedOf({ ...base, state: 'received', events: [ev('short', 221000), ev('unreceived', null), ev('received', 231000)] })).toBe(231000);
    expect(receivedOf({ ...base, state: 'unreceived', events: [ev('short', 221000), ev('unreceived', null)] })).toBe(null);
  });
});
