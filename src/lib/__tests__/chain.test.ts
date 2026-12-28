import { describe, expect, it } from 'vitest';
import { chainNet, chainSales, short, type ChainOverview } from '../chain';

const c: ChainOverview = { from: '2026-12-01', to: '2026-12-31', prev_revenue: 5_000_000, outlets: [
  { id: 'g', name: 'Gò Dầu', kitchen: false, revenue: 2_100_000, cogs: 800_000, parts: 130, gift_qty: 2, waste_qty: 4, gift_pack_qty: 31, gift_pack_cost: 155_000, gift_cost: 20_000, waste_cost: 60_000, sell_days: 11, cash_diff: 0, ended: 11, ended_at: null, weigh_over: 2, checked_in: 11, late_in: 0, diff_vnd: 38_000 },
  { id: 'p', name: 'Phan Văn Hớn', kitchen: false, revenue: 4_100_000, cogs: 1_750_000, parts: 190, gift_qty: 1, waste_qty: 11, gift_cost: 25_000, waste_cost: 140_000, sell_days: 11, cash_diff: -45_000, ended: 11, ended_at: null, weigh_over: 1, checked_in: 11, late_in: 1, diff_vnd: 61_000 },
  { id: 'k', name: 'Bếp chính 01', kitchen: true, deliveries: 30, to_receive: 2, waste_vnd: 12_000, plan_at: null, diff_vnd: 24_000 }] };
const month = (opex: number, depr: number, ing = 0) => ({ depr_months: 0, depr_start: null, invest_total: 0, invest_by_cat: [], opex_cats: [],
  months: [{ month: '2026-12-01', revenue: 0, orders: 0, parts: 0, cogs: 0, parts_no_cost: 0, gift_qty: 0, gift_cost: 0, waste_qty: 0, waste_cost: 0, ing_waste_cost: ing, opex: [], opex_total: opex, depreciation: depr, cash: { nguyen_lieu: 0, vat_tu: 0, van_hanh: 0, dau_tu: 0 }, historical_revenue: 0 }] });

describe('tổng quan chuỗi (BK01, BK03)', () => {
  it('doanh thu, lãi gộp, so với kỳ trước', () => {
    expect(chainSales(c)).toEqual({ packs: 31, packCost: 155_000, revenue: 6_200_000, cogs: 2_550_000, gross: 3_650_000, grossPct: 59, parts: 320, gift: 3, waste: 15, vsPrev: 24 });
  });
  it('lãi ròng từng cơ sở cộng lại đúng lãi ròng cả chuỗi', () => {
    const n = chainNet(c, { g: month(1_200_000, 300_000), p: month(1_700_000, 300_000, 9_000), k: month(1_450_000, 180_000, 12_000) } as any);
    expect(n.rows.map((r) => r.net)).toEqual([2_100_000 - 800_000 - 155_000 - 20_000 - 60_000 - 38_000 - 1_200_000 - 300_000, 4_100_000 - 1_750_000 - 25_000 - 149_000 - 61_000 - 1_700_000 - 300_000, -12_000 - 24_000 - 1_450_000 - 180_000]);
    expect(n.net).toBe(n.gross - n.packs - n.loss - n.opexBranch - n.opexKitchen - n.depr);
    expect(n.loss).toBe(45_000 + 221_000 + 123_000);
  });
  it('số gọn', () => {
    expect([short(598_000), short(6_185_000), short(-1_882_000), short(0)]).toEqual(['598k', '6,2tr', '−1,9tr', '0']);
  });
});
