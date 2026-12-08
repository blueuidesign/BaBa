import { describe, expect, it } from 'vitest';
import { cookRatio, parseWeight, ratioLabel, sellUntil } from '../cookBatch';

describe('mẻ nấu', () => {
  it('đọc số cân: nhận dấu phẩy, từ chối trống, chữ, số âm, số 0', () => {
    expect(parseWeight('600')).toBe(600);
    expect(parseWeight(' 12,5 ')).toBe(12.5);
    expect(parseWeight('')).toBeNull();
    expect(parseWeight('abc')).toBeNull();
    expect(parseWeight('-5')).toBeNull();
    expect(parseWeight('0')).toBeNull();
  });
  it('tỷ lệ nấu là cân sau chia cân trước (cùng con số với t_30_me_nau.sql)', () => {
    expect(cookRatio(600, 690)).toBe(1.15);
    expect(cookRatio(1000, 1100)).toBe(1.1);
    expect(ratioLabel(1.15)).toBe('1 : 1,15');
  });
  it('nấu hôm nay bán hết ngày kia, kể cả khi sang tháng', () => {
    expect(sellUntil('2026-12-08', 2)).toBe('2026-12-10');
    expect(sellUntil('2026-12-31', 2)).toBe('2027-01-02');
  });
});
