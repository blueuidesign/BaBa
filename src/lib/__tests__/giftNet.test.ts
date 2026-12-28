import { describe, expect, it } from 'vitest';
import { netOfMonth, sumNet, type NetMonth } from '../profit';

// Số thật của Gò Dầu tháng 12/2026 trên thiết kế TQ13
const m = { month: '2026-12-01', revenue: 5_688_800, orders: 0, parts: 246, cogs: 2_088_274, parts_no_cost: 2, gift_qty: 15, gift_cost: 117_228, waste_qty: 4, waste_cost: 34_984,
  ing_waste_cost: 23_373, ing_waste_count: 3, gift_pack_qty: 31, gift_pack_cost: 155_000, opex: [], opex_total: 3_400_000, depreciation: 671_000,
  cash: { nguyen_lieu: 0, vat_tu: 0, van_hanh: 0, dau_tu: 0 }, historical_revenue: 0 } as NetMonth;

describe('Quà tặng là mục riêng (0228)', () => {
  it('lãi gộp không trừ quà, lãi ròng và đã thu hồi có trừ', () => {
    const s = sumNet([m]);
    expect([s.gross, s.gift_pack_cost, s.net, s.recovered]).toEqual([3_600_526, 155_000, -801_059, -130_059]);
    expect(netOfMonth(m)).toBe(s.net);
  });
  it('tháng không có quà thì như cũ', () => {
    const s = sumNet([{ ...m, gift_pack_qty: undefined, gift_pack_cost: undefined }]);
    expect(s.net).toBe(-801_059 + 155_000);
  });
});
