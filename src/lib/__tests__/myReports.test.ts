import { describe, expect, it } from 'vitest';
import { myReportLine, type MyReportRow } from '../dayReport';

const base: MyReportRow = { date: '2026-12-11', ended_at: '', late: false, revenue: 276000, cashDiff: 0, counted: true, over: 2, weighed: true, handover: null };
describe('báo cáo của tôi (CN15)', () => {
  it('tóm tắt một ngày như thiết kế', () => {
    expect(myReportLine({ ...base, handover: { declared_vnd: 231000, state: 'pending' } as any })).toBe('276k · két khớp · 2 kho vượt mức · giao chủ 231k: chờ nhận');
    expect(myReportLine({ ...base, over: 0, handover: { declared_vnd: 172000, state: 'received' } as any })).toBe('276k · két khớp · kho trong mức · giao chủ 172k: đã nhận đủ');
  });
  it('chưa cân và chưa giao', () => {
    expect(myReportLine({ ...base, over: 0, cupShort: 2 })).toBe('276k · két khớp · thiếu 2 ly · chưa giao');
    expect(myReportLine({ ...base, weighed: false })).toBe('276k · két khớp · chưa giao');
    expect(myReportLine({ ...base, weighed: false, counted: false, cashDiff: null })).toBe('276k');
    expect(myReportLine({ ...base, weighed: false, cashDiff: -20000 })).toBe('276k · két thiếu 20k · chưa giao');
    expect(myReportLine({ ...base, weighed: false, cashDiff: -7000, topup: 7000 })).toBe('276k · két thiếu 7k, đã bù · chưa giao');
    expect(myReportLine({ ...base, weighed: false, cashDiff: -7000, topup: 5000 })).toBe('276k · két thiếu 7k, bù 5k · chưa giao');
  });
});
