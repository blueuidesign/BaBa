import { describe, expect, it } from 'vitest';
import { canAsk, countAsk, startVisit } from '../outletAsk';

describe('hỏi đúng cơ sở: mỗi chức năng một lần mỗi lần chọn chi nhánh', () => {
  it('đã hỏi Bán thì không hỏi Bán nữa, nhưng vẫn hỏi Chụp ảnh', () => {
    let s = startVisit(null, 'pvh');
    expect(canAsk(s, 'pvh', '/ban')).toBe(true);
    s = countAsk(s, 'pvh', '/ban');
    expect(canAsk(s, 'pvh', '/ban')).toBe(false);
    expect(canAsk(s, 'pvh', '/chup-anh')).toBe(true);
  });
  it('đổi sang cơ sở khác rồi quay lại thì hỏi lại từ đầu', () => {
    let s = countAsk(countAsk(null, 'pvh', '/ban'), 'pvh', '/chup-anh');
    s = startVisit(s, 'godau');
    s = startVisit(s, 'pvh');
    expect(canAsk(s, 'pvh', '/ban')).toBe(true);
    expect(canAsk(s, 'pvh', '/chup-anh')).toBe(true);
  });
  it('chọn lại đúng cơ sở đang ở không tính lần mới (H1)', () => {
    const s = countAsk(null, 'pvh', '/ban');
    expect(canAsk(startVisit(s, 'pvh'), 'pvh', '/ban')).toBe(false);
  });
  it('lần đầu mở app ở một cơ sở là lần chọn mới', () => {
    expect(canAsk({ outletId: 'godau', done: ['/ban'] }, 'pvh', '/ban')).toBe(true);
  });
});
