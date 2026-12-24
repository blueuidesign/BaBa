import { describe, expect, it } from 'vitest';
import { isWorse, markLabel, timingPath, timingQuestion, timingRows, timingSub, whenText, type CashTiming } from '../cashTiming';
import { cashDiff, fixChanged, fixVerb, snapDiff, withLive, type CashFix, type CashLive } from '../dayReport';
import { isWriteFn } from '../supabase';

// Ca Gò Dầu 10/12: đếm 18:51 thừa 32.000, đơn #4 27.000 đánh dấu tiền mặt 20:05 (SD27, SD28)
const t: CashTiming = { kind: 'order', id: 'o', outlet_id: 'a', business_date: '2026-12-10', seq: 4, amount_vnd: 27000, at: '2026-12-10T13:05:00Z', what: 'marked', counted_at: '2026-12-10T11:51:00Z',
  before: false, by: null, marked_at: null, can_change: true, too_old: false, ignore_vnd: 1000, after_diff_vnd: 32000, after_net_vnd: 32000, before_diff_vnd: 5000, before_net_vnd: 5000, excess_vnd: 0, from_owner: false, topup_vnd: 0 };

describe('chủ đổi trước hay sau khi kiểm tiền', () => {
  it('chữ ở thẻ theo từng loại', () => {
    expect(timingQuestion(t)).toBe('Khách trả tiền lúc nào');
    expect(timingQuestion({ what: 'cancel' })).toBe('Trả lại tiền khách lúc nào');
    expect(timingQuestion({ what: 'handover' })).toBe('Đưa tiền lúc nào');
    expect(timingSub(t)).toBe('Đánh dấu tiền mặt 20:05, két kiểm lúc 18:51.');
    expect(whenText('2026-12-11T02:10:00Z', '2026-12-10')).toBe('09:10 ngày 11/12');
  });
  it('bảng tính: thừa bớt đi, thiếu bớt đi, đổi chiều', () => {
    expect(timingRows(t)).toEqual({ rows: [['Két lúc kiểm đang thừa', '32.000 đ'], ['Tính thêm đơn #4', '− 27.000 đ']], result: ['Còn thừa', '5.000 đ'] });
    const h = { ...t, kind: 'handover' as const, amount_vnd: -100000, after_diff_vnd: -100000, after_net_vnd: -100000, before_diff_vnd: 0, before_net_vnd: 0 };
    expect(timingRows(h)).toEqual({ rows: [['Két lúc kiểm đang thiếu', '100.000 đ'], ['Tính thêm lần giao chủ', '− 100.000 đ']], result: ['Két lúc kiểm', 'khớp'] });
    const x = { ...t, after_diff_vnd: 0, after_net_vnd: 0, before_diff_vnd: -27000, before_net_vnd: -27000 };
    expect(timingRows(x).result).toEqual(['Thành thiếu', '27.000 đ']);
    expect(isWorse(x)).toBe(true); expect(isWorse(t)).toBe(false);
  });
  it('mở đúng màn sửa từng loại', () => {
    expect(timingPath('order', 'x')).toBe('/bao-cao/don/x?from=ds');
    expect(timingPath('give', 'x')).toBe('/tien-mat/ban-ghi/give/x');
    expect(timingPath('expense', 'x')).toBe('/lich-su/expense/x');
    expect(timingPath(null, null)).toBeNull();
    expect(markLabel({ kind: 'order', id: 'x', vnd: 27000, at: '', what: 'marked', seq: 4, by: 'Hà', marked_at: '' })).toBe('Đơn #4 · đánh dấu tiền mặt');
  });
  it('báo cáo ngày: số đơn vào Bán tiền mặt lúc kiểm, giữ kết quả trước khi đổi', () => {
    const end = { cash_open_vnd: 100000, expected_cash_vnd: 95000, shift_expense_vnd: 0, cash_given_vnd: 0, cash_taken_vnd: 0, cash_counted_vnd: 227000, cash_topup_vnd: 0 };
    const fix = { cash_open_vnd: 0, cash_given_vnd: 0, cash_taken_vnd: 0, edits: [], note: null, expected_cash_vnd: 27000, marks: [{ kind: 'order', id: 'o', vnd: 27000, at: '', what: 'marked', seq: 4, by: 'Hà', marked_at: '' }] } as CashFix;
    const e = withLive(end, { fix } as unknown as CashLive);
    expect(cashDiff(e as never)).toBe(5000); expect(snapDiff(e as never)).toBe(32000); expect(fixChanged(e)).toBe(true); expect(fixVerb(fix)).toBe('đổi');
  });
  it('xem như người khác thì không đổi được', () => { expect(isWriteFn('fn_mark_cash_timing')).toBe(true); expect(isWriteFn('fn_cash_timing')).toBe(false); });
});
