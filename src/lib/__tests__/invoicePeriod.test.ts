import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invoicePeriod, offOf } from '../invoicePeriod';

const at = (q: string, manage = true) => invoicePeriod(new URLSearchParams(q), manage);
describe('kỳ ở màn Hóa đơn (việc 10, 11 Hà nhắn, 22/12)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-22T07:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('mặc định hôm nay, lùi từng ngày', () => {
    expect(at('')).toEqual({ range: 'day', off: 0, from: '2026-12-22', to: '2026-12-22', label: 'Hôm nay · 22/12' });
    expect(at('ky=day&off=-3')).toMatchObject({ from: '2026-12-19', to: '2026-12-19', label: 'T7 19/12' });
    expect(at('ky=day&off=5')).toMatchObject({ off: 0, from: '2026-12-22' }); // không tới ngày sau hôm nay
  });
  it('tuần, tháng: kỳ hiện tại dừng ở hôm nay, kỳ cũ đủ ngày', () => {
    expect(at('ky=week')).toMatchObject({ from: '2026-12-21', to: '2026-12-22' });
    expect(at('ky=week&off=-1')).toMatchObject({ from: '2026-12-14', to: '2026-12-20' });
    expect(at('ky=month')).toMatchObject({ from: '2026-12-01', to: '2026-12-22' });
    expect(at('ky=month&off=-1&chua-nhan=1')).toMatchObject({ from: '2026-11-01', to: '2026-11-30', label: 'Tháng 11/2026' });
  });
  it('link cũ vẫn mở đúng', () => {
    expect(at('d=2026-12-19&chua-nhan=1')).toMatchObject({ range: 'day', off: -3, from: '2026-12-19' });
    expect(at('d=2026-12-22')).toMatchObject({ off: 0 });
    expect(at('loc=hom-qua')).toMatchObject({ range: 'day', off: -1 });
    expect(at('loc=thang')).toMatchObject({ range: 'month', off: 0 });
    expect(at('loc=tat-ca')).toMatchObject({ range: 'all', from: null, to: '2026-12-22' });
    expect(at('loc=tat-ca&tu=2026-11-01&den=2027-01-05')).toMatchObject({ from: '2026-11-01', to: '2026-12-22' });
    expect(at('d=hỏng')).toMatchObject({ off: 0 });
  });
  it('nhân viên không xem được Tháng, Tất cả', () => {
    expect(at('ky=month&off=-1', false)).toMatchObject({ range: 'day', off: 0 });
    expect(at('loc=tat-ca', false)).toMatchObject({ range: 'day', from: '2026-12-22' });
    expect(at('ky=week&off=-1', false)).toMatchObject({ range: 'week', from: '2026-12-14' });
  });
  it('chọn ngày trên lịch ra đúng kỳ chứa ngày đó', () => {
    expect(offOf('day', '2026-11-30')).toBe(-22);
    expect(offOf('week', '2026-12-20')).toBe(-1);
    expect(offOf('month', '2025-12-31')).toBe(-12);
    expect(offOf('day', '2026-12-25')).toBe(0);
  });
});
