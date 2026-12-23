import { describe, expect, it } from 'vitest';
import { dueNotes, dueOf, taskTitle, type Lot } from '../dueStock';
import { withDamaged, type CupCheck } from '../weigh';
import { cupDamage } from '../waste';

const T = '2026-12-31';
const lot = (sell_until: string | null, qty: number): Lot => ({ transfer_id: null, code: null, received_on: null, cooked_on: null, sell_until, delivered: null, qty });

describe('hàng tươi sắp hết hạn (0207, PG12–PG16)', () => {
  it('quá hạn, hôm nay, ngày mai; qua được cuối tháng', () => {
    expect(['2026-12-30', T, '2027-01-01', '2027-01-02', null].map((d) => dueOf(d, T))).toEqual(['over', 'today', 'soon', 'ok', 'none']);
  });
  it('chữ dưới tên món cộng theo hạn, đợt còn lâu thì không ghi', () => {
    expect(dueNotes([lot(T, 2), lot(T, 1), lot('2027-01-01', 4), lot('2027-01-05', 9)], 'ly', T).map((x) => x.text)).toEqual(['3 ly hết hạn hôm nay', '4 ly hết hạn ngày mai']);
  });
  it('việc chủ nhờ đọc thành câu', () => {
    expect(taskTitle({ action: 'return', qty: 2, unit: 'ly', name: 'Mầm Đỏ', label: null, product_id: 'p' })).toBe('Mang 2 ly Mầm Đỏ về bếp');
    expect(taskTitle({ action: 'freeze', qty: 120, unit: 'g', name: 'Đậu đỏ', label: 'đã nấu', product_id: null })).toBe('Cấp đông 120 g đậu đỏ đã nấu');
  });
});

describe('ly hủy trong lúc ghi cuối ngày', () => {
  const c: CupCheck = { product_id: 'p', name: 'Mầm Đỏ', expected: 5, fresh: 3, frozen: 0, left: 0, extra: 0, short: 2, money: 10000, default_reason: null };
  it('ly vừa ghi hủy trừ khỏi lẽ ra còn, nên hết thiếu hoặc thành dư', () => {
    expect(withDamaged(c, 1)).toMatchObject({ expected: 4, short: 1, money: 5000 });
    expect(withDamaged(c, 3)).toMatchObject({ expected: 2, short: 0, extra: 1, money: 0 });
    expect(withDamaged(c, 0)).toBe(c);
  });
  it('sửa bản đã lưu: ly đã hủy lần trước trừ ra để không tính hai lần', () => {
    expect(cupDamage({}, [{ ingredient_id: 'ly', qty: 2 }], true, { ly: { cup_of: 'p' } })).toEqual({ p: -2 });
    expect(cupDamage({}, [{ ingredient_id: 'ly', qty: 2 }], false, { ly: { cup_of: 'p' } })).toEqual({});
  });
});
