import { describe, expect, it } from 'vitest';
import { topupProblem, topupState, topupTail } from '../topup';

// 0201, việc 22 (Tùng 23/12 10:04, 10:13, 10:26): Gò Dầu 22/12 lẽ ra 282.000, đếm 275.000
describe('bù tiền thiếu', () => {
  it('chọn bù thì điền sẵn đúng số thiếu, bù đủ không bắt lý do', () => {
    const s = topupState(-7000, 1000, 'bu', null);
    expect(s).toMatchObject({ short: true, lack: 7000, topup: 7000, left: 0, over: false, needReason: false });
    expect(topupProblem(s, 'bu', '')).toBeNull();
  });
  it('bù một phần thì phần còn thiếu phải có lý do', () => {
    const s = topupState(-7000, 1000, 'bu', '5000');
    expect(s).toMatchObject({ topup: 5000, left: -2000, needReason: true });
    expect(topupProblem(s, 'bu', '')).toContain('Còn thiếu 2.000');
    expect(topupProblem(s, 'bu', 'Không rõ')).toBeNull();
  });
  it('không bù quá số thiếu, không để trống số bù', () => {
    expect(topupProblem(topupState(-7000, 1000, 'bu', '8000'), 'bu', 'Khác')).toContain('nhiều hơn số đang thiếu');
    expect(topupProblem(topupState(-7000, 1000, 'bu', ''), 'bu', 'Khác')).toContain('Chưa ghi số tiền bù');
  });
  it('chưa chọn cách thì nhắc chọn; không bù thì bắt lý do', () => {
    expect(topupProblem(topupState(-7000, 1000, null, null), null, 'Khác')).toContain('chọn Bù tiền');
    expect(topupProblem(topupState(-7000, 1000, 'khong', null), 'khong', '')).toContain('chọn lý do');
    expect(topupProblem(topupState(-7000, 1000, 'khong', null), 'khong', 'Khác')).toBeNull();
  });
  it('thừa hoặc lệch trong mức bỏ qua thì không có tiền bù, dù trước đó đã chọn bù', () => {
    expect(topupState(-1000, 1000, 'bu', '1000')).toMatchObject({ short: false, topup: 0, needReason: false });
    expect(topupState(5000, 1000, 'bu', '7000')).toMatchObject({ short: false, topup: 0, needReason: true });
    expect(topupState(null, 1000, 'bu', '7000')).toMatchObject({ short: false, topup: 0, needReason: false });
  });
  it('đuôi chữ ở báo cáo', () => {
    expect([topupTail(-7000, 0), topupTail(-7000, 7000), topupTail(-7000, 5000)]).toEqual(['', ', đã bù', ', bù 5.000 đ']);
  });
});
