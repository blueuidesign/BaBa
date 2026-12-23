import { describe, expect, it } from 'vitest';
import { handShortText, handTopup, handTopupProblem, laterTopupFor, laterTopups, topupProblem, topupState, topupTail } from '../topup';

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

// 0205 (Tùng 23/12 11:28, 14:11; G1–G6)
describe('bù tiền lúc bàn giao', () => {
  const base = { known: 0, shift: true, ignore: 1000, way: null as null | 'bu' | 'khong', raw: null as string | null };
  it('chưa ghi cuối ngày: Gò Dầu 23/12 lẽ ra 506.000, đếm 472.000', () => {
    const s = handTopup({ ...base, expected: 506000, counted: 472000, way: 'bu' });
    expect(s).toMatchObject({ short: true, lack: 34000, topup: 34000, left: 0, needReason: false });
    expect(handTopupProblem(s, 'bu', '')).toBeNull();
    // không bù bây giờ: không bắt lý do, hỏi lại ở Kiểm tiền
    expect(handTopupProblem(handTopup({ ...base, expected: 506000, counted: 472000, way: 'khong' }), 'khong', '')).toBeNull();
    expect(handTopupProblem(handTopup({ ...base, expected: 506000, counted: 472000 }), null, '')).toContain('thiếu 34.000');
  });
  it('đã ghi cuối ngày: chỉ bắt lý do cho phần thiếu thêm', () => {
    const o = { ...base, shift: false, known: 7000, expected: 327000 };
    expect(handTopup({ ...o, counted: 320000, way: 'khong' })).toMatchObject({ lack: 7000, extra: 0, needReason: false });
    const s = handTopup({ ...o, counted: 310000, way: 'khong' });
    expect(s).toMatchObject({ extra: 10000, needReason: true });
    expect(handTopupProblem(s, 'khong', '')).toContain('thiếu thêm 10.000');
    expect(handTopup({ ...o, counted: 310000, way: 'bu', raw: '10000' })).toMatchObject({ left: -7000, extra: 0, needReason: false });
  });
  it('không có căn cứ, đủ tiền hoặc lệch nhỏ thì không hỏi bù', () => {
    for (const o of [{ expected: null, counted: 5000 }, { expected: 5000, counted: null }, { expected: 5000, counted: 5000 }, { expected: 5000, counted: 4000 }, { expected: 5000, counted: 9000 }])
      expect(handTopupProblem(handTopup({ ...base, ...o }), null, '')).toBeNull();
  });
  it('bù sau lúc kiểm tiền không làm két lúc đếm thành thừa', () => {
    expect(laterTopupFor(-7000, 0, [{ topup_vnd: 7000 }])).toBe(7000);
    expect(laterTopupFor(-7000, 5000, [{ topup_vnd: 12000 }])).toBe(2000);
    expect(laterTopupFor(0, 0, [{ topup_vnd: 10000 }])).toBe(0);
    const h = { outlet_id: 'a', business_date: '2026-12-23', created_at: '', topup_vnd: 7000 };
    expect(laterTopups([{ ...h, state: 'pending' }, { ...h, state: 'cancelled' }, { ...h, state: 'pending', in_shift: true }], 'a', '2026-12-23')).toHaveLength(1);
  });
  it('câu tóm tắt ở Kiểm tiền, phiếu nhận tiền', () => {
    expect(handShortText({ counted_vnd: 472000, topup_vnd: 34000, expected_vnd: 506000, short_reason: 'Không rõ' })).toBe('thiếu 34.000 đ, đã bù đủ. Lý do: Không rõ.');
    expect(handShortText({ counted_vnd: 472000, topup_vnd: 0, expected_vnd: 506000 })).toBe('thiếu 34.000 đ, chưa bù.');
    expect(handShortText({ counted_vnd: 506000, topup_vnd: 0, expected_vnd: 506000 })).toBeNull();
    expect(handShortText({})).toBeNull();
  });
});
