import { describe, expect, it } from 'vitest';
import { isTwin, type Damage } from '../../components/DamageStep';
import { damageSig, damageTotal, unitCost } from '../waste';
import { ddmm, vnDay } from '../format';
import { stockMark } from '../saleStock';

describe('hủy hàng theo dạng (0214)', () => {
  it('giá một gam sẵn dùng của hàng gốc = giá gốc ÷ tỷ lệ; tab Gốc giữ giá gốc', () => {
    const tl = { cook_ratio: 0.5 };
    expect(unitCost('cooked', 40, tl)).toBe(80);
    expect(unitCost('raw', 40, tl)).toBe(40);
    expect(unitCost('cooked', undefined, tl)).toBeUndefined();
    const d: Damage = { 'cooked:tl': { qty: 10, reason: 'hong' }, 'raw:tl': { qty: 10, reason: 'hong' } };
    expect(damageTotal(d, { tl: 40 }, { tl })).toBe(1200);
  });
  it('đổi lý do thì không phải Đối chiếu lại, đổi số thì phải', () => {
    const a: Damage = { 'cooked:x': { qty: 20, reason: null } };
    expect(damageSig({ 'cooked:x': { qty: 20, reason: 'hong' } })).toBe(damageSig(a));
    expect(damageSig({ 'cooked:x': { qty: 21, reason: null } })).not.toBe(damageSig(a));
    expect(damageSig({ 'raw:x': { qty: 20, reason: null } })).not.toBe(damageSig(a));
  });
  it('nhận ra mặt hàng đã chế biến', () => { expect(isTwin({ cooked_of: 'a' })).toBe(true); expect(isTwin({})).toBe(false); });
});
describe('chữ hiển thị', () => {
  it('việc lúc 06:20 sáng 24/12 hiện đúng ngày 24', () => { expect(ddmm(vnDay('2026-12-23T23:20:00+00:00'))).toBe('24/12'); expect(vnDay('2026-12-24T16:59:00Z')).toBe('2026-12-24'); });
  it('ô món báo hết không ghi chữ khô', () => {
    expect(stockMark({ product_id: 'p', cups: 0, ingredient_id: 'i', name: 'Đậu đỏ khô', need: 1, on_hand: 0 }, 0, 1)?.text).toBe('Hết đậu đỏ');
  });
});
