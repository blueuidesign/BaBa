import { describe, expect, it } from 'vitest';
import { cupsOf, outletDeliver, outletNeed, planTotals, type DeliveryPlan } from '../deliveryPlan';

// Ví dụ trong phương án: Tân Phú bán Đậu đen (50 g đậu đen một ly) và Mè đen - Đậu đen - Hạt điều (15 g đậu đen, 20 g hạt điều một ly)
const plan: DeliveryPlan = {
  cups_per_day: 3, days: 3,
  ingredients: [
    { ingredient_id: 'dd', raw_id: 'r1', name: 'Đậu đen', unit: 'g', kitchen_cooked: 100, kitchen_raw: 2000 },
    { ingredient_id: 'hd', raw_id: 'r2', name: 'Hạt điều', unit: 'g', kitchen_cooked: 0, kitchen_raw: 500 }
  ],
  outlets: [{ id: 'tp', name: 'Tân Phú', stock: { dd: 85, hd: -40 }, products: [
    { product_id: 'p1', name: 'Đậu đen', sold_recent: 7, items: [{ ingredient_id: 'dd', qty: 50 }] },
    { product_id: 'p2', name: 'Mè đen - Đậu đen - Hạt điều', sold_recent: 4, items: [{ ingredient_id: 'dd', qty: 15 }, { ingredient_id: 'hd', qty: 20 }] }
  ] }]
};

describe('kế hoạch giao', () => {
  it('chưa nhập thì mỗi món 3 ly × 3 ngày = 9 ly', () => expect(cupsOf(plan, {}, 'tp', 'p1')).toBe(9));
  it('9 ly mỗi món cần 9 × 50 + 9 × 15 = 585 g đậu đen', () => {
    expect(outletNeed(plan, {}, plan.outlets[0])).toEqual({ dd: 585, hd: 180 });
  });
  it('cần giao trừ phần chi nhánh còn trên sổ; sổ âm thì coi như không còn', () => {
    expect(outletDeliver(plan, {}, plan.outlets[0])).toEqual({ dd: 500, hd: 180 });
  });
  it('bếp sửa số ly thì lượng đổi theo; 0 ly thì không giao', () => {
    expect(outletDeliver(plan, { tp: { p1: 0, p2: 2 } }, plan.outlets[0])).toEqual({ hd: 40 });
  });
  it('cần nấu = tổng cần giao trừ đồ đã nấu bếp đang có', () => {
    expect(planTotals(plan, {}).map((t) => [t.name, t.deliver, t.cook])).toEqual([['Đậu đen', 500, 400], ['Hạt điều', 180, 180]]);
  });
});
