import { describe, expect, it } from 'vitest';
import { giftTotal, giftDays, giftOn, giftRangeValue, giftState } from '../giftPack';

describe('tặng quà mỗi đơn (0208)', () => {
  const p = { from: '2026-12-24', to: '2027-01-03' };
  it('tính cả ngày đầu và ngày cuối', () => {
    expect(['2026-12-23', '2026-12-24', '2027-01-03', '2027-01-04'].map((d) => giftOn(p, d))).toEqual([false, true, true, false]);
  });
  it('chưa có ngày kết thúc thì chạy tiếp; chưa đọc được hoặc chưa đặt ngày thì không hiện', () => {
    expect(giftOn({ from: '2026-12-24', to: null }, '2027-12-31')).toBe(true);
    expect(giftOn(null, '2026-12-24')).toBe(false);
    expect(giftOn({ from: null, to: null }, '2026-12-24')).toBe(false);
  });
  it('trạng thái ở Thiết lập', () => {
    expect(['2026-12-23', '2026-12-24', '2027-01-03', '2027-01-04'].map((d) => giftState(p, d))).toEqual(['soon', 'on', 'on', 'ended']);
    expect(giftState({ from: null, to: null }, '2026-12-24')).toBe('none');
  });
  it('số ngày và giá trị gửi máy chủ', () => {
    expect(giftDays(p.from, p.to)).toBe(11);
    expect(giftDays('2026-12-24', '2026-12-24')).toBe(1);
    expect(giftRangeValue('2026-12-24', '')).toBe('2026-12-24..');
  });
  it('tổng số phần cộng cả đơn tặng nhiều hơn một phần (0234)', () => {
    expect(giftTotal(5, [])).toBe(5);
    expect(giftTotal(5, [{ gift_packs: 3 }, { gift_packs: 2 }])).toBe(8);
    expect(giftTotal(0, [])).toBe(0);
  });
});
