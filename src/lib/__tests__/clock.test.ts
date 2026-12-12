import { describe, expect, it } from 'vitest';
import { clockOffset, needsLateNote, serverHM } from '../attendance';

// 0170 (sự cố 12/12 06:10): màn chấm công theo giờ máy chủ, máy chủ đòi lý do thì hiện ô lý do
describe('giờ máy chủ ở màn chấm công', () => {
  it('độ lệch lấy điểm giữa lúc gửi và lúc nhận', () => {
    expect(clockOffset(10_000, 1_000, 3_000)).toBe(8_000);
  });
  it('điện thoại chậm 40 giây vẫn hiện đúng 06:11 theo máy chủ', () => {
    const phone = Date.UTC(2026, 11, 11, 23, 10, 30); // 06:10:30 giờ VN theo điện thoại
    expect(serverHM(phone, 0)).toBe('06:10');
    expect(serverHM(phone, 40_000)).toBe('06:11');
  });
  it('nhận ra lỗi đòi lý do chấm muộn', () => {
    expect(needsLateNote('Đã quá 06:10 nên cần ghi lý do chấm muộn rồi mới chấm công được.')).toBe(true);
    expect(needsLateNote('Bạn không có quyền ở cơ sở này')).toBe(false);
    expect(needsLateNote(null)).toBe(false);
  });
});
