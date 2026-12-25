import { describe, expect, it, vi } from 'vitest';
vi.mock('../supabase', () => ({ supabase: {} }));
import { dayBadge, traceLines, type TraceRow } from '../weighTrace';

const r: TraceRow = { at: '', timed: true, since_date: '2026-12-22', since_at: null, prev: 249.8, got: 0, used: 98.5, open: null, split: {}, rest: 0, expected: 151.3, net: 120, diff: -31.3, limit: 5, over: true, estimated: false, reason: null, note: null, by: 'A', money: -4382 };
const sum = (x: TraceRow) => Math.round(((x.prev ?? x.open ?? 0) + traceLines(x).reduce((t, l) => t + l.qty, 0)) * 10) / 10;

describe('vì sao lệch (DG04)', () => {
  it('các dòng cộng lại ra Lẽ ra còn', () => {
    expect(sum(r)).toBe(151.3);
    expect(sum({ ...r, split: { waste: -20, sent: -30 }, rest: 12, expected: 113.3 })).toBe(113.3);
    expect(sum({ ...r, prev: null, open: 0, expected: -98.5 })).toBe(-98.5);
  });
  it('không ghi nhận, không ghi hủy vẫn hiện dòng 0; khoản lẻ do làm tròn thì ẩn', () => {
    expect(traceLines({ ...r, rest: 0.1 }).map((l) => l.label)).toEqual(['Nhận từ bếp, mua thêm', 'Bán', 'Hủy có ghi']);
  });
  it('nhãn ngày: sổ âm không gọi là thừa', () => {
    expect(dayBadge({ expected: -156.2, diff: 406, over: true, estimated: false }).text).toBe('Chưa ghi hàng vào');
    expect(dayBadge({ expected: 100, diff: -20, over: true, estimated: false }).text).toBe('Thiếu');
    expect(dayBadge({ expected: 100, diff: 1, over: false, estimated: false }).text).toBe('Trong mức');
    expect(dayBadge({ expected: 100, diff: 0, over: false, estimated: true }).text).toBe('Chưa cân');
  });
});
