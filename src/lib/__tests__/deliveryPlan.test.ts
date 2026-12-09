import { describe, expect, it } from 'vitest';
import { cookTable, cupsLeft, cupsOf, outletCups, outletDeliver, outletExtras, outletNeed, planTotals, syrupMl, syrupMode, syrupRaw, syrupSuggest, type DeliveryPlan } from '../deliveryPlan';

// Ví dụ trong phương án: Tân Phú bán Đậu đen (50 g đậu đen một ly) và Mè đen - Đậu đen - Hạt điều (15 g đậu đen, 20 g hạt điều một ly)
const plan: DeliveryPlan = {
  cups_per_day: 3, days: 3, active_plan: null,
  extras: [{ ingredient_id: 'ca', name: 'Bột cacao', unit: 'g', kitchen_on_hand: 500 }],
  ingredients: [
    { ingredient_id: 'dd', raw_id: 'r1', name: 'Đậu đen', unit: 'g', kitchen_cooked: 100, kitchen_raw: 2000 },
    { ingredient_id: 'hd', raw_id: 'r2', name: 'Hạt điều', unit: 'g', kitchen_cooked: 0, kitchen_raw: 500 }
  ],
  outlets: [{ id: 'tp', name: 'Tân Phú', stock: { dd: 85, hd: -40 }, products: [
    { product_id: 'p1', name: 'Đậu đen', sold_recent: 7, items: [{ ingredient_id: 'dd', qty: 50 }], extras: [] },
    { product_id: 'p2', name: 'Mè đen - Đậu đen - Hạt điều', sold_recent: 4, items: [{ ingredient_id: 'dd', qty: 15 }, { ingredient_id: 'hd', qty: 20 }], extras: [{ ingredient_id: 'ca', qty: 5 }] }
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
  it('chi nhánh còn mấy ly: nguyên liệu ít nhất quyết định, sổ âm coi như 0', () => {
    expect(cupsLeft(plan.outlets[0], plan.outlets[0].products[0])).toBe(1); // 85 g đậu đen / 50 g
    expect(cupsLeft(plan.outlets[0], plan.outlets[0].products[1])).toBe(0); // hạt điều đang âm
  });
  it('tổng ly một chi nhánh, bột chuyển kho không nấu, bảng cần nấu theo chi nhánh', () => {
    expect(outletCups(plan, {}, plan.outlets[0])).toBe(18);
    expect(outletExtras(plan, {}, plan.outlets[0])).toEqual({ ca: 45 });
    expect(cookTable(plan, {}).map((r) => [r.name, r.byOutlet, r.cook, r.short])).toEqual([['Đậu đen', [500], 400, 0], ['Hạt điều', [180], 180, 0]]);
  });
  it('kho gốc không đủ thì báo thiếu bao nhiêu', () => {
    const p2 = { ...plan, ingredients: plan.ingredients.map((i) => (i.ingredient_id === 'hd' ? { ...i, kitchen_raw: 100 } : i)) };
    expect(cookTable(p2, {})[1].short).toBe(80);
  });
  it('nước đường (0120): gợi ý = số ly × ml mỗi ly − syrup chi nhánh còn; mặc định giao nguyên liệu; sửa được số ml', () => {
    const sp: DeliveryPlan = { ...plan, syrup: { ingredient_id: 'sy', name: 'Syrup', output_qty: 1250, kitchen_on_hand: 0,
      items: [{ ingredient_id: 'tn', name: 'Đường thốt nốt', unit: 'g', qty: 800, kitchen_on_hand: 0 }, { ingredient_id: 'hn', name: 'Hoa nhài khô', unit: 'g', qty: 5, kitchen_on_hand: 0 }] },
      outlets: [{ ...plan.outlets[0], stock: { ...plan.outlets[0].stock, sy: 40 }, products: plan.outlets[0].products.map((p) => ({ ...p, syrup_ml: 30 })) }] };
    const o = sp.outlets[0];
    expect(syrupSuggest(sp, {}, o)).toBe(500); // 18 ly × 30 ml = 540 − 40 = 500
    expect(syrupMode({}, 'tp')).toBe('raw');
    expect(syrupMl(sp, {}, { tp: { mode: 'syrup', ml: 1250 } }, o)).toBe(1250);
    expect(syrupRaw(sp.syrup!, 1250).map((i) => i.need)).toEqual([800, 5]);
  });
});
