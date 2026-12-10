import { describe, expect, it } from 'vitest';
import { soakNeed, type SoakItem } from '../soak';

const base: SoakItem = { ingredient_id: 'a', name: 'Đậu đỏ', unit: 'g', soak_ratio: 2, cook_ratio: 1, dry_on_hand: 4200, soaked_on_hand: 900, plan_soaked: 1500, soaking: [], ratio: null };

describe('cần ngâm thêm (Tùng 10/12 09:47)', () => {
  it('lấy phần kho đã ngâm có sẵn, chỉ ngâm phần thiếu; khô = thiếu ÷ tỷ lệ ngâm', () => {
    expect(soakNeed(base)).toMatchObject({ need: 1500, have: 900, more: 600, dry: 300 });
  });
  it('kho đã đủ thì không cần ngâm thêm', () => {
    expect(soakNeed({ ...base, soaked_on_hand: 1600 }).more).toBe(0);
  });
  it('mẻ đang ngâm được tính trước theo tỷ lệ ngâm', () => {
    expect(soakNeed({ ...base, soaking: [{ id: 'x', raw_qty: 200, at: '', by: '' }] })).toMatchObject({ pending: 400, more: 200, dry: 100 });
  });
  it('chưa có kế hoạch thì không gợi ý', () => {
    expect(soakNeed({ ...base, plan_soaked: null }).more).toBe(0);
  });
});
