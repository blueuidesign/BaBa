import { describe, expect, it } from 'vitest';
import { hoursLabel, workFrom, workMinutes } from '../attendance';

// Cùng con số với tests/db/t_25_cham_cong.sql để app và máy chủ không lệch nhau
describe('giờ công', () => {
  it('chấm không quá 06:10 thì tính từ 06:00', () => {
    expect(workFrom('05:52', '06:10', '06:00')).toBe('06:00');
    expect(workFrom('06:10', '06:10', '06:00')).toBe('06:00');
  });
  it('chấm sau 06:10 thì tính từ giờ chấm', () => {
    expect(workFrom('06:21', '06:10', '06:00')).toBe('06:21');
  });
  it('giờ công kết thúc 11:00', () => {
    expect(workMinutes('05:52', '06:10', '06:00', '11:00')).toBe(300);
    expect(workMinutes('06:21', '06:10', '06:00', '11:00')).toBe(279);
    expect(workMinutes('11:30', '06:10', '06:00', '11:00')).toBe(0);
  });
  it('ghi giờ công cho dễ đọc', () => {
    expect(hoursLabel(300)).toBe('5 giờ');
    expect(hoursLabel(279)).toBe('4 giờ 39 phút');
  });
});
