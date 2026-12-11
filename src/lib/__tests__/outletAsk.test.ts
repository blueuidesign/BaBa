import { describe, expect, it } from 'vitest';
import { canAsk, countAsk, startVisit } from '../outletAsk';

describe('hỏi đúng cơ sở: tối đa 2 lần mỗi lượt vào', () => {
  it('hỏi 2 lần rồi thôi', () => {
    let s = startVisit(null, 'pvh');
    expect(canAsk(s, 'pvh')).toBe(true);
    s = countAsk(s, 'pvh');
    expect(canAsk(s, 'pvh')).toBe(true);
    s = countAsk(s, 'pvh');
    expect(canAsk(s, 'pvh')).toBe(false);
  });
  it('đổi sang cơ sở khác rồi quay lại thì đếm lại', () => {
    let s = countAsk(countAsk(null, 'pvh'), 'pvh');
    s = startVisit(s, 'godau');
    s = startVisit(s, 'pvh');
    expect(s.n).toBe(0);
    expect(canAsk(s, 'pvh')).toBe(true);
  });
  it('chọn lại đúng cơ sở đang ở không tính lượt mới (H1)', () => {
    const s = countAsk(countAsk(null, 'pvh'), 'pvh');
    expect(startVisit(s, 'pvh').n).toBe(2);
  });
  it('lần đầu mở app ở một cơ sở là lượt mới', () => {
    expect(canAsk({ outletId: 'godau', n: 2 }, 'pvh')).toBe(true);
  });
});
